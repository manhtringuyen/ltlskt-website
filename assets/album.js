'use strict';
// Trình bày album và ảnh đơn trong bài viết, trang nội dung và trình soạn thảo.
(() => {
  const script=document.currentScript;
  if(document.querySelector('article.body a[href$="#ltlskt-video"]')&&!window.LTLSKTYoutube&&!document.querySelector('script[data-ltlskt-youtube]')){
    const s=document.createElement('script');s.dataset.ltlsktYoutube='1';s.src=new URL('youtube.js?v=1',script.src).href;document.head.append(s);
  }
  if(window.LTLSKTAlbum){window.LTLSKTAlbum.enhance(document);return}
  const GAP=10,PANORAMA=2.6,seen=new WeakMap(),ready=new WeakSet();

  // Chia ảnh thành hàng cùng chiều cao, giữ nguyên tỉ lệ: không cắt ảnh, không có khung xám.
  // Ảnh ngang rất dài chiếm riêng một hàng. Trả về tỉ lệ chiều rộng (0–1) và số ảnh trong hàng.
  function rows(ratios,cols,feature=false){
    const out=[];let row=[];const flush=()=>{if(row.length)out.push(row);row=[]};
    ratios.forEach((r,i)=>{if(feature&&i===0||r>=PANORAMA){flush();out.push([i]);out.at(-1).wide=true;return}row.push(i);if(row.length===cols)flush()});flush();
    const sum=x=>x.reduce((n,i)=>n+ratios[i],0),full=out.filter(x=>!x.wide&&x.length===cols),average=full.length?full.reduce((n,x)=>n+sum(x),0)/full.length:0;
    const cells=[];
    for(const x of out){const total=x.wide||x.length===cols?sum(x):Math.max(sum(x),average,x.length===1?1.6:0);for(const i of x)cells[i]={share:ratios[i]/total,count:x.length}}
    return cells;
  }
  function layout(album){
    const figures=[...album.children].filter(x=>x.tagName==='FIGURE');
    const reset=()=>{album.classList.remove('is-justified');for(const f of figures){f.style.width='';const im=f.querySelector('img');if(im)im.style.aspectRatio=''}};
    if(figures.length<2||album.classList.contains('cms-slide')||figures.some(f=>!f.querySelector('img'))){reset();return}
    const asked=Number([...album.classList].find(x=>/^cms-cols-[234]$/.test(x))?.slice(-1)||3),cols=album.clientWidth&&album.clientWidth<560?Math.min(2,asked):asked;
    const ratios=figures.map(f=>{const im=f.querySelector('img');return im.naturalWidth&&im.naturalHeight?im.naturalWidth/im.naturalHeight:4/3});
    const cells=rows(ratios,cols,album.classList.contains('cms-feature'));
    figures.forEach((f,i)=>{const {share,count}=cells[i];f.style.width='calc((100% - '+(count-1)*GAP+'px) * '+share.toFixed(5)+' - 0.1px)';f.querySelector('img').style.aspectRatio=ratios[i].toFixed(5)});
    album.classList.add('is-justified');
  }
  function track(album){
    if(!seen.has(album)){
      seen.set(album,0);
      album.addEventListener('load',e=>{if(e.target.tagName==='IMG')layout(album)},true);
      if(window.ResizeObserver)new ResizeObserver(()=>{const w=album.clientWidth;if(w!==seen.get(album)){seen.set(album,w);layout(album)}}).observe(album);
    }
    layout(album);
  }
  // Trình soạn thảo: bố trí lại khi nội dung thay đổi, không gắn khung phóng to.
  function watch(root){const run=()=>root.querySelectorAll('.cms-album').forEach(track);new MutationObserver(run).observe(root,{childList:true,subtree:true});run()}

  let dialog,links=[],index=0,opener=null,show;
  function lightbox(){
    if(dialog)return;
    dialog=document.createElement('dialog');dialog.className='cms-lightbox';dialog.setAttribute('aria-label','Xem ảnh');
    const bar=document.createElement('nav'),prev=document.createElement('button'),next=document.createElement('button'),close=document.createElement('button'),image=document.createElement('img'),caption=document.createElement('p');
    prev.textContent='← Trước';next.textContent='Sau →';close.textContent='Đóng';for(const b of [prev,next,close])b.type='button';bar.append(prev,close,next);dialog.append(bar,image,caption);document.body.append(dialog);
    show=i=>{index=(i+links.length)%links.length;const a=links[index],many=links.length>1;image.src=a.href;image.alt=a.querySelector('img')?.alt||'';const text=a.closest('figure')?.querySelector('figcaption')?.innerText||'';caption.textContent=[many?(index+1)+' / '+links.length:'',text].filter(Boolean).join(' · ');prev.hidden=next.hidden=!many};
    prev.onclick=()=>show(index-1);next.onclick=()=>show(index+1);close.onclick=()=>dialog.close();
    dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();show(index-1)}else if(e.key==='ArrowRight'){e.preventDefault();show(index+1)}});
    dialog.addEventListener('close',()=>{image.removeAttribute('src');opener?.focus()});
  }
  function imageLink(figure){
    const old=figure.querySelector('a[href]');if(old?.querySelector('img'))return old;
    const img=figure.querySelector('img');if(!img)return null;
    const a=document.createElement('a');a.href=img.src;a.target='_blank';a.rel='noopener noreferrer';img.replaceWith(a);a.append(img);return a;
  }
  function enhance(root){
    for(const block of root.querySelectorAll('article.body .cms-album,article.body figure.cms-image')){
      if(ready.has(block))continue;ready.add(block);lightbox();
      // Dòng trống mà trình soạn thảo đặt sau ảnh để gõ tiếp không tạo thêm khoảng trắng trên trang.
      const after=block.nextElementSibling;if(after?.tagName==='P'&&!after.textContent.trim()&&!after.querySelector('img,a,iframe'))after.hidden=true;
      const album=block.matches('.cms-album'),figures=album?[...block.children].filter(x=>x.tagName==='FIGURE'):[block],items=figures.map(imageLink).filter(Boolean);
      // Ảnh đơn hiển thị rộng hết cột nên dùng bản lớn thay cho thumbnail.
      if(album&&figures.length===1&&items.length===1){const img=items[0].querySelector('img');if(/\.(webp|jpe?g|png|gif)$/i.test(new URL(items[0].href).pathname))img.src=items[0].href}
      for(const [i,a] of items.entries())a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();links=items;opener=a;show(i);dialog.showModal()});
      if(!album)continue;
      track(block);
      if(block.classList.contains('cms-slide')&&items.length>1){const controls=document.createElement('div');controls.className='cms-gallery-controls';for(const [label,dir] of [['← Ảnh trước',-1],['Ảnh sau →',1]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>block.scrollBy({left:dir*(block.clientWidth+12),behavior:'smooth'});controls.append(b)}block.after(controls)}
    }
  }
  window.LTLSKTAlbum={rows,layout,watch,enhance};
  enhance(document);
})();
