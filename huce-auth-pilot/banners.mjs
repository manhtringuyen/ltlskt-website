// Banner configuration is intentionally independent of WordPress and post publishing.
export const BANNER_PAGES=['home','gioithieu','doi-ngu','giao-trinh','tin-tuc','dao-tao','nghien-cuu'];
export const EMPTY_BANNERS={version:1,pages:{},previous:{},library:[]};
const pathOK=p=>typeof p==='string'&&/^assets\/banners\/[a-f0-9]{32}\.webp$/.test(p);
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const json=v=>JSON.stringify(v,null,2)+'\n';
const dateOK=s=>s===''||typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+07:00$/.test(s)&&Number.isFinite(Date.parse(s));
const text=(s,n)=>{if(typeof s!=='string'||s.length>n)fail(400,'Tiêu đề ảnh không hợp lệ.');return s.trim()};
export function validateBanner(c){
  if(!c||!['static','slideshow','collage'].includes(c.mode)||!Array.isArray(c.images)||!c.images.length||c.images.length>12||c.mode==='static'&&c.images.length!==1||c.mode==='collage'&&c.images.length<2)fail(400,'Chọn số ảnh phù hợp (tối đa 12).');
  if(!Number.isInteger(c.height)||c.height<150||c.height>600||!Number.isInteger(c.opacity)||c.opacity<0||c.opacity>100||!Number.isInteger(c.interval)||c.interval<3||c.interval>30||!['left','center','right'].includes(c.position)||!['fade','slide'].includes(c.transition)||typeof c.autoplay!=='boolean'||typeof c.fixedTitle!=='boolean'||!dateOK(c.start)||!dateOK(c.end)||c.start&&c.end&&Date.parse(c.end)<=Date.parse(c.start))fail(400,'Thiết lập banner không hợp lệ.');
  const images=c.images.map(x=>{if(!x||!pathOK(x.path))fail(400,'Đường dẫn ảnh không hợp lệ.');return {path:x.path,title:text(x.title,160),alt:text(x.alt,250)}});
  if(new Set(images.map(x=>x.path)).size!==images.length)fail(400,'Không sử dụng cùng một ảnh hai lần.');
  return {mode:c.mode,height:c.height,opacity:c.opacity,interval:c.interval,position:c.position,transition:c.transition,autoplay:c.autoplay,fixedTitle:c.fixedTitle,start:c.start,end:c.end,images};
}
export async function bannerRequest(g,h,actor,route,data){
  if(actor.role!=='admin')fail(403,'Chỉ quản trị viên được quản lý giao diện.');
  const p='data/banners.json', file=await g.file(p,h,true);
  const old=file?JSON.parse(file.text):structuredClone(EMPTY_BANNERS);
  if(old.version!==1||!old.pages||!old.previous||!Array.isArray(old.library)||old.library.some(x=>!pathOK(x)))fail(503,'Cấu hình banner không hợp lệ.');
  if(route==='/cms/banner-read')return {head:h,config:old};
  if(!BANNER_PAGES.includes(data.page))fail(400,'Trang không hợp lệ.');
  const page=data.page, entries=[], cfg=structuredClone(old);
  if(data.action==='restore'||data.action==='reset'){
    const next=data.action==='restore'?old.previous[page]:null;
    if(data.action==='restore'&& !Object.hasOwn(old.previous,page))fail(400,'Không có bản trước.');
    cfg.previous[page]=old.pages[page]||null;
    if(next)cfg.pages[page]=validateBanner(next);else delete cfg.pages[page];
  }else if(data.action==='save'){
    const next=validateBanner(data.config), items=data.attachments;
    if(!Array.isArray(items)||items.length>12)fail(400,'Danh sách ảnh không hợp lệ.');
    const library=new Set(old.library), seen=new Set(), required=new Set(next.images.map(x=>x.path));let size=0;
    for(const x of items){
      if(!pathOK(x?.path)||!required.has(x.path)||seen.has(x.path)||library.has(x.path)||typeof x.content!=='string'||x.content.length>2200000||x.content.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(x.content))fail(400,'Ảnh tải lên không hợp lệ.');
      let raw;try{raw=atob(x.content)}catch{fail(400,'Ảnh không hợp lệ.')}
      if(raw.length<16||raw.slice(0,4)!=='RIFF'||raw.slice(8,12)!=='WEBP'||raw.length>1500000)fail(400,'Chỉ nhận ảnh WebP đã tối ưu, tối đa 1,5 MB.');
      size+=raw.length;if(size>10000000)fail(400,'Tổng ảnh vượt 10 MB.');
      if(await g.file(x.path,h,true))fail(409,'Tệp ảnh đã tồn tại.');
      seen.add(x.path);library.add(x.path);
    }
    if(next.images.some(x=>!library.has(x.path)))fail(400,'Ảnh không có trong thư viện.');
    if(library.size>500)fail(400,'Thư viện đã đủ 500 ảnh.');
    for(const x of items){const b=await g.api('git/blobs','POST',{content:x.content,encoding:'base64'});entries.push({path:x.path,mode:'100644',type:'blob',sha:b.sha});}
    cfg.previous[page]=old.pages[page]||null;cfg.pages[page]=next;cfg.library=[...library];
  }else fail(400,'Thao tác không hợp lệ.');
  entries.push({path:p,mode:'100644',type:'blob',content:json(cfg)});
  return {head:await g.commit(h,entries,'HUCE CMS: cập nhật banner '+page),config:cfg};
}
