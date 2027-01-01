'use strict';
(() => {
  const root=new URL('../',document.currentScript.src);
  const pathOK=p=>typeof p==='string'&&/^assets\/banners\/[a-f0-9]{32}\.webp$/.test(p);
  const active=(c,now=Date.now())=>c&&(!c.start||Date.parse(c.start)<=now)&&(!c.end||Date.parse(c.end)>now);
  // Trang đã chọn "Mặc định" không quay về banner trước đó; chỉ banner hết lịch mới dùng bản trước.
  const pick=(data,key)=>!data.pages?.[key]?null:active(data.pages[key])?data.pages[key]:active(data.previous?.[key])?data.previous[key]:null;
  const mounted=new WeakMap();
  function mount(el,c,resolve=p=>new URL(p,root).href){
    mounted.get(el)?.();
    if(!c||!c.images?.length)return;
    const title=el.querySelector('h1,h3'),original=title?[...title.childNodes].map(n=>n.cloneNode(true)):[], restore=()=>{if(title)title.replaceChildren(...original.map(n=>n.cloneNode(true)))};
    el.classList.add('site-banner');
    el.style.setProperty('--banner-height',Math.max(150,Math.min(600,c.height||350))+'px');
    el.style.setProperty('--banner-opacity',Math.max(0,Math.min(100,c.opacity??55))/100);
    el.style.setProperty('--banner-position',['left','center','right'].includes(c.position)?c.position:'center');
    const media=document.createElement('div');media.className='banner-media'+(c.mode==='collage'?' banner-collage':c.transition==='slide'?' banner-slide':'');
    const images=c.images.slice(0,c.mode==='static'?1:12);
    media.style.setProperty('--banner-cols',Math.min(4,images.length));
    const layers=images.map(item=>{const layer=document.createElement('div');layer.className='banner-layer';const im=document.createElement('img');im.src=resolve(item.path);im.alt=/^[\w-]*\d{5,}[\w-]*$/.test(item.alt||'')?item.title||'':item.alt||'';im.decoding='async';layer.append(im);media.append(layer);return layer});
    el.prepend(media);let index=0,timer=null,playing=false,controls=null,number=null,pause=null;
    function show(i){index=(i+layers.length)%layers.length;layers.forEach((n,j)=>{n.classList.toggle('active',c.mode==='collage'||j===index);n.setAttribute('aria-hidden',String(c.mode!=='collage'&&j!==index))});if(number)number.textContent=(index+1)+' / '+layers.length;if(c.mode!=='collage'&&!c.fixedTitle&&title&&images[index].title)title.textContent=images[index].title;else restore()}
    function stop(){clearInterval(timer);timer=null;playing=false;if(pause){pause.textContent='▶';pause.setAttribute('aria-label','Phát trình chiếu')}}
    function play(){stop();playing=true;timer=setInterval(()=>{if(!document.hidden)show(index+1)},Math.max(3,Math.min(30,c.interval||7))*1000);if(pause){pause.textContent='Ⅱ';pause.setAttribute('aria-label','Tạm dừng trình chiếu')}}
    if(c.mode==='slideshow'&&layers.length>1){controls=document.createElement('div');controls.className='banner-controls';const btn=(t,label,fn)=>{let b=document.createElement('button');b.type='button';b.textContent=t;b.setAttribute('aria-label',label);b.onclick=fn;return b};number=document.createElement('span');pause=btn('▶','Phát trình chiếu',()=>playing?stop():play());controls.append(btn('‹','Ảnh trước',()=>{stop();show(index-1)}),number,btn('›','Ảnh tiếp',()=>{stop();show(index+1)}),pause);el.append(controls);if(c.autoplay&&!matchMedia('(prefers-reduced-motion: reduce)').matches)play()}
    show(0);const dispose=()=>{stop();media.remove();controls?.remove();restore();el.classList.remove('site-banner');for(const k of ['height','opacity','position'])el.style.removeProperty('--banner-'+k);mounted.delete(el)};mounted.set(el,dispose);return dispose;
  }
  // Reuse unused legacy storage slots without changing the deployed admin API.
  const pageKeys=Object.freeze({"home":"home","thong-tin-chung":"giao-trinh","dao-tao":"dao-tao","nghien-cuu":"nghien-cuu","kien-truc-muon-noi":"tin-tuc"});
  const applied=new WeakMap();
  function main(data){
    const page=location.pathname.slice(root.pathname.length).replace(/index\.html$/,'').replace(/\/$/,'')||'home';
    const key=pageKeys[page];if(!key)return;
    const node=page==='home'?document.querySelector('.hero'):document.querySelector('main.section-page .pagehead');
    if(!node)return;const c=pick(data,key);if(applied.get(node)===c)return;mounted.get(node)?.();applied.set(node,c);if(c&&c.images?.every(x=>pathOK(x.path)))mount(node,page==='home'?c:{...c,height:250});
  }
  window.SiteBanner={mount,pageKeys};
  if(!location.pathname.includes('/admin/'))fetch(new URL('data/banners.json',root),{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(d=>{if(d?.version===1){main(d);setInterval(()=>main(d),30000)}}).catch(()=>{});
})();
