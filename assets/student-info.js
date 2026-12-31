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

const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const data=fetch(new URL('data/student-info.json',root),{cache:'no-cache'}).then(r=>r.ok?r.json():{}).catch(()=>({})).then(d=>d.notices||{});
async function nextDeadline(){const now=today();return Object.entries(await data).flatMap(([path,n])=>(n.deadlines||[]).map(x=>({...x,path}))).filter(x=>x.date>=now).sort((a,b)=>a.date.localeCompare(b.date))[0]||null}
async function pinned(){const now=today();return new Set(Object.entries(await data).filter(([,n])=>n.pinnedUntil&&n.pinnedUntil>=now).map(([path])=>path))}

const FILE=/\.(pdf|docx?|xlsx?|pptx?|zip|rar|dwg)(?=$|[?#])/i;
function files(body){const seen=new Set(),out=[];for(const a of body.querySelectorAll('a[href]')){const m=FILE.exec(a.href),name=a.textContent.trim();if(!m||!name||a.hasAttribute('download')&&/^tải (về|xuống)$/i.test(name)||seen.has(a.href))continue;seen.add(a.href);out.push({href:a.href,name:/^(tại đây|link|xem|tải về)$/i.test(name)?'Tệp đính kèm':name,type:m[1].toUpperCase()})}return out}
/* Khối tóm tắt ở đầu bài: chỉ hiện khi có mốc đã nhập hoặc từ hai tệp trở lên. */
async function addSummary(body,path){
 const facts=(await data)[path]?.facts||[],docs=files(body);
 if(!body.isConnected||body.querySelector('.notice-summary')||!facts.length&&docs.length<2)return;
 const box=el('section','notice-summary');box.setAttribute('aria-label','Tóm tắt thông báo');
 if(facts.length){box.append(el('h2','','Thông tin chính'));const dl=el('dl');for(const [k,v] of facts){const row=el('div');row.append(el('dt','',k),el('dd','',v));dl.append(row)}box.append(dl)}
 if(docs.length){box.append(el('h2','','Tài liệu đính kèm'));const ul=el('ul');for(const d of docs){const li=el('li'),a=el('a','',d.name);a.href=d.href;li.append(a,el('span','file-type',d.type));ul.append(li)}box.append(ul)}
 body.prepend(box);
}
/* Trên màn hình hẹp, đưa mục đang chọn vào vùng nhìn thấy của thanh cuộn ngang. */
function revealCurrent(){for(const a of document.querySelectorAll('.nav [aria-current],.section-tabs [aria-current],.topic-menu [aria-current],.article-topics [aria-current]')){const box=a.closest('.nav .wrap')||a.parentElement;if(a.matches('.searchbtn')||box.scrollWidth<=box.clientWidth)continue;const r=a.getBoundingClientRect(),b=box.getBoundingClientRect();if(r.left<b.left||r.right>b.right-60)box.scrollLeft+=r.left-b.left-24}}
window.LTLSKTInfo={revealCurrent,displayTitle,today,data,nextDeadline,pinned,addSummary};

/* Trang kho lưu trữ là HTML tĩnh do CMS ghi; chỉ đổi cách hiển thị tiêu đề. */
for(const a of document.querySelectorAll('.listing .item a'))a.textContent=displayTitle(a.textContent);
if(document.querySelector('main.wrap .layout article.body')){const h=document.querySelector('.heading h1');if(h)h.textContent=displayTitle(h.textContent)}
})();
