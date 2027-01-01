'use strict';
/* Tiện ích hiển thị dùng chung: tiêu đề dễ đọc, mốc thời gian, tóm tắt thông báo.
   Dữ liệu mốc và tóm tắt nằm ở data/student-info.json; bài viết gốc không bị sửa. */
(() => {
const root=new URL('../',document.currentScript.src);
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};

/* Chỉ chuyển kiểu chữ cho thông báo học vụ; bài nghiên cứu và tiêu đề có tên người giữ nguyên. */
const NOTICE=/^(THÔNG BÁO|LỊCH (HỌC|CHẤM|THI|NỘP|KIỂM|BẢO VỆ|LÀM|NGHỈ|PHÂN|DUYỆT|GIAO)|CHẤM|KIỂM TRA|ĐIỂM (?!QUA )|KẾ HOẠCH|DANH SÁCH|ĐỒ ÁN|NHIỆM VỤ|QUY ĐỊNH|BẢO VỆ|PHÂN CÔNG|ĐIỀU CHỈNH|SƠ KHẢO|ĐỀ ĐỒ ÁN|HỌC KỲ)/;
const NAMES=/(THẦY|THÀY|(^| )CÔ |HÙNG VƯƠNG|PGS|TS\.|ANH NGỮ)/;
const ACRONYMS=new Set('BM CBKT DATH DATN ĐATN ĐATH ĐQT ĐHXD ĐHXDHN GVHD HP HUCE KD KDE KDF KDNT KTS KT LOP LOPHL LTLSKT NCKH NCS NT NV PFIEV QH SV TN TTCBKT TTTN VP ZOOM I II III IV A B C D E F M N P T V'.split(' '));
const PROPER=[['quốc khánh','Quốc khánh'],['design studio','Design Studio'],['xuyên việt','xuyên Việt'],['hà nội','Hà Nội'],['việt nam','Việt Nam'],['lý thuyết và lịch sử kiến trúc','Lý thuyết và Lịch sử kiến trúc'],['lý thuyết & lịch sử kiến trúc','Lý thuyết & Lịch sử kiến trúc']];
function displayTitle(value){
 const t=String(value||'').normalize('NFC'),letters=t.match(/\p{L}/gu)||[];
 if(!letters.length||letters.filter(c=>c!==c.toLowerCase()).length/letters.length<=.7||!NOTICE.test(t)||NAMES.test(t))return t;
 let s=t.replace(/[\p{L}\p{N}]+/gu,w=>/\p{N}/u.test(w)||ACRONYMS.has(w)?w:w.toLowerCase());
 for(const [a,b] of PROPER)s=s.replaceAll(a,b);
 return s.charAt(0).toUpperCase()+s.slice(1);
}

// All comparisons are in Vietnam time. A date-only deadline expires at midnight.
const clock=(date=new Date())=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(x=>[x.type,x.value]));return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute}};
const today=()=>clock().date;
const isDate=s=>typeof s==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const isTime=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const dateText=s=>s.split('-').reverse().join('/');
const clean=(s,n)=>{if(typeof s!=='string'||s.length>n)throw Error('Dữ liệu thời hạn quá dài hoặc không hợp lệ.');return s.trim()};
function validate(n){
 if(!n||typeof n!=='object'||Array.isArray(n))throw Error('Dữ liệu tiến độ không hợp lệ.');
 const out={};
 const hasScopes=Object.hasOwn(n,'pinHome')||Object.hasOwn(n,'pinCategory');
 for(const k of ['pinHome','pinCategory']){if(Object.hasOwn(n,k)&&typeof n[k]!=='boolean')throw Error('Phạm vi ghim không hợp lệ.');if(n[k]===true||!hasScopes&&n.pinnedUntil)out[k]=true}
 if(n.pinnedUntil){if(!isDate(n.pinnedUntil))throw Error('Ngày hết ghim không hợp lệ.');if(out.pinHome||out.pinCategory)out.pinnedUntil=n.pinnedUntil}
 if(n.period){const p=n.period;if(!isDate(p.start)||!isDate(p.end)||p.end<=p.start)throw Error('Tiến độ cần ngày bắt đầu và ngày kết thúc sau ngày bắt đầu.');out.period={title:clean(p.title||'',100),group:clean(p.group||'',80),start:p.start,end:p.end};if(!out.period.title)throw Error('Nhập tên giai đoạn học tập.')}
 if(n.deadlines){if(!Array.isArray(n.deadlines)||n.deadlines.length>8)throw Error('Tối đa 8 mốc thời gian trong một bài.');out.deadlines=n.deadlines.map(d=>{const title=clean(d.title||'',130);if(!title||!isDate(d.date))throw Error('Mỗi mốc cần tên và ngày hợp lệ.');const x={title,date:d.date};for(const k of ['group','place','note'])if(d[k])x[k]=clean(d[k],k==='note'?180:100);for(const k of ['startTime','endTime'])if(d[k]){if(!isTime(d[k]))throw Error('Giờ không hợp lệ.');x[k]=d[k]}if(x.startTime&&x.endTime&&x.endTime<x.startTime)throw Error('Giờ kết thúc phải sau giờ bắt đầu.');return x})}
 if(n.facts){if(!Array.isArray(n.facts)||n.facts.length>12)throw Error('Tối đa 12 dòng thông tin bổ sung.');out.facts=n.facts.map(x=>{if(!Array.isArray(x)||x.length!==2)throw Error('Thông tin bổ sung không hợp lệ.');return [clean(x[0],80),clean(x[1],200)]}).filter(x=>x[0]&&x[1])}
 return out;
}
const markerHash='#ltlskt-schedule';
function encode(n){const bytes=new TextEncoder().encode(JSON.stringify(validate(n)));return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function decode(s){if(typeof s!=='string'||s.length>3700||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Mã thời hạn không hợp lệ.');return validate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)))))}
function marker(n,site=root){const u=new URL('dao-tao/',site);u.searchParams.set('schedule',encode(n));u.hash=markerHash;if(u.href.length>3900)throw Error('Dữ liệu mốc quá dài; rút gọn nội dung hoặc tách thành bài khác.');return u.href}
function extract(body,base,site=root){let result=null;for(const a of body.querySelectorAll('a[href]')){let u;try{u=new URL(a.getAttribute('href'),base)}catch{continue}if(u.origin!==site.origin||u.pathname!==new URL('dao-tao/',site).pathname||u.hash!==markerHash)continue;result=decode(u.searchParams.get('schedule'));a.remove()}return result}
const data=fetch(new URL('data/student-info.json',root),{cache:'no-cache'}).then(r=>r.ok?r.json():{}).catch(()=>({})).then(d=>d.notices||{});
const deadlineNote=d=>[d.group,[d.startTime,d.endTime].filter(Boolean).join('–'),d.place,d.note].filter(Boolean).join(' · ');
function listDeadlines(notices,paths,now=clock()){const allowed=new Set(paths);return Object.entries(notices).filter(([path])=>allowed.has(path)).flatMap(([path,n])=>(n.deadlines||[]).map(x=>({...x,path}))).filter(x=>isDate(x.date)&&(x.date>now.date||x.date===now.date&&(!x.endTime||x.endTime>=now.time))).sort((a,b)=>a.date.localeCompare(b.date)||(a.startTime||'23:59').localeCompare(b.startTime||'23:59')||a.path.localeCompare(b.path))}
function periodProgress(p,date=today()){if(!p||!isDate(p.start)||!isDate(p.end)||p.end<=p.start||date>p.end)return null;const diff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000),total=diff(p.end,p.start),elapsed=Math.max(0,Math.min(total,diff(date,p.start)));return {...p,total,elapsed,percent:Math.round(100*elapsed/total),week:date<p.start?0:Math.floor(elapsed/7)+1}}
async function upcoming(paths,now=clock()){return listDeadlines(await data,paths,now)}
async function nextDeadline(paths){return (await upcoming(paths))[0]||null}
function listPinned(notices,scope='home',now=today()){if(!['home','category'].includes(scope))return new Set();const key=scope==='home'?'pinHome':'pinCategory';return new Set(Object.entries(notices).filter(([,n])=>{try{const v=validate(n);return v[key]&&(!v.pinnedUntil||v.pinnedUntil>=now)}catch{return false}}).map(([path])=>path))}
async function pinned(scope='home'){return listPinned(await data,scope)}
async function progress(paths){const allowed=new Set(paths);return Object.entries(await data).filter(([path])=>allowed.has(path)).map(([path,n])=>({...periodProgress(n.period),path})).filter(p=>p.start).sort((a,b)=>a.end.localeCompare(b.end))}
function factsFor(n={}){const facts=[...(n.facts||[])];if(n.period)facts.unshift(['Giai đoạn',n.period.title+(n.period.group?' · '+n.period.group:'')],['Thời gian',dateText(n.period.start)+' – '+dateText(n.period.end)]);for(const d of n.deadlines||[])facts.push([d.title+(d.group?' · '+d.group:''),[dateText(d.date),[d.startTime,d.endTime].filter(Boolean).join('–'),d.place,d.note].filter(Boolean).join(' · ')]);return facts}

const FILE=/\.(pdf|docx?|xlsx?|pptx?|zip|rar|dwg)(?=$|[?#])/i;
function files(body){const seen=new Set(),out=[];for(const a of body.querySelectorAll('a[href]')){const m=FILE.exec(a.href),name=a.textContent.trim();if(!m||!name||a.hasAttribute('download')&&/^tải (về|xuống)$/i.test(name)||seen.has(a.href))continue;seen.add(a.href);out.push({href:a.href,name:/^(tại đây|link|xem|tải về)$/i.test(name)?'Tệp đính kèm':name,type:m[1].toUpperCase()})}return out}
/* Khối tóm tắt ở đầu bài: chỉ hiện khi có mốc đã nhập hoặc từ hai tệp trở lên. */
async function addSummary(body,path){
 const facts=factsFor((await data)[path]),docs=files(body);
 if(!body.isConnected||body.querySelector('.notice-summary')||!facts.length&&docs.length<2)return;
 const box=el('section','notice-summary');box.setAttribute('aria-label','Tóm tắt thông báo');
 if(facts.length){box.append(el('h2','','Thông tin chính'));const dl=el('dl');for(const [k,v] of facts){const row=el('div');row.append(el('dt','',k),el('dd','',v));dl.append(row)}box.append(dl)}
 if(docs.length){box.append(el('h2','','Tài liệu đính kèm'));const ul=el('ul');for(const d of docs){const li=el('li'),a=el('a','',d.name);a.href=d.href;li.append(a,el('span','file-type',d.type));ul.append(li)}box.append(ul)}
 body.prepend(box);
}
/* Trên màn hình hẹp, đưa mục đang chọn vào vùng nhìn thấy của thanh cuộn ngang. */
function revealCurrent(){for(const a of document.querySelectorAll('.nav [aria-current],.section-tabs [aria-current],.topic-menu [aria-current],.article-topics [aria-current]')){const box=a.closest('.nav .wrap')||a.parentElement;if(a.matches('.searchbtn')||box.scrollWidth<=box.clientWidth)continue;const r=a.getBoundingClientRect(),b=box.getBoundingClientRect();if(r.left<b.left||r.right>b.right-60)box.scrollLeft+=r.left-b.left-24}}
// Mobile navigation: keep search and the active section visible instead of clipping
// full primary labels. Topic and category tabs still scroll horizontally.
function mobileNav(){const nav=document.querySelector('.nav .wrap');if(!nav||!nav.querySelector('.searchbtn')||nav.querySelector('.mobile-menu-toggle'))return;const b=el('button','mobile-menu-toggle','☰ Menu');b.type='button';b.setAttribute('aria-expanded','false');b.addEventListener('click',()=>{const open=nav.classList.toggle('mobile-menu-open');b.setAttribute('aria-expanded',String(open))});nav.prepend(b)}
mobileNav();

/* Thumbnail: prefer article metadata or existing gallery image, then article body.
   Only resolve images near the viewport; the department logo is always available. */
const logo=new URL('assets/department-logo.jpg',root).href;
const imageURL=(v,base=root)=>{try{if(!v||typeof v!=='string')return null;const u=new URL(v,base);return ['http:','https:'].includes(u.protocol)&&!/(?:^|\/)(?:department-logo|gravatar|avatar|blank|spacer|pixel|tracking)(?:[./_-]|$)/i.test(u.pathname)?u.href:null}catch{return null}};
const thumbCache=new Map(), queue=[], jobs=new WeakMap();let running=0;
function drain(){while(running<4&&queue.length){const img=queue.shift(),job=jobs.get(img);if(!img.isConnected||!job)continue;running++;job().catch(()=>{}).finally(()=>{running--;drain()})}}
const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);queue.push(e.target)}drain()},{rootMargin:'250px'}):null;
function candidates(path){
 if(!thumbCache.has(path))thumbCache.set(path,(async()=>{
  const url=new URL(path,root);if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return [];
  const r=await fetch(url,{cache:'no-cache'});if(!r.ok)return [];
  const doc=new DOMParser().parseFromString(await r.text(),'text/html');
  const values=[doc.querySelector('meta[property="og:image"]')?.content,...[...doc.querySelectorAll('article.body img')].filter(i=>!i.closest('.notice-summary')&&Number(i.getAttribute('width')||100)>2&&Number(i.getAttribute('height')||100)>2).flatMap(i=>[i.getAttribute('data-src'),i.getAttribute('src')])];
  return [...new Set(values.map(v=>imageURL(v,url)).filter(Boolean))].slice(0,8);
 })().catch(()=>[]));return thumbCache.get(path);
}
function thumbnail(path,preferred){
 const img=el('img','article-thumbnail is-logo');img.alt='';img.width=88;img.height=72;img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.src=logo;
 jobs.set(img,async()=>{let list=[imageURL(preferred)].filter(Boolean);let loaded=false;
  const tryImages=async urls=>{for(const url of urls){if(!img.isConnected)return false;const ok=await new Promise(resolve=>{const probe=new Image();probe.referrerPolicy='no-referrer';let timer=setTimeout(()=>resolve(false),8000);probe.onload=()=>{clearTimeout(timer);resolve(probe.naturalWidth>2&&probe.naturalHeight>2)};probe.onerror=()=>{clearTimeout(timer);resolve(false)};probe.src=url});if(ok){img.onerror=()=>{img.onerror=null;img.classList.add('is-logo');img.src=logo};img.src=url;img.classList.remove('is-logo');return true}}return false};
  if(list.length)loaded=await tryImages(list);if(!loaded&&img.isConnected)await tryImages((await candidates(path)).filter(u=>!list.includes(u)));
 });
 if(observer)observer.observe(img);else setTimeout(()=>{queue.push(img);drain()},0);return img;
}
function addAdminNav(){
 const nav=document.querySelector('.nav .wrap'),search=nav?.querySelector('.searchbtn');if(!search||nav.querySelector('.admin-login'))return;
 const a=el('a','admin-login','Quản lý website');a.href=new URL('admin/',root);search.after(a);
 const measure=()=>document.documentElement.style.setProperty('--main-nav-height',nav.closest('.nav').offsetHeight+'px');measure();if(typeof ResizeObserver==='function')new ResizeObserver(measure).observe(nav);
}
addAdminNav();

window.LTLSKTInfo={thumbnail,revealCurrent,displayTitle,today,clock,data,nextDeadline,pinned,listPinned,addSummary,validate,marker,extract,decode,factsFor,deadlineNote,upcoming,progress,listDeadlines,periodProgress};

/* Trang kho lưu trữ tĩnh: thêm ảnh đại diện mà không sửa nội dung bài. */
for(const row of document.querySelectorAll('.listing .item,.portal #notices .notice')){const a=row.querySelector('a[href]'),time=row.querySelector('time');if(!a||!time)continue;a.textContent=displayTitle(a.textContent);const url=new URL(a.href),path=url.pathname.slice(root.pathname.length).replace(/\/$/,'/index.html');if(!/^20\d{2}\//.test(path))continue;const meta=el('div','post-meta');time.before(meta);meta.append(time,thumbnail(path));}
if(document.querySelector('main.wrap .layout article.body')){const h=document.querySelector('.heading h1');if(h)h.textContent=displayTitle(h.textContent)}
})();


