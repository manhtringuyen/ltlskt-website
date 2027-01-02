'use strict';
(async()=>{
  const match=location.pathname.match(/^\/(?:ltlskt-website\/)?assets\/uploads\/([^/]+)$/);
  const message=document.getElementById('legacy-message');
  if(!match){message.textContent='Trang không tồn tại hoặc đã đổi địa chỉ.';return}
  try{
    const name=decodeURIComponent(match[1]);if(!/^[A-Za-z0-9._+~-]+$/.test(name))throw Error('Invalid path');
    const r=await fetch('/ltlskt-website/data/legacy-upload-map.json',{credentials:'omit'});
    if(!r.ok)throw Error('Missing map');
    const map=await r.json(),repo=Object.hasOwn(map,name)?map[name]:null;
    if(!['ltlskt-media-01','ltlskt-documents'].includes(repo))throw Error('Unknown asset');
    const url='https://manhtringuyen.github.io/'+repo+'/assets/uploads/'+encodeURIComponent(name)+location.search+location.hash;
    document.getElementById('legacy-title').textContent='Tệp đã chuyển sang kho lưu trữ mới';
    message.textContent='Đang chuyển đến địa chỉ mới…';const a=document.getElementById('legacy-link');a.href=url;a.hidden=false;
    location.replace(url);
  }catch{message.textContent='Không tìm được địa chỉ mới của tệp này.'}
})();
