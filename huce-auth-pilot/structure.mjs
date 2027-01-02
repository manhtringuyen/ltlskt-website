import '../assets/structure-model.js';
const {change,courseList,follow,linkedPosts,ownTopic,ownTab,tabDeleted,defaultTarget,orderedTabs}=globalThis.LTLSKTStructure;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const path='data/taxonomy.json',jsPath='assets/taxonomy.js',contentPath='data/section-content.json',settingsPath='data/section-content-settings.json';
const json=v=>JSON.stringify(v,null,2)+'\n';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ROOT='https://manhtringuyen.github.io/ltlskt-website/';
const MAX_READS=30;
// Same aliases as canonical() in assets/taxonomy.js.
const aliases={'sinh-vien':[0,1,2,3,7],'hoat-dong':[0,4,5,6]};
function legacy(r){const subtopic=Number(r.subtopic??0);if(r.section==='research'&&r.topic==='huong-nghien-cuu')return {section:r.section,topic:r.topic,subtopic:0};if(r.section==='training'&&aliases[r.topic])return {section:r.section,topic:'thong-tin-hoc-tap',subtopic:aliases[r.topic][subtopic]??0};return {section:r.section,topic:r.topic,subtopic}}
const explicit=p=>(Array.isArray(p.routes)&&p.routes.length?p.routes:p.section&&p.topic?[p]:[]).map(legacy);
function markers(html,groups){
 const out=[];for(const m of html.matchAll(/href="([^"]+#ltlskt-routing)"/g)){let u;try{u=new URL(m[1].replaceAll('&amp;','&').replace(/^(\.\.\/)+/,''),ROOT)}catch{continue}
  const g=groups.find(g=>u.href.startsWith(ROOT+g.slug+'/'));if(g)out.push(legacy({section:g.key,topic:u.searchParams.get('muc'),subtopic:Number(u.searchParams.get('tab')||0)}))}
 return out;
}
/* Phân loại của một bài có thể nằm trong posts.json hoặc trong liên kết ẩn của trang bài. Chỉ mục công khai đã
   tổng hợp cả hai; bài mới hơn bản công khai được đọc trực tiếp. Không đếm chắc chắn được thì từ chối xóa. */
async function postEntries(g,h,groups){
 const posts=JSON.parse((await g.file('data/posts.json',h)).text);
 let live;try{live=await g.published()}catch{live=null}
 if(!Array.isArray(live))fail(503,'Chưa kiểm tra được bài viết liên kết. Vui lòng thử lại sau.');
 const byPath=new Map(live.map(p=>[p.path,p])),changed=[],entries=[];
 for(const p of posts){const q=byPath.get(p.path);
  if(q&&(q.updated||'')===(p.updated||'')&&q.title===p.title)entries.push({path:p.path,title:p.shortTitle||p.title,routes:explicit(q)});
  else changed.push(p);
 }
 if(changed.length>MAX_READS)fail(503,'Website đang cập nhật '+changed.length+' bài viết. Chờ triển khai xong rồi thử lại.');
 entries.push(...await Promise.all(changed.map(async p=>{const found=markers((await g.file(p.path,h)).text,groups);return {path:p.path,title:p.shortTitle||p.title,routes:found.length?found:explicit(p)}})));
 return entries;
}
const keysOf=(content,settings)=>Object.keys(content).filter(k=>content[k]||settings[k]?.heading);
async function pageContent(g,h){const [a,b]=await Promise.all([g.file(contentPath,h,true),g.file(settingsPath,h,true)]);return {content:a?JSON.parse(a.text):{},settings:b?JSON.parse(b.text):{}}}
function custom(groups,r){const g=groups.find(x=>x.key===r.section),i=g?.items.find(x=>x[0]===r.topic);return !!i&&(ownTopic(g,i)||ownTab(g,i,Number(r.subtopic??0)))}

/* Sao chép nội dung trang của mục bị xóa vào cuối trang nhận. Bản gốc giữ nguyên trong dữ liệu để khôi phục. */
function moveContent(groups,op,to,page,h,now){
 const g=groups.find(x=>x.key===op.group),i=g.items.find(x=>x[0]===op.topic);
 const tabs=op.type==='delete-tab'?[op.tab]:orderedTabs(i).filter(j=>!tabDeleted(i,j));
 const target=[to.section,to.topic,to.subtopic].join('/');let moved=false;
 for(const j of tabs){const key=[g.key,i[0],j].join('/'),body=page.content[key]||'',heading=page.settings[key]?.heading||'';if(!body&&!heading)continue;
  const name=op.type==='delete-tab'?i[3][j]:i[1]+(i[3].length>1&&j>0?' – '+i[3][j]:'');
  const before=page.content[target]||'',current=page.settings[target]||{};
  page.content[target]=before+'<h3>'+esc(heading||name)+'</h3>'+body;
  if(page.content[target].length>500000)fail(400,'Trang nhận quá dài sau khi chuyển nội dung. Hãy chọn nơi khác hoặc lưu trữ.');
  const history=Array.isArray(current.history)?current.history:[];
  page.settings[target]={...current,heading:current.heading||'',mode:current.mode||(before?undefined:'combined'),updated:now,history:[{ref:h,date:current.updated||null},...history.filter(v=>v.ref!==h)].slice(0,20)};
  moved=true;
 }
 return moved;
}
export async function structureRequest(g,h,actor,route,data){
 if(actor.role!=='admin')fail(403,'Chỉ quản trị viên được chỉnh cấu trúc.');
 const source=await g.file(path,h);let groups=JSON.parse(source.text);
 if(route==='/cms/structure-read')return {head:h,groups};
 if(route==='/cms/structure-usage'){
  const [entries,page]=await Promise.all([postEntries(g,h,groups),pageContent(g,h)]);
  return {head:h,posts:entries.filter(p=>p.routes.some(r=>custom(groups,r)||custom(groups,follow(groups,r)))),content:keysOf(page.content,page.settings),contentOnly:Object.keys(page.settings).filter(k=>page.settings[k].mode==='content')};
 }
 if(route!=='/cms/structure-save')fail(404,'Không tìm thấy.');
 if(!Array.isArray(data.ops)||!data.ops.length||data.ops.length>200)fail(400,'Không có thay đổi hợp lệ.');
 const removing=data.ops.some(op=>['delete-topic','delete-tab'].includes(op?.type));
 const [entries,page]=removing?await Promise.all([postEntries(g,h,groups),pageContent(g,h)]):[[],null];
 const now=new Date().toISOString();let contentChanged=false;
 try{for(const op of data.ops){
  const next=change(groups,op);
  if(['delete-topic','delete-tab'].includes(op.type)){
   const gr=groups.find(x=>x.key===op.group),i=gr.items.find(x=>x[0]===op.topic),tab=op.type==='delete-tab'?op.tab:undefined;
   const posts=linkedPosts(groups,entries,{section:gr.key,topic:i[0],...(tab===undefined?{}:{subtopic:tab})}).length;
   const prefix=gr.key+'/'+i[0]+'/',pages=keysOf(page.content,page.settings).filter(k=>tab===undefined?k.startsWith(prefix):k===prefix+tab).length;
   if((posts||pages)&&!op.to)fail(409,'“'+(tab===undefined?i[1]:i[3][tab])+'” còn '+posts+' bài viết và '+pages+' trang nội dung. Hãy chọn nơi nhận hoặc lưu trữ.');
   const to=op.to||defaultTarget(groups,gr,i,tab);
   if(posts&&page.settings[[to.section,to.topic,to.subtopic].join('/')]?.mode==='content')fail(400,'Trang nhận chỉ hiển thị nội dung soạn riêng, không hiển thị danh sách bài. Hãy chọn trang khác.');
   if(pages)contentChanged=moveContent(groups,op,to,page,h,now)||contentChanged;
  }
  groups=next;
 }}catch(e){fail(e.status||400,e.message)}
 const template=(await g.file(jsPath,h)).text;
 const marker=/const groups=\[.*?\], courses=\[.*?\], works=new Map\(/;
 if(!marker.test(template))fail(503,'Không nhận diện được tệp cấu trúc.');
 const javascript=template.replace(marker,()=> 'const groups='+JSON.stringify(groups)+', courses='+JSON.stringify(courseList(groups))+', works=new Map(');
 const entry=(path,content)=>({path,mode:'100644',type:'blob',content});
 const files=[entry(path,json(groups)),entry(jsPath,javascript)];
 if(contentChanged)files.push(entry(contentPath,json(page.content)),entry(settingsPath,json(page.settings)));
 const head=await g.commit(h,files,'HUCE CMS: cập nhật cấu trúc website');
 return {head,groups};
}
