// Nhật ký sửa đổi chỉ ghi thêm. Lưu riêng trong Durable Object (không đưa email lên GitHub).
// Không có thao tác sửa/xóa ở bất kỳ vai trò nào; mỗi bản ghi chứa mã băm của bản ghi trước.
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const enc=new TextEncoder();
const keyOf=n=>'e:'+String(n).padStart(12,'0');
const GENESIS='0'.repeat(64);
async function digest(s){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
const seal=e=>{const {hash,...rest}=e;return digest(JSON.stringify(rest))};

export class AuditLog{
  constructor(ctx){this.ctx=ctx;this.queue=Promise.resolve()}
  async append(record){
    const run=this.queue.then(async()=>{
      const tip=await this.ctx.storage.get('tip')||{seq:0,hash:GENESIS},seq=tip.seq+1;
      if(await this.ctx.storage.get(keyOf(seq)))fail(503,'Nhật ký không nhất quán; không ghi đè.');
      const entry={...record,seq,at:new Date().toISOString(),prev:tip.hash};entry.hash=await seal(entry);
      await this.ctx.storage.put({[keyOf(seq)]:entry,tip:{seq,hash:entry.hash}});
      return {seq,hash:entry.hash};
    });
    this.queue=run.catch(()=>{});return run;
  }
  async list({before,limit}){
    const n=Math.min(Math.max(Number.isInteger(limit)?limit:50,1),200),tip=await this.ctx.storage.get('tip')||{seq:0,hash:GENESIS};
    const end=Number.isInteger(before)&&before>0?Math.min(before,tip.seq+1):tip.seq+1,start=Math.max(1,end-n);
    const rows=[...(await this.ctx.storage.list({start:keyOf(start),end:keyOf(end)})).values()].reverse();
    return {entries:rows,next:start>1?start:null,total:tip.seq,tip:tip.hash};
  }
  async verify({from}){
    const tip=await this.ctx.storage.get('tip')||{seq:0,hash:GENESIS},start=Number.isInteger(from)&&from>0?from:1,end=Math.min(start+500,tip.seq+1);
    let prev=start===1?GENESIS:(await this.ctx.storage.get(keyOf(start-1)))?.hash;
    for(let n=start;n<end;n++){const e=await this.ctx.storage.get(keyOf(n));if(!e||e.seq!==n||e.prev!==prev||await seal(e)!==e.hash)return {ok:false,at:n,total:tip.seq};prev=e.hash}
    const done=end>tip.seq;if(done&&prev!==tip.hash)return {ok:false,at:tip.seq,total:tip.seq};
    return {ok:true,next:done?null:end,total:tip.seq,tip:tip.hash};
  }
  async fetch(request){
    try{
      if(request.method!=='POST')fail(405,'Phương thức không hợp lệ.');
      const {op,data={}}=await request.json();
      // Cố ý chỉ có bốn thao tác này.
      const ops={health:async()=>({ready:true}),append:()=>this.append(data),list:()=>this.list(data),verify:()=>this.verify(data)};
      if(!Object.hasOwn(ops,op))fail(404,'Thao tác không được hỗ trợ.');
      return Response.json({result:await ops[op]()});
    }catch(e){return Response.json({error:e.status?e.message:'Không truy cập được nhật ký.'},{status:e.status||503})}
  }
}
export async function auditCall(env,op,data){
  if(!env.AUDIT)fail(503,'Nhật ký sửa đổi chưa sẵn sàng.');
  const r=await env.AUDIT.get(env.AUDIT.idFromName('ltlskt-audit-v1')).fetch('https://audit.internal/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,data})});
  const j=await r.json();if(!r.ok)fail(r.status,j.error||'Lỗi nhật ký.');return j.result;
}
export const AUDIT_ROUTES={'/audit/list':'list','/audit/verify':'verify'};

/* Ghi ý định trước, kết quả sau. Không ghi được ý định thì không thực hiện thay đổi. */
export async function audited(env,actor,describe,run){
  if(!env.AUDIT&&env.AUDIT_REQUIRED!=='1')return run(null);
  let start;
  try{start=await auditCall(env,'append',{phase:'start',actor:{email:actor.email,role:actor.role},...await describe()})}
  catch(e){console.error('audit',e?.message);fail(503,'Không ghi được nhật ký sửa đổi nên thay đổi chưa được thực hiện. Vui lòng thử lại.')}
  const end=async x=>{try{await auditCall(env,'append',{phase:'end',ref:start.seq,...x})}catch(e){console.error('audit result',e?.message)}};
  let out;try{out=await run(start)}catch(e){await end({ok:false,error:clip(e.status?e.message:'Lỗi nội bộ',200)});throw e}
  await end({ok:true,...(typeof out==='string'?{commit:out}:{})});return out;
}

/* ---------- Mô tả thay đổi ---------- */
const clip=(v,n=300)=>{const s=typeof v==='string'?v:v==null?'':typeof v==='boolean'?(v?'Có':'Không'):typeof v==='object'?JSON.stringify(v):String(v);return s.length>n?s.slice(0,n)+'…':s};
const same=(a,b)=>JSON.stringify(a??'')===JSON.stringify(b??'');
const parse=s=>{try{return JSON.parse(s)}catch{return null}};
const fieldChanges=(a,b,labels)=>Object.entries(labels).filter(([k])=>!same(a?.[k],b?.[k])).map(([k,label])=>({field:label,before:clip(a?.[k]),after:clip(b?.[k])}));
const entities={amp:'&',lt:'<',gt:'>',quot:'"','#39':"'",nbsp:' '};
const plain=html=>String(html||'').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,'').replace(/<[^>]+>/g,' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g,(_,x)=>entities[x]).replace(/\s+/g,' ').trim();
/* Chỉ giữ đoạn khác nhau, bỏ phần đầu và cuối giống nhau. */
export function textChange(a,b,field='Nội dung'){
  if(a===b)return [];const x=plain(a),y=plain(b);
  if(x===y)return [{field,before:'',after:'Thay đổi định dạng, ảnh, liên kết hoặc tệp (chữ không đổi)'}];
  let i=0;while(i<x.length&&i<y.length&&x[i]===y[i])i++;let j=0;while(j<x.length-i&&j<y.length-i&&x.at(-1-j)===y.at(-1-j))j++;
  const from=Math.max(0,x.lastIndexOf(' ',Math.max(0,i-1))+1),lead=from>0?'…':'';
  return [{field,before:clip(lead+x.slice(from,x.length-j)),after:clip(lead+y.slice(from,y.length-j)),size:(y.length-x.length>=0?'+':'')+(y.length-x.length)+' ký tự'}];
}
function article(html){
  const body=/<article class="body">([\s\S]*?)<\/article>/.exec(html||'')?.[1]??'';const routes=[],schedule=[];
  const text=body.replace(/<a\b[^>]*href="([^"]*)#ltlskt-(routing|schedule)"[^>]*>([\s\S]*?)<\/a>/g,(_,href,kind,label)=>{kind==='routing'?routes.push(plain(label).replace(/^Chuyên mục:\s*/,'')):schedule.push(href);return ''});
  return {text,routes:routes.join('; '),schedule:schedule.join()};
}
const PAGE={home:'Trang chủ',gioithieu:'Giới thiệu','thong-tin-chung':'Thông tin chung','dao-tao':'Đào tạo','nghien-cuu':'Nghiên cứu khoa học','giao-trinh':'Thông tin chung','doi-ngu':'Đội ngũ','tin-tuc':'Kho bài viết'};
function partOf(path){
  if(path==='index.html')return 'Trang chủ (danh sách mới nhất)';if(path==='tin-tuc/index.html')return 'Kho lưu trữ bài viết';
  if(/^\d{4}\//.test(path))return 'Trang bài viết';if(path.startsWith('assets/'))return path==='assets/taxonomy.js'?'Menu và phân loại bài viết':'Ảnh, tệp đính kèm';
  return {'data/posts.json':'Danh mục bài viết','data/trash.json':'Thùng rác','data/taxonomy.json':'Cấu trúc website','data/section-content.json':'Nội dung trang chuyên mục','data/section-content-settings.json':'Thiết lập trang chuyên mục','data/banners.json':'Banner','data/faculty.json':'Hồ sơ giảng viên','data/wp-sync-config.json':'Đồng bộ WordPress','data/fb-sync-config.json':'Đồng bộ Facebook','data/wp-sync-state.json':'Trạng thái đồng bộ WordPress'}[path]||path;
}
const label=(groups,section,topic,tab)=>{const g=groups?.find(g=>g.key===section),i=g?.items.find(i=>i[0]===topic);return g?[g.title,i?.[1]??topic,...(tab!=null&&i?.[3].length>1?[i[3][tab]??tab]:[])].filter(Boolean).join(' / '):[section,topic,tab].filter(x=>x!=null).join(' / ')};
function structureNotes(ops,before,after){
  const look=op=>label(after||before,op.group,op.topic,op.tab),to=op=>op.to?' → '+label(after,op.to.section,op.to.topic,op.to.subtopic):'';
  const verb={'add-topic':'Thêm nhóm nội dung','add-direction':'Thêm hướng nghiên cứu','add-tab':'Thêm chủ đề','rename-topic':'Đổi tên nhóm','rename-tab':'Đổi tên chủ đề','toggle-topic':'Ẩn/hiện nhóm','toggle-tab':'Ẩn/hiện chủ đề','move-topic':'Đổi thứ tự nhóm','move-tab':'Đổi thứ tự chủ đề','place-group':'Đổi thứ tự chuyên mục','place-topic':'Đổi thứ tự nhóm','place-tab':'Đổi thứ tự chủ đề','delete-topic':'Xóa nhóm','delete-tab':'Xóa chủ đề','archive-topic':'Lưu trữ nhóm','archive-tab':'Lưu trữ chủ đề','restore-topic':'Khôi phục nhóm','restore-tab':'Khôi phục chủ đề'};
  return ops.slice(0,200).map(op=>({field:verb[op.type]||op.type,before:op.type.startsWith('rename')?clip(label(before,op.group,op.topic,op.tab)):'',after:clip(op.type.startsWith('add')?label(before,op.group,op.topic)+' / '+op.name:(op.type==='place-group'?label(after,op.group):look(op))+to(op))}));
}
/* before(path): nội dung cũ tại phiên bản đang sửa; entries: các tệp sắp ghi. */
export async function describeCMS(route,data,entries,before){
  const next=p=>entries.find(e=>e.path===p)?.content,old=async p=>(await before(p))?.text,files=entries.map(e=>e.path);
  const parts=[...new Set(files.map(partOf))],out={action:route.replace('/cms/',''),title:'Cập nhật website',object:'',changes:[],parts,files:files.slice(0,60)};
  const posts=async()=>[parse(await old('data/posts.json'))||[],parse(next('data/posts.json')||'[]')];
  if(route==='/cms/publish'){
    const [a,b]=await posts(),known=new Map(a.map(p=>[p.path,p])),path=data.path||files.find(f=>/^\d{4}\//.test(f)),was=known.get(path),now=b.find(p=>p.path===path);
    const x=article(was?await old(path):''),y=article(next(path));
    Object.assign(out,{title:was?'Sửa bài viết':'Đăng bài viết mới',object:clip(now?.title),path});
    out.changes=[...fieldChanges(was,now,{title:'Tiêu đề',date:'Ngày đăng',category:'Loại bài',shortTitle:'Tiêu đề ngắn',summary:'Tóm tắt',syncLocked:'Khóa đồng bộ WordPress',facebookPublishRequested:'Yêu cầu đăng Facebook'}),...fieldChanges(x,y,{routes:'Chuyên mục'}),...(x.schedule!==y.schedule?[{field:'Mốc thời gian, ghim',before:x.schedule?'Có dữ liệu':'',after:y.schedule?'Đã cập nhật':'Đã bỏ'}]:[]),...textChange(x.text,y.text,'Nội dung bài')];
    if(data.attachments?.length)out.changes.push({field:'Tệp tải lên',before:'',after:data.attachments.length+' tệp'});
    if(y.routes)parts.push(...y.routes.split('; '));
  }else if(['/cms/trash','/cms/restore','/cms/purge'].includes(route)){
    const list=parse(await old('data/trash.json'))?.items||[],[a]=route==='/cms/trash'?await posts():[[]],p=route==='/cms/trash'?a.find(p=>p.path===data.path):list.find(x=>x.post.path===data.path)?.post;
    Object.assign(out,{title:{'/cms/trash':'Chuyển bài vào thùng rác','/cms/restore':'Khôi phục bài từ thùng rác','/cms/purge':'Bỏ bài khỏi thùng rác'}[route],object:clip(p?.title||data.path),path:data.path});
  }else if(route==='/cms/sync'){
    const p=files[0],a=parse(await old(p)),b=parse(next(p));Object.assign(out,{title:'Thay đổi cấu hình đồng bộ',object:partOf(p),changes:fieldChanges(a,b,{enabled:'Bật đồng bộ'})});
  }else if(route==='/cms/banner-save'){
    const a=parse(await old('data/banners.json'))?.pages?.[data.page],b=parse(next('data/banners.json'))?.pages?.[data.page];
    Object.assign(out,{title:{save:'Sửa banner',restore:'Khôi phục banner trước',reset:'Đưa banner về mặc định'}[data.action]||'Sửa banner',object:'Banner '+(PAGE[data.page]||data.page),changes:fieldChanges({...a,images:a?.images?.length||0},{...b,images:b?.images?.length||0},{mode:'Kiểu',height:'Chiều cao',opacity:'Độ mờ',interval:'Thời gian chuyển',position:'Vị trí ảnh',transition:'Hiệu ứng',autoplay:'Tự chạy',start:'Bắt đầu',end:'Kết thúc',images:'Số ảnh'})});
    if(a&&b&&!same(a.images,b.images))out.changes.push({field:'Ảnh banner',before:clip((a.images||[]).map(x=>x.title||x.alt||x.path).join(', ')),after:clip((b.images||[]).map(x=>x.title||x.alt||x.path).join(', '))});
  }else if(route==='/cms/faculty-save'){
    const a=parse(await old('data/faculty.json')),b=parse(next('data/faculty.json')),was=new Map((a?.profiles||[]).map(p=>[p.id,p])),now=new Map((b?.profiles||[]).map(p=>[p.id,p])),names=[];
    for(const [id,p] of now){const q=was.get(id);if(!q){names.push(p.name);out.changes.push({field:'Thêm hồ sơ',before:'',after:clip(p.name)});continue}const d=fieldChanges(q,p,{name:'Họ tên',kind:'Nhóm',title:'Học hàm, học vị',position:'Chức vụ',email:'Email',bio:'Giới thiệu',photo:'Ảnh',cv:'CV',googleScholar:'Google Scholar',orcid:'ORCID',education:'Đào tạo',teaching:'Giảng dạy',researchInterests:'Hướng nghiên cứu',professional:'Hoạt động chuyên môn'});if(d.length){names.push(p.name);out.changes.push(...d.map(x=>({...x,field:p.name+' – '+x.field})))}}
    for(const [id,p] of was)if(!now.has(id)){names.push(p.name);out.changes.push({field:'Xóa hồ sơ',before:clip(p.name),after:''})}
    if(!same(a?.relations,b?.relations))out.changes.push({field:'Liên kết bài viết',before:(a?.relations?.length||0)+' liên kết',after:(b?.relations?.length||0)+' liên kết'});
    Object.assign(out,{title:'Sửa hồ sơ giảng viên',object:clip(names.join(', ')||'Danh mục giảng viên')});
  }else if(route==='/cms/structure-save'){
    const a=parse(await old('data/taxonomy.json')),b=parse(next('data/taxonomy.json'));
    Object.assign(out,{title:'Thay đổi cấu trúc website',object:[...new Set(data.ops.map(op=>a?.find(g=>g.key===op.group)?.title).filter(Boolean))].join(', '),changes:structureNotes(data.ops,a,b)});
  }else if(route==='/cms/section-save'){
    const [a,b,s,t]=[parse(await old('data/section-content.json')),parse(next('data/section-content.json')),parse(await old('data/section-content-settings.json')||'{}'),parse(next('data/section-content-settings.json'))],groups=parse(await old('data/taxonomy.json')),[section,topic,tab]=data.key.split('/');
    Object.assign(out,{title:'Sửa nội dung trang',object:clip(label(groups,section,topic,Number(tab))),changes:[...fieldChanges(s?.[data.key],t?.[data.key],{heading:'Tiêu đề trang',mode:'Chế độ hiển thị'}),...textChange(a?.[data.key]||'',b?.[data.key]||'','Nội dung trang')]});
  }
  out.changeCount=out.changes.length;out.changes=out.changes.slice(0,60);out.parts=[...new Set(out.parts)].slice(0,40);return out;
}
const ROLE={admin:'Admin',editor:'Editor'};
export function describeMember(op,data,current){
  const email=clip(typeof data.email==='string'?data.email.trim().toLowerCase():'',254),was=current?ROLE[current.role]+(current.sub?'':' (chưa kích hoạt)'):'';
  return {action:'member-'+op,title:{invite:'Thêm thành viên',approve:'Kích hoạt thành viên',role:'Đổi vai trò thành viên',remove:'Thu hồi quyền thành viên'}[op]||op,object:email,changes:[{field:'Quyền',before:was,after:op==='remove'?'Đã thu hồi':ROLE[data.role]||clip(data.role,40)}],changeCount:1,parts:['Phân quyền quản trị'],files:[]};
}
