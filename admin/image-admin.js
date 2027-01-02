'use strict';
// Hộp thoại ảnh đơn và album, dùng chung cho bài viết và trang nội dung.
// host: {root, attr, files, bytes, thumbs, note, ready(), usage(except), commit(id,file,preview) → url, insert(node), changed(), select(node)}
window.LTLSKTImages=(()=>{
  const $=id=>document.getElementById(id),SIZES=['full','medium','small'],PLACES=['left','center','right'];
  const IMAGE=/^image\/(jpeg|png|webp|gif)$/,IMAGE_URL=/\.(webp|jpe?g|png|gif)$/i,MB=1024*1024;
  const newID=()=>crypto.randomUUID().replace(/-/g,'').slice(0,16);
  const tell=(id,text,error=false)=>{$(id).textContent=text;$(id).className='status'+(error?' error':'')};
  let host=null,target=null,items=[],stage=new Map(),busy=false,replaceIndex=-1,dragIndex=-1,single=null;

  function clear(){for(const x of stage.values())URL.revokeObjectURL(x.preview);stage.clear();items=[];single=null;target=null;host=null}
  function staged(file){const id=newID(),preview=URL.createObjectURL(file);stage.set(id,{file,preview});return {id,url:preview}}
  const baseName=name=>name.replace(/\.[^.]*$/,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,50)||'anh';
  async function compress(file,thumbs){
    if(!IMAGE.test(file.type)||file.size>40*MB)throw Error('Ảnh không hỗ trợ hoặc vượt 40 MB: '+file.name);
    let bmp;try{bmp=await createImageBitmap(file)}catch{throw Error('Không đọc được ảnh: '+file.name)}
    try{
      const resize=async(max,suffix)=>{const scale=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);const blob=await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Không nén được ảnh.')),'image/webp',.85));if(blob.type!=='image/webp')throw Error('Trình duyệt không hỗ trợ WebP.');return new File([blob],baseName(file.name)+suffix+'.webp',{type:'image/webp'})};
      // GIF giữ tệp gốc để không mất chuyển động.
      const full=file.type==='image/gif'?new File([file],baseName(file.name)+'.gif',{type:'image/gif'}):await resize(1920,''),thumb=thumbs&&Math.max(bmp.width,bmp.height)>900?await resize(900,'-thumb'):null;
      if(full.size>10*MB)throw Error('Ảnh sau khi nén vẫn vượt 10 MB: '+file.name);
      return {full,thumb};
    }finally{bmp.close()}
  }
  async function newItem(file,thumbs){const x=await compress(file,thumbs);return {full:staged(x.full),thumb:x.thumb?staged(x.thumb):null,caption:'',credit:''}}

  function read(figure,h){
    const img=figure.matches?.('img')?figure:figure.querySelector('img');if(!img)return null;
    const ref=(n,url)=>({id:n.getAttribute(h.attr)||'',url}),a=img.closest('a'),linked=a&&(a.hasAttribute(h.attr)||IMAGE_URL.test(new URL(a.href).pathname));
    const thumb=ref(img,img.src),full=linked?ref(a,a.href):thumb,cap=figure.matches?.('img')?null:figure.querySelector('figcaption'),caption=cap?.querySelector('.cms-caption'),credit=cap?.querySelector('.cms-credit');
    return {full,thumb:full.url===thumb.url?null:thumb,caption:(caption||credit?caption?.textContent:cap?.textContent)?.trim()||'',credit:credit?.textContent||''};
  }
  function fill(figure,item,h){
    const img=document.createElement('img'),shown=item.thumb||item.full;img.src=shown.url;img.alt=(item.caption||'Ảnh minh họa').slice(0,500);img.loading='lazy';if(shown.id)img.setAttribute(h.attr,shown.id);
    if(item.thumb){const a=document.createElement('a');a.href=item.full.url;a.target='_blank';a.rel='noopener noreferrer';if(item.full.id)a.setAttribute(h.attr,item.full.id);a.append(img);figure.append(a)}else figure.append(img);
    if(item.caption||item.credit){const cap=document.createElement('figcaption');for(const [tag,cls,text] of [['span','cms-caption',item.caption],['small','cms-credit',item.credit]])if(text){const e=document.createElement(tag);e.className=cls;e.textContent=text;cap.append(e)}figure.append(cap)}
    return figure;
  }
  // Kiểm tra giới hạn rồi chuyển ảnh tạm vào danh sách tệp chờ đăng.
  async function commit(list,h,except){
    const refs=list.flatMap(x=>[x.full,x.thumb]).filter(x=>x?.id),ids=new Set(refs.map(x=>x.id)),used=h.usage(except);
    for(const id of ids)used.set(id,stage.get(id)?.file.size??h.size(id));
    const total=[...used.values()].reduce((a,b)=>a+b,0);
    if(used.size>h.files||total>h.bytes)throw Error('Vượt giới hạn '+h.files+' tệp hoặc '+h.bytes/MB+' MB mỗi lần đăng. Giảm số ảnh, hoặc đăng rồi sửa bài để thêm tiếp.');
    for(const id of ids)if(stage.has(id)){const s=stage.get(id),url=await h.commit(id,s.file,s.preview);for(const r of refs)if(r.id===id)r.url=url;stage.delete(id)}
  }
  function figureFor(item,size,place,h){const f=document.createElement('figure');f.className='cms-image cms-size-'+size+' cms-place-'+place;f.contentEditable='false';return fill(f,item,h)}
  function place(node,h,old){if(old&&h.root.contains(old))swap(old,node,h);else h.insert(node);h.changed();h.select(node)}
  // Ảnh cũ có thể nằm trong đoạn văn: đưa ảnh mới ra ngoài đoạn để không vỡ cấu trúc.
  function swap(old,node,h){
    let n=old;while(n.parentElement!==h.root&&/^(A|P|SPAN|DIV|FIGURE|STRONG|B|EM|I)$/.test(n.parentElement.tagName)&&!n.parentElement.textContent.trim()&&n.parentElement.querySelectorAll('img').length===1)n=n.parentElement;
    const p=n.parentElement.closest('p,h2,h3,h4');
    if(p&&h.root.contains(p)){p.after(node);n.remove()}else n.replaceWith(node);
  }

  /* Ảnh đơn */
  function imageRender(){const has=!!single;$('image-preview').hidden=!has;if(has)$('image-preview').src=(single.thumb||single.full).url;else $('image-preview').removeAttribute('src');$('image-pick').textContent=has?'Thay ảnh khác':'Chọn ảnh';$('image-pick').disabled=busy;$('apply-image').disabled=busy||!has;$('image-preview-box').className='image-preview-box cms-size-'+$('image-size').value+' cms-place-'+$('image-place').value;$('image-place').disabled=$('image-size').value==='full'}
  function openImage(h,old=null){
    if(!h.ready()||busy)return;clear();host=h;target=old;single=old?read(old,h):null;
    const cls=name=>[...old?.classList||[]].find(x=>x.startsWith(name))?.slice(name.length);
    $('image-size').value=SIZES.includes(cls('cms-size-'))?cls('cms-size-'):'full';$('image-place').value=PLACES.includes(cls('cms-place-'))?cls('cms-place-'):'center';
    $('image-caption').value=single?.caption||'';$('image-credit').value=single?.credit||'';$('image-title').textContent=old?'Chỉnh sửa ảnh':'Chèn ảnh';$('apply-image').textContent=old?'Lưu ảnh':'Chèn ảnh';tell('image-status','');imageRender();$('image-dialog').showModal();
  }
  async function pickImage(file){
    if(busy||!file)return;busy=true;imageRender();tell('image-status','Đang nén '+file.name+'…');
    try{const x=await newItem(file,false);if(!$('image-dialog').open)return;single=x;tell('image-status','')}catch(e){tell('image-status',e.message,true)}finally{busy=false;if($('image-dialog').open)imageRender();else clear()}
  }
  async function applyImage(){
    if(busy||!single||!host.ready())return;busy=true;imageRender();
    try{single.caption=$('image-caption').value.trim();single.credit=$('image-credit').value.trim();await commit([single],host,target);place(figureFor(single,$('image-size').value,$('image-place').value,host),host,target);busy=false;$('image-dialog').close()}catch(e){tell('image-status',e.message,true)}finally{busy=false;if($('image-dialog').open)imageRender()}
  }
  // Nút “Ảnh / tệp” và kéo thả: mỗi ảnh thành một ảnh đơn rộng hết phần chữ.
  async function quick(h,files){
    if(busy)throw Error('Đang xử lý ảnh khác. Thử lại sau giây lát.');clear();busy=true;const errors=[];
    try{for(const f of files)try{const x=await newItem(f,false);await commit([x],h,null);place(figureFor(x,'full','center',h),h,null)}catch(e){errors.push(e.message)}}finally{busy=false;clear()}
    return errors;
  }

  /* Album */
  function albumRender(){
    const list=$('album-items'),shift=(a,b)=>{const [x]=items.splice(a,1);items.splice(b,0,x);albumRender()};
    list.replaceChildren(...items.map((item,i)=>{
      const row=document.createElement('div');row.className='album-item';row.draggable=true;row.ondragstart=e=>{dragIndex=i;e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move'};row.ondragover=e=>e.preventDefault();row.ondrop=e=>{e.preventDefault();if(dragIndex>=0&&dragIndex!==i)shift(dragIndex,i);dragIndex=-1};row.ondragend=()=>dragIndex=-1;
      const img=document.createElement('img');img.src=(item.thumb||item.full).url;img.alt='Ảnh '+(i+1);const fields=document.createElement('div');
      for(const [key,label] of [['caption','Chú thích'],['credit','Nguồn ảnh']]){const l=document.createElement('label'),input=document.createElement('input');l.textContent=label;input.maxLength=500;input.value=item[key];input.oninput=()=>item[key]=input.value;l.append(input);fields.append(l)}
      const actions=document.createElement('div');actions.className='album-item-actions';
      for(const [name,label,fn,off] of [['↑','Đưa ảnh lên',()=>shift(i,i-1),i===0],['↓','Đưa ảnh xuống',()=>shift(i,i+1),i===items.length-1],['Thay','Thay ảnh',()=>{replaceIndex=i;$('album-replace').click()},false],['Xóa','Xóa ảnh',()=>{items.splice(i,1);albumRender()},false]]){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=name;b.setAttribute('aria-label',label+' '+(i+1));b.disabled=off||busy;b.onclick=fn;actions.append(b)}
      row.append(img,fields,actions);return row;
    }));
    $('apply-album').disabled=busy||!items.length;$('album-add').disabled=busy;$('album-single').hidden=items.length!==1;
  }
  function openAlbum(h,old=null){
    if(!h.ready()||busy)return;clear();host=h;target=old;items=old?[...old.children].filter(x=>x.tagName==='FIGURE').map(f=>read(f,h)).filter(Boolean):[];
    $('album-title').textContent=old?'Chỉnh sửa album':'Tạo album ảnh';$('apply-album').textContent=old?'Lưu album':'Chèn album';$('album-layout').value=old?.classList.contains('cms-feature')?'feature':old?.classList.contains('cms-slide')?'slide':'grid';$('album-cols').value=[...old?.classList||[]].find(x=>x.startsWith('cms-cols-'))?.slice(-1)||'3';$('album-note').textContent=h.note;tell('album-status','');albumRender();$('album-dialog').showModal();
  }
  async function addAlbumFiles(files,replace=-1){
    if(busy)return;busy=true;albumRender();const errors=[];
    try{for(const file of files){if(!$('album-dialog').open)break;if(items.length>=25&&replace<0){errors.push('Tối đa 25 ảnh mỗi album.');break}tell('album-status','Đang nén '+file.name+'…');try{const x=await newItem(file,host.thumbs);if(!$('album-dialog').open)break;if(replace>=0){x.caption=items[replace].caption;x.credit=items[replace].credit;items[replace]=x;break}items.push(x)}catch(e){errors.push(e.message)}}}
    finally{busy=false;if($('album-dialog').open){tell('album-status',errors.join('\n'),errors.length>0);albumRender()}else clear()}
  }
  async function applyAlbum(){
    if(busy||!items.length||!host.ready())return;busy=true;albumRender();
    try{await commit(items,host,target);const div=document.createElement('div');div.className='cms-album cms-'+$('album-layout').value+' cms-cols-'+$('album-cols').value;div.contentEditable='false';for(const x of items)div.append(fill(document.createElement('figure'),x,host));
      if(target&&host.root.contains(target)){target.replaceWith(div);host.changed();host.select(div)}else place(div,host,null);busy=false;$('album-dialog').close()}
    catch(e){tell('album-status',e.message,true)}finally{busy=false;if($('album-dialog').open)albumRender()}
  }

  // Khối ảnh được chọn khi bấm: album, ảnh đơn hoặc ảnh cũ. Ảnh có liên kết riêng và thư viện của trang giữ nguyên.
  function pick(node,root){
    const el=node?.closest?.('.cms-album,figure.cms-image');if(el&&root.contains(el))return el;
    const img=node?.closest?.('img');if(!img||!root.contains(img)||img.closest('.photo-gallery,.book-gallery,.gallery-group,.gallery-card,.staff-gallery,td,th'))return null;
    const a=img.closest('a');if(a&&root.contains(a)&&!IMAGE_URL.test(new URL(a.href).pathname)&&!a.href.startsWith('blob:'))return null;
    const f=img.closest('figure');return f&&root.contains(f)&&f.querySelectorAll('img').length===1?f:img;
  }
  const isAlbum=n=>!!n?.matches?.('.cms-album');
  const edit=(h,node)=>isAlbum(node)?openAlbum(h,node):openImage(h,node);

  $('image-pick').onclick=()=>$('image-input').click();$('image-input').onchange=()=>{pickImage($('image-input').files[0]);$('image-input').value=''};
  $('image-size').onchange=$('image-place').onchange=imageRender;$('apply-image').onclick=applyImage;
  $('album-add').onclick=()=>$('album-input').click();$('album-input').onchange=()=>{addAlbumFiles([...$('album-input').files]);$('album-input').value=''};
  $('album-replace').onchange=()=>{if($('album-replace').files[0])addAlbumFiles([$('album-replace').files[0]],replaceIndex);$('album-replace').value=''};$('apply-album').onclick=applyAlbum;
  for(const [dlg,cancel] of [['image-dialog','cancel-image'],['album-dialog','cancel-album']]){$(cancel).onclick=()=>{if(!busy)$(dlg).close()};$(dlg).addEventListener('cancel',e=>{if(busy)e.preventDefault()});$(dlg).addEventListener('close',()=>{if(!busy)clear()})}
  return {openImage,openAlbum,edit,quick,pick,isAlbum,isImage:f=>IMAGE.test(f.type)};
})();
