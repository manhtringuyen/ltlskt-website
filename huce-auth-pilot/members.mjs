// Private registry, reachable only via a Worker binding. No account data in GitHub.
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const roles=['admin','editor'];
const emailOK=e=>typeof e==='string'&&e.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@huce\.edu\.vn$/.test(e);
function seed(json){
  let raw;try{raw=JSON.parse(json)}catch{fail(503,'Danh sách quyền khởi tạo không hợp lệ.')}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail(503,'Danh sách quyền khởi tạo không hợp lệ.');
  const members=Object.create(null);
  for(const [email,x] of Object.entries(raw)){
    if(!emailOK(email)||!roles.includes(x?.role)||!(x.sub===null||typeof x.sub==='string'&&x.sub.length>0))fail(503,'Dữ liệu quyền khởi tạo không hợp lệ.');
    members[email]={role:x.role,sub:x.sub,candidate:null,revision:crypto.randomUUID(),protected:x.role==='admin'&&x.sub!==null};
  }
  if(!Object.values(members).some(x=>x.protected))fail(503,'Thiếu tài khoản Admin khởi tạo.');
  return {members,audit:[]};
}
const own=(obj,key)=>Object.hasOwn(obj,key)?obj[key]:null;
const list=(state,actor)=>Object.entries(state.members).sort(([a],[b])=>a.localeCompare(b)).map(([email,x])=>({email,role:x.role,status:x.sub?'active':x.candidate?'verified':'pending',protected:x.protected===true,self:email===actor.email,revision:x.revision}));
function authorise(state,actor){
  const x=own(state.members,actor?.email);
  if(!x||x.role!=='admin'||!x.sub||x.sub!==actor.sub)fail(403,'Chỉ Admin được quản lý thành viên.');
}
export function applyMemberOperation(state,{op,actor,data={}}){
  if(op==='health')return {result:{ready:true},changed:false};
  if(op==='lookup'){
    const x=own(state.members,actor.email);
    return {result:x?{role:x.role,sub:x.sub}:null,changed:false};
  }
  if(op==='enroll'){
    const x=own(state.members,actor.email);
    if(!x||x.sub)fail(403,'Tài khoản không có lời mời đang chờ.');
    if(x.candidate&&x.candidate!==actor.sub)fail(403,'Tài khoản đã thay đổi; liên hệ Admin để cấp lại quyền.');
    const changed=!x.candidate;x.candidate=actor.sub;if(changed)x.revision=crypto.randomUUID();return {result:{role:x.role},changed};
  }
  authorise(state,actor);
  if(op==='list')return {result:{members:list(state,actor)},changed:false};
  const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
  if(!emailOK(email))fail(400,'Chỉ chấp nhận email HUCE hợp lệ.');
  const x=own(state.members,email);
  if(op==='invite'){
    if(x)fail(409,'Thành viên đã tồn tại.');
    if(!roles.includes(data.role))fail(400,'Vai trò không hợp lệ.');
    if(Object.keys(state.members).length>=200)fail(409,'Danh sách đã đạt giới hạn 200 thành viên.');
    state.members[email]={role:data.role,sub:null,candidate:null,revision:crypto.randomUUID(),protected:false};
  }else{
    if(!x)fail(404,'Không tìm thấy thành viên.');
    if(data.revision!==x.revision)fail(409,'Danh sách đã thay đổi, hãy tải lại.');
    if(x.protected||email===actor.email)fail(403,'Không được sửa quyền của chính mình hoặc Admin khởi tạo.');
    if(op==='approve'){
      if(x.sub||!x.candidate)fail(409,'Thành viên chưa xác minh hoặc đã được kích hoạt.');
      if(data.role!==x.role)fail(409,'Vai trò đã thay đổi, hãy tải lại danh sách.');
      x.sub=x.candidate;x.candidate=null;
    }else if(op==='role'){
      if(!roles.includes(data.role))fail(400,'Vai trò không hợp lệ.');
      x.role=data.role;
      // For pending users, require the current role to be explicitly approved.
    }else if(op==='remove')delete state.members[email];
    else fail(404,'Thao tác không hợp lệ.');
    if(op!=='remove')x.revision=crypto.randomUUID();
  }
  state.audit.push({action:op,email,actor:actor.email,role:data.role??null,at:new Date().toISOString()});
  state.audit=state.audit.slice(-200);
  return {result:{members:list(state,actor)},changed:true};
}
export class MemberRegistry{
  constructor(ctx,env){this.ctx=ctx;this.env=env}
  async fetch(request){
    try{
      if(request.method!=='POST')fail(405,'Phương thức không hợp lệ.');
      const input=await request.json();
      const result=await this.ctx.storage.transaction(async txn=>{
        let state=await txn.get('registry');const initial=!state;
        if(initial)state=seed(this.env.AUTHORIZED_USERS_JSON);
        const {result,changed}=applyMemberOperation(state,input);
        if(initial||changed)await txn.put('registry',state);
        return result;
      });
      return Response.json({result});
    }catch(e){return Response.json({error:e.status?e.message:'Không truy cập được kho quyền.'},{status:e.status||503})}
  }
}
export async function memberCall(env,op,actor,data){
  if(!env.MEMBERS)fail(503,'Chưa kích hoạt kho quản lý thành viên.');
  const stub=env.MEMBERS.get(env.MEMBERS.idFromName('ltlskt-members-v1'));
  const r=await stub.fetch('https://registry.internal/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,actor,data})});
  const json=await r.json();if(!r.ok)fail(r.status,json.error||'Lỗi kho quyền.');return json.result;
}
export const MEMBER_ROUTES={'/members/list':'list','/members/invite':'invite','/members/approve':'approve','/members/role':'role','/members/remove':'remove'};
