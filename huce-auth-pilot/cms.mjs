import {legacyURL,rewriteLegacyHTML} from './legacy.mjs';
import {storageURL,storeAttachments,storageStatus,rewriteAttachmentURLs} from './storage.mjs';
import {structureRequest} from './structure.mjs';
import {audited,describeCMS} from './audit.mjs';
import {gh,installationToken,REPO} from './github.mjs';
import {facultyRequest} from './faculty.mjs';
import {bannerRequest} from './banners.mjs';
const ROOT='https://manhtringuyen.github.io/ltlskt-website/';
const enc=new TextEncoder(), decoder=new TextDecoder();
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const validPath=p=>typeof p==='string'&&/^\d{4}\/\d{2}\/\d{2}\/[a-z0-9][a-z0-9-]*\/index\.html$/.test(p);
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateText=d=>d.split('-').reverse().join('/');
const slug=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,85).replace(/-+$/,'')||'bai-viet';
const sortPosts=ps=>[...ps].sort((a,b)=>b.date.localeCompare(a.date)||String(b.updated||'').localeCompare(String(a.updated||''))||a.path.localeCompare(b.path));
const json=v=>JSON.stringify(v,null,2)+'\n';
const blob=(path,content)=>({path,mode:'100644',type:'blob',content});
const blobRef=(path,sha)=>({path,mode:'100644',type:'blob',sha});
const CATS=['Đào tạo','Đồ án','Tốt nghiệp','Chuyên đề','Lịch chấm','Vẽ ghi','Thông báo','Nghiên cứu','Hoạt động'];
const allowed=new Set('p div span br h2 h3 h4 ul ol li b strong i em u s strike blockquote hr figure figcaption small img a table thead tbody tfoot tr td th mark iframe'.split(' '));
const voids=new Set(['br','hr','img']);
const uploadPath=p=>typeof p==='string'&&/^assets\/uploads\/[a-f0-9]{16}-[a-z0-9][a-z0-9-]{0,80}\.(pdf|jpe?g|png|webp|gif|docx?|xlsx?|pptx?|dwg|zip|csv)$/.test(p);
function string(v,max,required=false){if(typeof v!=='string'||v.length>max||required&&!v.trim())fail(400,'Nội dung không hợp lệ hoặc vượt giới hạn.');return v.trim()}
function safeURL(raw,tag,section=false){if(typeof raw!=='string'||raw.length>4000)return null;try{const u=new URL(legacyURL(raw),ROOT);if(u.username||u.password)return null;if(tag==='a'&&u.protocol==='mailto:')return u.href;if(u.protocol!=='https:'&&!(section&&tag==='a'&&u.protocol==='http:'))return null;if(tag==='iframe'&&(!(u.href.startsWith(ROOT+'assets/uploads/')||storageURL(u.href,'pdf'))||!u.pathname.toLowerCase().endsWith('.pdf')))return null;return u.href}catch{return null}}
export function renderBody(nodes,path,{section=false}={}){
  let total=0, visible=false;
  const visit=(n,depth=0)=>{
    if(++total>15000||depth>35)fail(400,'Nội dung quá phức tạp.');
    if(typeof n==='string'){if(n.length>200000)fail(400,'Đoạn văn quá dài.');if(n.trim())visible=true;return esc(n)}
    if(!n||typeof n!=='object'||Array.isArray(n)||!allowed.has(n.tag)||!Array.isArray(n.children))fail(400,'Định dạng bài viết không được hỗ trợ.');
    const tag=n.tag,a=n.attrs||{};let attrs='';
    if(['a','img','iframe'].includes(tag)){const attr=tag==='a'?'href':'src',url=safeURL(a[attr],tag,section);if(!url)fail(400,'Liên kết hoặc tệp đính kèm không hợp lệ.');const href=url.startsWith(ROOT)?'../'.repeat(path.split('/').length-1)+url.slice(ROOT.length):url; attrs+=' '+attr+'="'+esc(href)+'"';visible=true;
      if(tag==='a')attrs+=' target="_blank" rel="noopener noreferrer"';
      if(tag==='img')attrs+=' alt="'+esc(string(a.alt||'',500))+'" loading="lazy"';
      if(tag==='iframe')attrs+=' class="pdf-preview" title="'+esc(string(a.title||'Tài liệu PDF',500))+'" loading="lazy"';
    }
    const classes=typeof a.class==='string'?a.class.split(/\s+/).filter(c=>tag==='div'&&/^(wp-block-file|cms-table-wrap|cms-album|cms-grid|cms-feature|cms-slide|cms-cols-[234])$/.test(c)||tag==='table'&&c==='cms-table'||['td','th'].includes(tag)&&/^(cms-align-(left|center|right)|cms-w-(10|20|30|40|50|60|70|80|90|100))$/.test(c)||tag==='figure'&&/^cms-(image|size-(full|medium|small)|place-(left|center|right))$/.test(c)||tag==='span'&&c==='cms-caption'||tag==='small'&&c==='cms-credit'||['p','div','h2','h3','h4','li','blockquote','td','th'].includes(tag)&&/^cms-text-(left|center|right|justify)$/.test(c)||['span','a','b','strong','i','em','u','s','strike','mark','p','div','h2','h3','h4','li','blockquote','td','th'].includes(tag)&&/^cms-color-(black|gray|red|crimson|orange|gold|green|teal|blue|navy|purple|brown)$/.test(c)).join(' '):'';
    const galleryClasses=section&&typeof a.class==='string'?a.class.split(/\s+/).filter(c=>['div','figure'].includes(tag)&&/^(photo-gallery|book-gallery|gallery-group|gallery-card|staff-gallery)$/.test(c)).join(' '):'';
    if(classes||galleryClasses)attrs+=' class="'+esc([classes,galleryClasses].filter(Boolean).join(' '))+'"';
    if(['td','th'].includes(tag))for(const k of ['colspan','rowspan'])if(Number.isInteger(Number(a[k]))&&Number(a[k])>0&&Number(a[k])<100)attrs+=' '+k+'="'+Number(a[k])+'"';
    if(voids.has(tag)){if(n.children.length)fail(400,'Định dạng không hợp lệ.');return '<'+tag+attrs+'>'}
    if(tag==='iframe'&&n.children.length)fail(400,'Định dạng PDF không hợp lệ.');
    return '<'+tag+attrs+'>'+n.children.map(x=>visit(x,depth+1)).join('')+'</'+tag+'>';
  };
  if(!Array.isArray(nodes))fail(400,'Nội dung bài viết không hợp lệ.');
  const out=nodes.map(n=>visit(n)).join('');if(!visible||out.length>500000)fail(400,'Bài viết trống hoặc quá dài.');return out;
}

function pageTemplate(p,body){const cover=body.match(/<img\b[^>]*\bsrc="(https:\/\/[^"]+)"/i)?.[1];const social='<meta property="og:type" content="article"><meta property="og:title" content="'+esc(p.title)+'"><meta property="og:description" content="'+esc(p.summary||'')+'"><meta property="og:url" content="'+esc(ROOT+p.path)+'">'+(cover?'<meta property="og:image" content="'+cover+'">':'');const root='../'.repeat(p.path.split('/').length-1);return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(p.title)+' | Lý thuyết và Lịch sử Kiến trúc – HUCE</title>'+social+'<link rel="stylesheet" href="'+root+'assets/articles.css?v=album-table-1"><script defer src="'+root+'assets/album.js"></script><link rel="icon" type="image/jpeg" sizes="180x180" href="'+root+'assets/department-logo.jpg"></head><body><div class="utility"><div class="wrap">TRƯỜNG ĐẠI HỌC XÂY DỰNG HÀ NỘI · KHOA KIẾN TRÚC VÀ QUY HOẠCH</div></div><header class="brand"><div class="wrap"><a href="'+root+'" class="wordmark" aria-label="Trang chủ"><img class="department-logo" src="'+root+'assets/department-logo.jpg" width="180" height="180" alt="Logo Bộ môn Lý thuyết và Lịch sử Kiến trúc"></a><div class="brandname">LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>THEORY &amp; HISTORY OF ARCHITECTURE</small></div></div></header><nav class="nav" aria-label="Điều hướng chính"><div class="wrap"><a href="'+root+'">Trang chủ</a><a href="'+root+'gioithieu/index.html">Giới thiệu</a><a href="'+root+'doi-ngu/index.html">Đội ngũ</a><a href="'+root+'#dao-tao">Đào tạo</a><a href="'+root+'#nghien-cuu">Nghiên cứu</a><a href="'+root+'giao-trinh/index.html">Thư viện</a><a aria-current="page" href="'+root+'tin-tuc/index.html">Thông báo</a><span class="nav-tools"><a href="'+root+'#noi-bo">Tài nguyên nội bộ ↗</a><a href="'+root+'admin/">Quản lý website</a></span></div></nav><main class="wrap"><a class="back" href="'+root+'tin-tuc/">← Tất cả thông báo</a><div class="heading"><div class="type">'+esc(p.category)+'</div><h1>'+esc(p.title)+'</h1><div class="meta"><time datetime="'+p.date+'">'+dateText(p.date)+'</time> · Nhóm chuyên môn LTLSKT</div></div><div class="layout"><article class="body">'+body+'</article><aside class="source"><h2>Thông báo</h2><p>Tra cứu các thông báo khác của Nhóm chuyên môn.</p><a href="'+root+'tin-tuc/">Xem tất cả thông báo →</a></aside></div></main><footer><div class="wrap">Nhóm chuyên môn Lý thuyết và Lịch sử Kiến trúc · HUCE<p class="department-contact">Mọi câu hỏi, thắc mắc, vui lòng liên hệ email <a href="mailto:bm.ltlskt@huce.edu.vn">bm.ltlskt@huce.edu.vn</a></p></div></footer></body></html>'}
  const hrefFor=p=>p.path.replace(/index\.html$/,'');
  function homeMarkup(p){const [y,m,d]=p.date.split('-');return '<article class="notice"><time datetime="'+p.date+'">'+d+'<small>TH'+m+' · '+y+'</small></time><div><small>'+esc(p.category.toUpperCase())+'</small><h3><a href="'+esc(hrefFor(p))+'">'+esc(p.shortTitle||p.title)+'</a></h3><p>'+esc(p.summary||'Xem bài viết')+'</p></div></article>'}
  function archiveMarkup(p){return '<article class="item" data-category="'+esc(p.category)+'"><time datetime="'+p.date+'">'+dateText(p.date)+'</time><div><span class="type">'+esc(p.category)+'</span><a href="../'+esc(hrefFor(p))+'">'+esc(p.title)+'</a></div></article>'}
function replaceOne(src,re,fn){let count=0;const out=src.replace(re,(...args)=>{count++;return fn(...args)});if(count!==1)fail(409,'Bố cục trang đã thay đổi; không ghi đè.');return out}
export function updateLists(home,archive,list){
  home=replaceOne(home,/<div id="notices">\s*(?:<article class="notice">[\s\S]*?<\/article>\s*)*<\/div>/g,()=>'<div id="notices">'+list.slice(0,4).map(homeMarkup).join('')+'</div>');
  home=replaceOne(home,/<a href="tin-tuc\/">Tất cả \d+ bài[^<]*<\/a>/g,()=>'<a href="tin-tuc/">Tất cả '+list.length+' bài ↗</a>');
  archive=replaceOne(archive,/<div class="listing">\s*(?:<article class="item" data-category="[^"]*">[\s\S]*?<\/article>\s*)*<\/div>/g,()=>'<div class="listing">'+list.map(archiveMarkup).join('')+'</div>');
  archive=replaceOne(archive,/(<p\b[^>]*id="count"[^>]*>)[^<]*(<\/p>)/g,(_,a,b)=>a+list.length+' thông báo'+b);
  archive=replaceOne(archive,/(<div class="heading">\s*<h1>Thông báo<\/h1>\s*<p class="muted">)[^<]*(<\/p>)/g,(_,a,b)=>a+(list.length?dateText(list.at(-1).date)+' – '+dateText(list[0].date)+' · ':'')+list.length+' bài viết'+b);
  archive=replaceOne(archive,/(<select\b[^>]*id="category"[^>]*>)[\s\S]*?(<\/select>)/g,(_,a,b)=>a+'<option value="">Tất cả chủ đề</option>'+[...new Set(list.map(p=>p.category))].sort().map(c=>'<option>'+esc(c)+'</option>').join('')+b);
  return {home,archive};
}
function validatePosts(v){if(!Array.isArray(v)||v.some(p=>!validPath(p.path)||!validDate(p.date)||typeof p.title!=='string'||typeof p.category!=='string')||new Set(v.map(p=>p.path)).size!==v.length)fail(503,'Danh mục bài không hợp lệ.');return sortPosts(v)}
function validateTrash(t){if(!t||!Array.isArray(t.items)||!Array.isArray(t.purged)||t.items.some(x=>!validPath(x?.post?.path)||!sha(x.blob)||!validDate(x.post.date)||typeof x.post.title!=='string')||t.purged.some(x=>!validPath(x?.path)))fail(503,'Thùng rác không hợp lệ.');return t}
const routeFor=(p,h)=>'/repos/'+REPO+'/contents/'+p.split('/').map(encodeURIComponent).join('/')+'?ref='+h;
async function session(env,access,fetcher=fetch){const token=await installationToken(env,access,fetcher);const api=(p,method='GET',body)=>gh('/repos/'+REPO+'/'+p,token,method,body,fetcher);
  const head=async()=>{const h=(await api('git/ref/heads/main')).object?.sha;if(!sha(h))fail(503,'Không đọc được nhánh main.');return h};
  const file=async(p,h,optional=false)=>{let r;try{r=await gh(routeFor(p,h),token,'GET',undefined,fetcher)}catch(e){if(optional&&e.status===404)return null;throw e}if(r.encoding!=='base64'||typeof r.content!=='string'||!sha(r.sha))fail(503,'Không đọc được tệp.');return {text:decoder.decode(Uint8Array.from(atob(r.content.replace(/\s/g,'')),c=>c.charCodeAt(0))),sha:r.sha}};
  const commit=async(h,entries,message)=>{const base=await api('git/commits/'+h);if(!sha(base.tree?.sha))fail(503,'Không đọc được cây thư mục.');const t=await api('git/trees','POST',{base_tree:base.tree.sha,tree:entries});const c=await api('git/commits','POST',{tree:t.sha,parents:[h],message});if(await head()!==h)fail(409,'Website vừa thay đổi. Tải lại trước khi lưu.');await api('git/refs/heads/main','PATCH',{sha:c.sha,force:false});return c.sha};
  const published=async()=>{const r=await fetcher(ROOT+'data/posts.json?cms='+Date.now(),{headers:{'Cache-Control':'no-cache'}});if(!r.ok)fail(503,'Không đọc được chỉ mục bài viết công khai.');return r.json()};
  return {api,head,file,commit,published,store:a=>storeAttachments(env,a),storage:()=>storageStatus(env)};
}
async function bodyJSON(req){const max=36*1024*1024;if(Number(req.headers.get('Content-Length')||0)>max)fail(413,'Yêu cầu quá lớn.');const reader=req.body?.getReader();if(!reader)fail(400,'Thiếu nội dung.');let size=0;const chunks=[];for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();fail(413,'Yêu cầu quá lớn.')}chunks.push(value)}let b=new Uint8Array(size),i=0;for(const c of chunks){b.set(c,i);i+=c.length}try{return JSON.parse(decoder.decode(b))}catch{fail(400,'Dữ liệu không hợp lệ.')}}

const SECTION_PATH='data/section-content.json', SECTION_SETTINGS='data/section-content-settings.json';
async function sectionRequest(g,h,actor,route,data){
 const groups=JSON.parse((await g.file('data/taxonomy.json',h)).text);
 if(route==='/cms/section-list')return {head:h,groups};
 const key=data.key;
 if(typeof key!=='string'||!/^([a-z-]+)\/([a-z0-9-]+)\/(0|[1-9][0-9]?)$/.test(key))fail(400,'Mã trang không hợp lệ.');
 const [group,topic,tab]=key.split('/'), gr=groups.find(x=>x.key===group),i=gr?.items.find(x=>x[0]===topic),t=Number(tab);
 if(!i||t>=i[3].length)fail(404,'Trang không tồn tại.');
 if(route==='/cms/section-save'&&(i[4]?.deleted||i[4]?.deletedTabs?.[t]))fail(409,'Trang đã bị xóa khỏi cấu trúc. Tải lại sơ đồ.');
 const dynamic=group==='general'&&topic==='doi-ngu'||group==='training'&&['tong-quan','hoc-phan'].includes(topic)||group==='research'&&topic==='huong-nghien-cuu';
 const [bodyFile,settingsFile]=await Promise.all([g.file(SECTION_PATH,h),g.file(SECTION_SETTINGS,h,true)]);
 const content=JSON.parse(bodyFile.text),settings=settingsFile?JSON.parse(settingsFile.text):{};
 const current=settings[key]||{},history=Array.isArray(current.history)?current.history:[];
 if(route==='/cms/section-read'){
   let body=dynamic&&!current.mode?'':content[key]||'',heading=current.heading||'',mode=current.mode|| (dynamic?'combined':body?'content':'combined');
   if(data.revision!==undefined){
     if(!sha(data.revision)||!history.some(v=>v.ref===data.revision))fail(404,'Phiên bản không tồn tại.');
     const [oldBody,oldSettings]=await Promise.all([g.file(SECTION_PATH,data.revision),g.file(SECTION_SETTINGS,data.revision,true)]);
     const prior=oldSettings?JSON.parse(oldSettings.text)[key]||{}:{};
     body=dynamic&&!prior.mode?'':JSON.parse(oldBody.text)[key]||'';heading=prior.heading||'';mode=prior.mode||(dynamic?'combined':body?'content':'combined');
   }
   return {head:h,key,body:rewriteLegacyHTML(body),heading,mode,history,dynamic,publicPath:gr.slug+'/?muc='+topic+'&tab='+t};
 }
 if(route!=='/cms/section-save')fail(404,'Không tìm thấy.');
 const heading=string(data.heading||'',160),mode=data.mode;
 if(!['content','combined'].includes(mode)||dynamic&&mode!=='combined')fail(400,'Chế độ hiển thị không hợp lệ.');
 if(!Array.isArray(data.nodes))fail(400,'Nội dung trang không hợp lệ.');
 let body=data.nodes.length?renderBody(data.nodes,gr.slug+'/index.html',{section:true}):'';
 if(!body&&!heading&&mode==='content')fail(400,'Nội dung trang không được để trống.');
 if(!Array.isArray(data.attachments)||data.attachments.length>12)fail(400,'Danh sách ảnh không hợp lệ.');
 let bytes=0;const seen=new Set(),entries=[];
 for(const a of data.attachments){
   if(!uploadPath(a?.path)||!/\.(jpe?g|png|webp|gif)$/.test(a.path)||seen.has(a.path)||typeof a.content!=='string'||a.content.length>14*1024*1024||!a.content.length||a.content.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.content))fail(400,'Ảnh không hợp lệ.');
   const size=Math.floor(a.content.length*3/4)-(a.content.endsWith('==')?2:a.content.endsWith('=')?1:0);
   bytes+=size;if(size>10*1024*1024||bytes>20*1024*1024)fail(400,'Ảnh vượt giới hạn 10 MB/ảnh hoặc 20 MB tổng.');
   if(!body.includes(esc(a.path))||await g.file(a.path,h,true))fail(400,'Ảnh không được sử dụng hoặc đã tồn tại.');
   seen.add(a.path);if(!g.store){const b=await g.api('git/blobs','POST',{encoding:'base64',content:a.content});if(!sha(b.sha))fail(503,'Không lưu được ảnh.');entries.push(blobRef(a.path,b.sha));}
 }
 if(g.store)body=rewriteAttachmentURLs(body,await g.store(data.attachments));
 // Store the old commit, not a second copy of the publicly visible HTML. Drafts never go to GitHub.
 const now=new Date().toISOString();
 settings[key]={heading,mode,updated:now,history:[{ref:h,date:current.updated||null},...history.filter(v=>v.ref!==h)].slice(0,20)};
 content[key]=body;
 entries.push(blob(SECTION_PATH,json(content)),blob(SECTION_SETTINGS,json(settings)));
 const newHead=await g.commit(h,entries,'HUCE CMS: cập nhật nội dung '+key);
 return {head:newHead,key,body,heading,mode,history:settings[key].history,dynamic,publicPath:gr.slug+'/?muc='+topic+'&tab='+t};
}

/* Mọi thay đổi đều đi qua commit(), nên nhật ký được ghi tại đây cho tất cả chức năng. */
function withAudit(repo,env,actor,route,data){
  const seen=new Map();
  const file=async(p,h,optional)=>{const r=await repo.file(p,h,optional);seen.set(h+':'+p,r);return r};
  const commit=(h,entries,message)=>audited(env,actor,()=>describeCMS(route,data,entries,p=>seen.has(h+':'+p)?seen.get(h+':'+p):repo.file(p,h,true)),
    start=>repo.commit(h,entries,message+(start?'\n\nNhật ký quản trị: #'+start.seq+' '+start.hash:'')));
  return {...repo,file,commit};
}

export const CMS_ROUTES=['/cms/head','/cms/storage-status','/cms/read','/cms/publish','/cms/trash','/cms/restore','/cms/purge','/cms/sync','/cms/banner-read','/cms/banner-save','/cms/faculty-read','/cms/faculty-save','/cms/structure-read','/cms/structure-usage','/cms/structure-save','/cms/section-list','/cms/section-read','/cms/section-save'];
export async function cms(req,env,actor,route,connect=session){
  if(!['admin','editor'].includes(actor.role))fail(403,'Không có quyền.');
  const write=!['/cms/head','/cms/storage-status','/cms/read','/cms/banner-read','/cms/faculty-read','/cms/structure-read','/cms/structure-usage','/cms/section-list','/cms/section-read'].includes(route);
  if(['/cms/purge','/cms/sync','/cms/banner-read','/cms/banner-save','/cms/structure-read','/cms/structure-usage','/cms/structure-save'].includes(route)&&actor.role!=='admin')fail(403,'Chỉ quản trị viên có quyền này.');
  const data=await bodyJSON(req);if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'Yêu cầu không hợp lệ.');
  const repo=await connect(env,write?'write':'read'),g=write?withAudit(repo,env,actor,route,data):repo,h=await g.head();
  if(route==='/cms/head')return {head:h};
  if(route==='/cms/storage-status')return g.storage();
  if(data.expectedHead!==h)fail(409,'Website vừa thay đổi. Tải lại trước khi tiếp tục.');
  if(route.startsWith('/cms/section-'))return sectionRequest(g,h,actor,route,data);
  if(route.startsWith('/cms/structure-'))return structureRequest(g,h,actor,route,data);
  if(route==='/cms/faculty-read'||route==='/cms/faculty-save')return facultyRequest(g,h,actor,route,data);
  if(route==='/cms/banner-read'||route==='/cms/banner-save')return bannerRequest(g,h,actor,route,data);
  if(route==='/cms/read'){
    const p=data.path;if(!['data/posts.json','data/trash.json','data/wp-sync-config.json','data/wp-sync-state.json','data/fb-sync-config.json','data/fb-sync-state.json','data/fb-publish-state.json'].includes(p)&&!validPath(p))fail(403,'Không được đọc tệp này.');
    if(validPath(p)){const posts=validatePosts(JSON.parse((await g.file('data/posts.json',h)).text));if(!posts.some(x=>x.path===p))fail(404,'Bài viết không tồn tại.');}
    const r=await g.file(p,h,p==='data/trash.json');return {text:r&&validPath(p)?rewriteLegacyHTML(r.text):r?.text||json({items:[],purged:[]})};
  }
  if(route==='/cms/sync'){if(typeof data.enabled!=='boolean'||(data.source!==undefined&&!['wordpress','facebook'].includes(data.source)))fail(400,'Cấu hình không hợp lệ.');const path=data.source==='facebook'?'data/fb-sync-config.json':'data/wp-sync-config.json';const cfg=JSON.parse((await g.file(path,h)).text);cfg.enabled=data.enabled;return {head:await g.commit(h,[blob(path,json(cfg))],'HUCE CMS: cấu hình đồng bộ'),config:cfg};}
  const [ps,ts,home,archive]=await Promise.all([g.file('data/posts.json',h),g.file('data/trash.json',h,true),g.file('index.html',h),g.file('tin-tuc/index.html',h)]);
  let posts=validatePosts(JSON.parse(ps.text)),trash=validateTrash(ts?JSON.parse(ts.text):{items:[],purged:[]}),entries=[],post=null,attachmentURLs={};
  const reserved=new Set([...posts.map(p=>p.path),...trash.items.map(x=>x.post.path),...trash.purged.map(x=>x.path)]);
  if(route==='/cms/publish'){
    const d=data.post;if(!d||typeof d!=='object')fail(400,'Thiếu bài viết.');
    const title=string(d.title,300,true),date=d.date,category=string(d.category,100,true),shortTitle=string(d.shortTitle||'',130),summary=string(d.summary||'',180);
    if(!validDate(date))fail(400,'Ngày đăng không hợp lệ.');
    let old=null,path=data.path;
    if(path!=null){if(!validPath(path))fail(400,'Đường dẫn không hợp lệ.');old=posts.find(p=>p.path===path);if(!old)fail(404,'Bài không tồn tại.');}
    if(!CATS.includes(category)&&category!==old?.category)fail(400,'Chuyên mục không hợp lệ.');
    if(!old){const base=date.replace(/-/g,'/')+'/'+slug(title);path=base+'/index.html';for(let i=2;reserved.has(path)||await g.file(path,h,true);i++){if(i>100)fail(409,'Không tạo được đường dẫn.');path=base+'-'+i+'/index.html'}}
    post={...(old||{}),title,date,category,shortTitle,summary,path,updated:new Date().toISOString(),...(old?.wpId?{syncLocked:actor.role==='admin'?d.syncLocked!==false:true}:{source:old?.source||'github'})};
    if(d.facebookPublish===true){if(old)fail(400,'Chỉ yêu cầu đăng Facebook khi tạo bài viết mới.');post.facebookPublishRequested=true;}
    let body=renderBody(data.nodes,path);
    if(!Array.isArray(data.attachments)||data.attachments.length>25)fail(400,'Danh sách tệp không hợp lệ.');
    let bytes=0;const seen=new Set();
    for(const a of data.attachments){if(!uploadPath(a?.path)||seen.has(a.path)||typeof a.content!=='string'||a.content.length>14*1024*1024||!a.content.length||(a.content.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.content)))fail(400,'Tệp đính kèm không hợp lệ.');const size=Math.floor(a.content.length*3/4)-(a.content.endsWith("==")?2:a.content.endsWith("=")?1:0);if(size>10*1024*1024)fail(400,"Tệp vượt 10 MB.");bytes+=size;if(bytes>25*1024*1024)fail(400,'Vượt giới hạn 25 MB.');if(await g.file(a.path,h,true))fail(409,'Tệp đã tồn tại.');if(!body.includes(esc(a.path)))fail(400,'Tệp không được sử dụng trong bài.');seen.add(a.path);if(!g.store){const b=await g.api('git/blobs','POST',{content:a.content,encoding:'base64'});entries.push(blobRef(a.path,b.sha));}}
    if(g.store){attachmentURLs=await g.store(data.attachments);body=rewriteAttachmentURLs(body,attachmentURLs)}
    const page=pageTemplate(post,body);
    entries.push(blob(path,page));posts=sortPosts([...posts.filter(p=>p.path!==path),post]);
    if(post.wpId&&!post.syncLocked){const state=JSON.parse((await g.file('data/wp-sync-state.json',h)).text);if(!state.posts[String(post.wpId)])fail(409,'Thiếu trạng thái đồng bộ. Hãy khóa bài.');const raw=enc.encode(page),prefix=enc.encode('blob '+raw.length+'\0'),joined=new Uint8Array(prefix.length+raw.length);joined.set(prefix);joined.set(raw,prefix.length);state.posts[String(post.wpId)].localBlob=[...new Uint8Array(await crypto.subtle.digest('SHA-1',joined))].map(x=>x.toString(16).padStart(2,'0')).join('');entries.push(blob('data/wp-sync-state.json',json(state)));}
  } else {
    const path=data.path;if(!validPath(path))fail(400,'Đường dẫn không hợp lệ.');
    if(route==='/cms/trash'){post=posts.find(p=>p.path===path);if(!post)fail(404,'Bài không tồn tại.');const source=await g.file(path,h);trash.items.push({post,blob:source.sha,deletedAt:new Date().toISOString()});posts=posts.filter(p=>p.path!==path);entries.push(blobRef(path,null));}
    else {const x=trash.items.find(x=>x.post.path===path);if(!x)fail(404,'Bài không có trong thùng rác.');trash.items=trash.items.filter(i=>i!==x);
      if(route==='/cms/restore'){if(posts.some(p=>p.path===path)||await g.file(path,h,true))fail(409,'Đường dẫn đã được sử dụng.');post={...x.post,...(x.post.wpId?{syncLocked:true}:{})};posts=sortPosts([...posts,post]);entries.push(blobRef(path,x.blob));}
      else if(route==='/cms/purge'){trash.purged.push({path,...(x.post.wpId?{wpId:x.post.wpId}:{})});}
      else fail(404,'Không tìm thấy.');
    }
    entries.push(blob('data/trash.json',json(trash)));
  }
  if(route!=='/cms/purge'){const lists=updateLists(home.text,archive.text,posts);entries.push(blob('data/posts.json',json(posts)),blob('index.html',lists.home),blob('tin-tuc/index.html',lists.archive));}
  const newHead=await g.commit(h,entries,'HUCE CMS: '+({'/cms/publish':'lưu bài','/cms/trash':'chuyển vào thùng rác','/cms/restore':'khôi phục bài','/cms/purge':'bỏ khỏi thùng rác'}[route]||'cập nhật'));
  return {head:newHead,posts,trash,post,attachmentURLs};
}



