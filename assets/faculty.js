'use strict';
(() => {
const root=new URL('../',document.currentScript.src);
const types={publication:'Công bố khoa học',research:'Hướng nghiên cứu',project:'Đề tài và dự án nghiên cứu',teaching:'Giảng dạy',activity:'Hoạt động chuyên môn',other:'Bài viết liên quan'};
const roles={author:'Tác giả',coauthor:'Đồng tác giả',lead:'Chủ nhiệm',member:'Thành viên',advisor:'Hướng dẫn',participant:'Tham gia',related:'Liên quan'};
const get=()=>fetch(new URL('data/faculty.json',root),{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('faculty');return r.json()});
const data=get();data.catch(()=>{});
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n};
const href=(p)=>new URL('thong-tin-chung/?'+new URLSearchParams({muc:'doi-ngu',tab:p.kind==='guest'?'1':'0',gv:p.id}),root);
const a=(txt,url)=>{const n=el('a','',txt);n.href=url;return n};
const photo=p=>{const box=el('div','faculty-photo');if(p.photo){const img=el('img');img.src=new URL(p.photo,root);img.alt=p.name;img.loading='lazy';img.onerror=()=>img.remove();box.append(img)}else box.append(el('span','',p.name.split(' ').slice(-2).map(s=>s[0]).join('')));return box};
const css=el('link');css.rel='stylesheet';css.href=new URL('assets/faculty.css?v=1',root);document.head.append(css);
function section(target,label,items){const s=el('section','faculty-section');s.append(el('h3','',label));if(items.length){const l=el('ul');for(const v of items){const li=el('li');li.append(typeof v==='string'?document.createTextNode(v):v);l.append(li)}s.append(l)}else s.append(el('p','faculty-empty','Đang cập nhật'));target.append(s)}
async function directory(target,all,t,id,articleRoute){const d=await data;target.replaceChildren();const kind=t===1?'guest':'staff';
if(!id){const grid=el('div','faculty-grid');for(const p of d.profiles.filter(p=>p.kind===kind)){const card=a('',href(p));card.className='faculty-card';card.append(photo(p),el('strong','',p.name));if(p.title)card.append(el('span','',p.title));if(p.position)card.append(el('span','faculty-position',p.position));grid.append(card)}target.append(grid);if(!grid.children.length)target.append(el('p','faculty-empty','Đang cập nhật'));return}
const p=d.profiles.find(p=>p.id===id);if(!p){target.append(el('p','faculty-empty','Không tìm thấy hồ sơ giảng viên.'));return}
const back=new URL(href(p));back.searchParams.delete('gv');target.append(a('← Đội ngũ giảng viên',back));
const head=el('div','faculty-heading'),text=el('div');text.append(el('h2','',p.name));if(p.title)text.append(el('p','',p.title));if(p.position)text.append(el('p','faculty-position',p.position));if(p.email)text.append(a(p.email,'mailto:'+p.email));for(const [key,label] of [['googleScholar','Google Scholar'],['orcid','ORCID']]){if(!p[key])continue;try{const u=new URL(p[key]);if(u.protocol!=='https:'||u.username||u.password)continue;const row=el('p'),link=a(label,u.href);link.target='_blank';link.rel='noopener noreferrer';row.append(link);text.append(row)}catch{}}if(p.cv){const row=el('p');row.append(a('Hồ sơ khoa học (CV)',new URL(p.cv,root)));text.append(row)}head.append(photo(p),text);target.append(head);document.title=p.name+' | LTLSKT – HUCE';
const bio=el('section','faculty-section');bio.append(el('h3','','Giới thiệu'),el('p','',p.bio||'Đang cập nhật'));target.append(bio);
section(target,'Quá trình đào tạo',p.education||[]);section(target,'Học phần giảng dạy',p.teaching||[]);section(target,'Hướng nghiên cứu',p.researchInterests||[]);
const byPath=new Map(all.map(x=>[x.path,x]));for(const [type,label] of Object.entries(types)){const list=d.relations.filter(r=>r.facultyId===p.id&&r.type===type&&byPath.has(r.path)).sort((a,b)=>byPath.get(b.path).date.localeCompare(byPath.get(a.path).date)).map(r=>{const v=byPath.get(r.path),span=el('span');span.append(a(v.shortTitle||v.title,new URL(articleRoute(v),root)),el('small','faculty-role',roles[r.role]+' · '+v.date.slice(0,4)));return span});section(target,type==='research'?'Bài viết về hướng nghiên cứu':type==='teaching'?'Nội dung giảng dạy liên quan':label,list)}
section(target,'Hoạt động nghề nghiệp và thành tựu',p.professional||[]);
}
async function article(target,path){if(!target||target.querySelector('.faculty-references'))return;const d=await data;const linked=d.relations.filter(r=>r.path===path);if(!linked.length)return;const box=el('section','faculty-references');box.append(el('h3','','Giảng viên liên quan'));const list=el('ul');for(const fid of new Set(linked.map(r=>r.facultyId))){const p=d.profiles.find(x=>x.id===fid);if(!p)continue;const li=el('li');li.append(a(p.name,href(p)),el('small','faculty-role',[...new Set(linked.filter(r=>r.facultyId===fid).map(r=>roles[r.role]))].join(' · ')));list.append(li)}box.append(list);if(list.children.length)target.append(box)}
window.LTLSKTFaculty={directory,article};
})();