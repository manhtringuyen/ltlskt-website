'use strict';
window.initSectionManager=({cms,getHead,allowed,setBusy,site,canSave,imagesAllowed,onSaved,onClose})=>{
 const $=id=>document.getElementById(id),dlg=$('section-dialog'),ed=$('section-editor'),status=$('section-status'),heading=$('section-heading'),mode=$('section-mode'),preview=$('section-preview'),history=$('section-history');
 let record=null,changed=false,loading=false,selection=null,uploads=new Map();
 const tags=new Set('p div span br h2 h3 h4 ul ol li b strong i em u s strike blockquote hr figure figcaption small img a table thead tbody tfoot tr td th mark iframe'.split(' '));
 const drop=new Set('script style object embed form input button textarea select video audio svg math link meta base'.split(' '));
 const classes=/^(photo-gallery|book-gallery|gallery-group|gallery-card|staff-gallery|cms-table|cms-table-wrap|cms-album|cms-grid|cms-feature|cms-slide|cms-cols-[234]|cms-caption|cms-credit|cms-image|cms-size-(full|medium|small)|cms-place-(left|center|right)|wp-block-file|cms-text-(left|center|right|justify)|cms-color-(black|gray|red|crimson|orange|gold|green|teal|blue|navy|purple|brown)|cms-align-(left|center|right)|cms-w-(10|20|30|40|50|60|70|80|90|100))$/;
 const tell=(s,error=false)=>{status.textContent=s;status.className='status'+(error?' error':'')};
 const report=()=>{changed=true;tell('Có thay đổi chưa công bố.');preview.hidden=true;ed.hidden=false;$('section-preview-button').textContent='Xem trước'};
 const publicBase=()=>new URL(record?.publicPath||'',site);
 function safeURL(s,tag){try{const u=new URL(s,publicBase());if(u.username||u.password)return null;if(tag==='a'&&['http:','https:','mailto:'].includes(u.protocol))return u.href;if(u.protocol==='https:'&&(tag!=='iframe'||u.origin===site.origin&&/\/(?:ltlskt-website|ltlskt-documents)\/assets\/uploads\/[A-Za-z0-9._-]+\.pdf$/i.test(u.pathname)))return u.href}catch{}return null}
 function sanitize(raw){
   const doc=new DOMParser().parseFromString('<body>'+raw+'</body>','text/html'),out=document.createElement('div');
   function copy(n,d){
    if(n.nodeType===3){d.append(document.createTextNode(n.nodeValue));return}
    if(n.nodeType!==1)return;
    let tag=n.tagName.toLowerCase();if(drop.has(tag))return;if(tag==='h1')tag='h2';if(tag==='font')tag='span';
    if(!tags.has(tag)){for(const c of n.childNodes)copy(c,d);return}
    const e=document.createElement(tag);
    if(['a','img','iframe'].includes(tag)){const attr=tag==='a'?'href':'src',pending=n.getAttribute('data-section-upload'),file=pending&&uploads.get(pending),value=n.getAttribute(attr);
      const url=file&&tag==='img'?file.preview:value&&safeURL(value,tag);if(!url){if(tag==='a')for(const c of n.childNodes)copy(c,d);return}
      e.setAttribute(attr,url);if(file&&tag==='img')e.dataset.sectionUpload=pending;
      if(tag==='img')e.alt=n.getAttribute('alt')||'';if(tag==='a'){e.target='_blank';e.rel='noopener noreferrer'}if(tag==='iframe'){e.title=n.getAttribute('title')||'Tài liệu PDF';e.setAttribute('contenteditable','false')}
    }
    const keep=(n.getAttribute('class')||'').split(/\s+/).filter(c=>classes.test(c));if(keep.length)e.className=keep.join(' ');if(e.matches('div.cms-album,figure.cms-image'))e.setAttribute('contenteditable','false');
    if(['p','div','h2','h3','h4','li','blockquote','td','th'].includes(tag)){const a=n.style.textAlign;if(['left','center','right','justify'].includes(a))e.classList.add('cms-text-'+a)}
    if(['td','th'].includes(tag))for(const attr of ['colspan','rowspan']){const x=Number(n.getAttribute(attr));if(Number.isInteger(x)&&x>0&&x<100)e.setAttribute(attr,x)}
    for(const c of n.childNodes)copy(c,e);d.append(e);
   }
   for(const n of doc.body.childNodes)copy(n,out);return out;
 }
 function serialize(){
   const clean=sanitize(ed.innerHTML),ids=new Set();if(clean.querySelector('.cms-image')&&!imagesAllowed())throw Error('Worker đang cập nhật. Tải lại trang sau ít phút để lưu đúng kích thước ảnh.');
   for(const n of clean.querySelectorAll('[data-section-upload]')){const id=n.dataset.sectionUpload,f=uploads.get(id);if(!f)throw Error('Thiếu ảnh đính kèm.');ids.add(id);n.src=new URL(f.path,site).href;n.removeAttribute('data-section-upload')}
   const node=n=>{if(n.nodeType===3)return n.nodeValue;if(n.nodeType!==1)return null;const attrs={};for(const k of ['href','src','alt','title','class','colspan','rowspan'])if(n.hasAttribute(k))attrs[k]=n.getAttribute(k);return {tag:n.tagName.toLowerCase(),attrs,children:[...n.childNodes].map(node).filter(x=>x!==null)}};
   return {nodes:clean.textContent.trim()||clean.querySelector('a,img,iframe')?[...clean.childNodes].map(node).filter(x=>x!==null):[],attachments:[...ids].map(id=>{const f=uploads.get(id);return {path:f.path,content:f.preview.split(',')[1]}})};
 }
 function fill(r){record=r;choose(null);uploads.clear();selection=null;heading.value=r.heading||'';mode.value=r.mode;mode.disabled=r.dynamic;ed.replaceChildren(...sanitize(r.body).childNodes);preview.hidden=true;ed.hidden=false;$('section-preview-button').textContent='Xem trước';history.replaceChildren(new Option('Chọn phiên bản trước',''));for(const v of r.history||[]){history.add(new Option((v.date?new Date(v.date).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'Bản trước khi chỉnh sửa')+' · '+v.ref.slice(0,7),v.ref))}
   $('section-public').href=new URL(r.publicPath,site).href;changed=false;
 }
 function busy(v){loading=v;setBusy(v);$('section-form').inert=v;$('section-close').disabled=v}
 async function open(group,topic,tab,label){
   if(!allowed()||loading)return;if(changed&&record?.key===[group,topic,tab].join('/')){dlg.showModal();return} if(changed&&!confirm('Bỏ bản soạn trang hiện tại?'))return;
   busy(true);try{const h=await getHead(),r=await cms('/cms/section-read',{expectedHead:h,key:[group,topic,tab].join('/')});$('section-title').textContent=label;fill(r);tell('Đang chỉnh nội dung đã công bố.');dlg.showModal()}catch(e){alert(e.message)}finally{busy(false)}
 }
 function close(){if(loading)return;if(changed&&!confirm('Bỏ bản soạn chưa công bố? Có thể lưu nháp vào máy trước khi đóng.'))return;reset();onClose()}
 function reset(){changed=false;record=null;uploads.clear();ed.replaceChildren();preview.replaceChildren();if(dlg.open)dlg.close()}
 $('section-close').onclick=close;dlg.addEventListener('cancel',e=>{e.preventDefault();close()});
 ed.addEventListener('input',report);heading.oninput=mode.onchange=report;
 ed.addEventListener('paste',e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));report()});
 ed.addEventListener('drop',e=>e.preventDefault());
 function remember(){const s=getSelection();if(s.rangeCount&&ed.contains(s.anchorNode))selection=s.getRangeAt(0).cloneRange()}
 function restore(){if(ed.hidden){ed.hidden=false;preview.hidden=true;$('section-preview-button').textContent='Xem trước'}ed.focus();if(selection&&ed.contains(selection.commonAncestorContainer)){const s=getSelection();s.removeAllRanges();s.addRange(selection)}}
 function insert(n){restore();const s=getSelection();if(s.rangeCount&&ed.contains(s.anchorNode)){const r=s.getRangeAt(0);r.deleteContents();r.insertNode(n);r.setStartAfter(n);r.collapse(true);s.removeAllRanges();s.addRange(r)}else ed.append(n);remember();report()}
 for(const b of dlg.querySelectorAll('[data-section-command]')){b.onmousedown=e=>{e.preventDefault();remember()};b.onclick=()=>{restore();document.execCommand(b.dataset.sectionCommand,false,b.dataset.value||null);remember();report()}}
 $('section-link').onmousedown=e=>{e.preventDefault();remember()};$('section-link').onclick=()=>{remember();const raw=prompt('Đường dẫn HTTPS, HTTP hoặc mailto. Có thể dán liên kết giảng viên, học phần, bài viết.');if(!raw)return;const u=safeURL(raw,'a');if(!u){tell('Đường dẫn không hợp lệ.',true);return}const a=document.createElement('a');a.href=u;a.textContent=selection?.toString()||prompt('Tên liên kết',raw)||raw;insert(a)};
 $('section-video').onmousedown=e=>{e.preventDefault();remember()};$('section-video').onclick=()=>{remember();const raw=prompt('Dán đường dẫn video YouTube');if(!raw)return;const v=window.LTLSKTYoutube?.parse(raw);if(!v){tell('Đường dẫn YouTube không hợp lệ.',true);return}const a=document.createElement('a');a.href=v.marked;a.textContent='Xem video YouTube';insert(a)};
 $('section-table').onmousedown=e=>{e.preventDefault();remember()};$('section-table').onclick=()=>{remember();const rows=Number(prompt('Số hàng (1–20)','3')),cols=Number(prompt('Số cột (1–10)','3'));if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<1||rows>20||cols<1||cols>10)return;const table=document.createElement('table');table.className='cms-table';const body=table.createTBody();for(let r=0;r<rows;r++){const row=body.insertRow();for(let c=0;c<cols;c++){row.insertCell().append(document.createElement('br'))}}insert(table)};
 // Ảnh đơn và album dùng chung hộp thoại với bài viết; tệp mới giữ dạng data URL để lưu được vào bản nháp.
 let media=null;
 function choose(node){for(const n of ed.querySelectorAll('.is-selected'))n.classList.remove('is-selected');media=node;$('section-media').hidden=!media;if(!media)return;media.classList.add('is-selected');const album=window.LTLSKTImages.isAlbum(media);$('section-media-name').textContent=album?'Album:':'Ảnh:';$('section-media-edit').textContent=album?'Chỉnh sửa album':'Chỉnh sửa ảnh';$('section-media-delete').textContent=album?'Xóa album':'Xóa ảnh'}
 const imageHost={root:ed,attr:'data-section-upload',files:12,bytes:20*1024*1024,thumbs:false,note:'Ảnh tự nén WebP, giữ nguyên tỉ lệ; kéo thả hoặc dùng mũi tên để đổi thứ tự. Tối đa 12 ảnh mới mỗi lần công bố.',
  ready:()=>allowed()&&!loading&&!!record,
  usage(except){const m=new Map();for(const n of ed.querySelectorAll('[data-section-upload]'))if(!except?.contains(n)&&uploads.has(n.dataset.sectionUpload))m.set(n.dataset.sectionUpload,uploads.get(n.dataset.sectionUpload).size);return m},
  size:id=>uploads.get(id)?.size||0,
  async commit(id,file){const preview=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('Không đọc được ảnh.'));r.readAsDataURL(file)});uploads.set(id,{path:'assets/uploads/'+id+'-section.'+(file.type==='image/gif'?'gif':'webp'),preview,size:file.size});return preview},
  insert(node){restore();let n=getSelection().anchorNode;while(n&&n!==ed&&n.parentNode!==ed)n=n.parentNode;if(n&&n!==ed)n.after(node);else ed.append(node);const p=document.createElement('p');p.append(document.createElement('br'));node.after(p);const r=document.createRange();r.setStart(p,0);r.collapse(true);selection=r;const s=getSelection();s.removeAllRanges();s.addRange(r)},
  changed(){for(const id of [...uploads.keys()])if(!ed.querySelector('[data-section-upload="'+id+'"]'))uploads.delete(id);report()},
  select:choose};
 for(const [id,open] of [['section-image','openImage'],['section-album','openAlbum']]){$(id).onmousedown=e=>{e.preventDefault();remember()};$(id).onclick=()=>{remember();window.LTLSKTImages[open](imageHost)}}
 ed.addEventListener('click',e=>{const n=window.LTLSKTImages.pick(e.target,ed);if(n)e.preventDefault();choose(n)});
 $('section-media-edit').onclick=()=>{if(media&&ed.contains(media))window.LTLSKTImages.edit(imageHost,media)};
 $('section-media-delete').onclick=()=>{if(media&&ed.contains(media)&&confirm('Xóa '+(window.LTLSKTImages.isAlbum(media)?'album':'ảnh')+' khỏi nội dung trang?')){media.remove();choose(null);imageHost.changed()}};
 for(const node of [ed,preview])window.LTLSKTAlbum.watch(node);
 $('section-preview-button').onclick=()=>{preview.replaceChildren();if(heading.value.trim()){const h=document.createElement('h2');h.textContent=heading.value;preview.append(h)}preview.append(...sanitize(ed.innerHTML).childNodes);ed.hidden=!ed.hidden;preview.hidden=!ed.hidden;$('section-preview-button').textContent=ed.hidden?'Tiếp tục sửa':'Xem trước';if(ed.hidden)window.LTLSKTYoutube?.render(preview)};
 $('section-draft-save').onclick=()=>{const draft={version:1,key:record.key,head:record.head,heading:heading.value,mode:mode.value,body:ed.innerHTML,uploads:[...uploads]};const url=URL.createObjectURL(new Blob([JSON.stringify(draft)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='ban-nhap-'+record.key.replaceAll('/','-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);tell('Đã tạo bản nháp trên máy. Chưa công bố.')};
 $('section-draft-load').onclick=()=>$('section-draft-input').click();
 $('section-draft-input').onchange=async()=>{const file=$('section-draft-input').files[0];$('section-draft-input').value='';if(!file)return;try{if(file.size>34*1024*1024)throw Error('Bản nháp quá lớn.');const d=JSON.parse(await file.text());if(d.version!==1||d.key!==record.key||typeof d.body!=='string'||typeof d.heading!=='string'||!['content','combined'].includes(d.mode)||!Array.isArray(d.uploads)||d.uploads.length>12)throw Error('Bản nháp không thuộc trang này.');if(d.head!==record.head&&!confirm('Website đã thay đổi kể từ khi lưu nháp. Kiểm tra nội dung trước khi công bố. Tiếp tục?'))return;
 const map=new Map();let total=0;for(const entry of d.uploads){const [id,f]=entry;if(!/^[a-f0-9]{16}$/.test(id)||map.has(id)||!new RegExp('^assets/uploads/'+id+'-section\\.(jpg|png|webp|gif)$').test(f?.path)||typeof f.preview!=='string'||!/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(f.preview))throw Error('Ảnh trong bản nháp không hợp lệ.');const size=Math.floor(f.preview.split(',')[1].length*3/4);total+=size;if(size>10*1024*1024||total>20*1024*1024)throw Error('Ảnh quá lớn.');map.set(id,{...f,size})}uploads=map;heading.value=d.heading;mode.value=record.dynamic?'combined':d.mode;ed.replaceChildren(...sanitize(d.body).childNodes);report()}catch(e){tell(e.message,true)}};
 $('section-history-load').onclick=async()=>{if(!history.value||loading||!allowed()||!confirm('Nạp bản cũ vào trình biên tập? Chưa thay đổi website cho đến khi công bố.'))return;busy(true);try{const h=await getHead(),r=await cms('/cms/section-read',{expectedHead:h,key:record.key,revision:history.value});fill(r);report();tell('Đã nạp bản cũ. Kiểm tra và công bố nếu muốn khôi phục.')}catch(e){tell(e.message,true)}finally{busy(false)}};
 $('section-save').onclick=async()=>{if(!allowed()||loading||!record||!canSave()||!confirm('Công bố nội dung trang lên website?'))return;busy(true);try{const data=serialize(),r=await cms('/cms/section-save',{...data,expectedHead:record.head,key:record.key,heading:heading.value,mode:mode.value});fill(r);await onSaved(r.head);tell('Đã lưu trên GitHub. Website sẽ cập nhật sau khi GitHub Pages triển khai.')}catch(e){tell(e.message,true)}finally{busy(false)}};
 return {open,dirty:()=>changed,reset,suspend:()=>{if(dlg.open)dlg.close()}};
};
