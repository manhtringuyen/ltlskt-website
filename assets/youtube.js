'use strict';
(() => {
  if(window.LTLSKTYoutube)return;
  const marker='#ltlskt-video', hosts=new Set(['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtube-nocookie.com','youtube-nocookie.com']);
  function parse(raw){
    if(typeof raw!=='string'||raw.length>2048)return null;
    let u;try{u=new URL(raw.trim())}catch{return null}
    if(u.protocol!=='https:'||!hosts.has(u.hostname)||u.username||u.password||u.port)return null;
    let id=null;const parts=u.pathname.split('/').filter(Boolean);
    if(u.hostname==='youtu.be'&&parts.length===1)id=parts[0];
    else if(u.pathname==='/watch'&&['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname))id=u.searchParams.get('v');
    else if(parts.length===2&&['shorts','live','embed'].includes(parts[0]))id=parts[1];
    if(!/^[A-Za-z0-9_-]{11}$/.test(id||''))return null;
    const watch='https://www.youtube.com/watch?v='+id;
    return {id,link:watch,marked:watch+marker,embed:'https://www.youtube-nocookie.com/embed/'+id};
  }
  function render(root){
    if(!root)return;
    for(const a of root.querySelectorAll('a[href]')){
      let u;try{u=new URL(a.href)}catch{continue}
      if(u.hash!==marker)continue;const v=parse(u.href);if(!v)continue;
      const label=a.textContent.trim()||'Video YouTube';
      const box=document.createElement('span');box.className='ltlskt-youtube';
      box.style.cssText='display:block;width:100%;max-width:960px;margin:16px auto;line-height:1.45;text-align:left';
      const frame=document.createElement('iframe');frame.src=v.embed;frame.title=label;frame.loading='lazy';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';frame.allowFullscreen=true;
      frame.style.cssText='display:block;width:100%;aspect-ratio:16/9;height:auto;border:0;background:#161616';
      const link=document.createElement('a');link.href=v.link;link.target='_blank';link.rel='noopener noreferrer';link.textContent=(label==='Video YouTube'?'':label+' · ')+'Xem trên YouTube ↗';link.style.cssText='display:inline-block;margin-top:6px;font-size:14px';
      box.append(frame,link);a.replaceWith(box);
    }
  }
  window.LTLSKTYoutube={parse,render};
  document.querySelectorAll('article.body').forEach(render);
})();