'use strict';
(() => {
  if(document.querySelector('article.body a[href$="#ltlskt-video"]')&&!window.LTLSKTYoutube&&!document.querySelector('script[data-ltlskt-youtube]')){
    const script=document.createElement('script');script.dataset.ltlsktYoutube='1';script.src=new URL('youtube.js?v=1',document.currentScript.src).href;document.head.append(script);
  }
  const albums=[...document.querySelectorAll('article.body .cms-album')];if(!albums.length)return;
  const dialog=document.createElement('dialog');dialog.className='cms-lightbox';dialog.setAttribute('aria-label','Xem ảnh album');
  const bar=document.createElement('nav'),prev=document.createElement('button'),next=document.createElement('button'),close=document.createElement('button'),image=document.createElement('img'),caption=document.createElement('p');
  prev.textContent='← Trước';next.textContent='Sau →';close.textContent='Đóng';for(const b of [prev,next,close])b.type='button';bar.append(prev,close,next);dialog.append(bar,image,caption);document.body.append(dialog);
  let links=[],index=0,opener=null;
  function show(i){index=(i+links.length)%links.length;const a=links[index];image.src=a.href;image.alt=a.querySelector('img')?.alt||'';const text=a.closest('figure')?.querySelector('figcaption')?.innerText||'';caption.textContent=(index+1)+' / '+links.length+(text?' · '+text:'');prev.disabled=next.disabled=links.length<2}
  prev.onclick=()=>show(index-1);next.onclick=()=>show(index+1);close.onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();show(index-1)}else if(e.key==='ArrowRight'){e.preventDefault();show(index+1)}});
  dialog.addEventListener('close',()=>{image.removeAttribute('src');opener?.focus()});
  for(const album of albums){const items=[...album.querySelectorAll(':scope > figure > a[href]')];
    // Ảnh đơn hiển thị rộng hết cột nên dùng bản lớn thay cho thumbnail.
    if(items.length===1&&album.querySelectorAll(':scope > figure').length===1){const img=items[0].querySelector('img');if(img&&/\.(webp|jpe?g|png|gif)$/i.test(new URL(items[0].href).pathname))img.src=items[0].href}
for(const [i,a] of items.entries())a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();links=items;opener=a;show(i);dialog.showModal()});
    if(album.classList.contains('cms-slide')&&items.length>1){const controls=document.createElement('div');controls.className='cms-gallery-controls';for(const [label,dir] of [['← Ảnh trước',-1],['Ảnh sau →',1]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>album.scrollBy({left:dir*(album.clientWidth+12),behavior:'smooth'});controls.append(b)}album.after(controls)}
  }
})();
