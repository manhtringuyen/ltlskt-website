import {MemberRegistry,memberCall,MEMBER_ROUTES} from './members.mjs';
import {AuditLog,auditCall,audited,describeMember,AUDIT_ROUTES} from './audit.mjs';
export {MemberRegistry,AuditLog};
import {actionsStorageToken} from './actions-auth.mjs';
import {checkGitHub} from './github.mjs';
import {cms,CMS_ROUTES} from './cms.mjs';
// Pilot only: identity and role verification. No GitHub write endpoint.
const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs';
const DOMAIN = 'huce.edu.vn';
const enc = new TextEncoder();
function fail(status, message, code) { throw Object.assign(new Error(message), {status,code}); }
function decode(s) {
  if (!/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) fail(401, 'Mã đăng nhập không hợp lệ.');
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length/4)*4,'=')), c=>c.charCodeAt(0));
}
function parse(s) { try { return JSON.parse(new TextDecoder().decode(decode(s))); } catch { fail(401,'Mã đăng nhập không hợp lệ.'); } }
let cache = {keys: [], expires: 0};
async function googleKeys(kid) {
  const now = Date.now();
  if (cache.expires <= now) {
    let r,data;
    try {r=await fetch(GOOGLE_KEYS, {redirect:'manual'});} catch {fail(503,'Worker không kết nối được máy chủ khóa công khai Google (JWKS_FETCH).','JWKS_FETCH');}
    // The Worker compatibility date predates redirect:error support. Manual mode never follows redirects.
    if (!r.ok) fail(503,'Máy chủ khóa Google trả lỗi HTTP '+r.status+' (JWKS_HTTP).','JWKS_HTTP');
    try {data=await r.json();} catch {fail(503,'Phản hồi khóa Google không phải JSON hợp lệ (JWKS_JSON).','JWKS_JSON');}
    if (!Array.isArray(data?.keys)) fail(503,'Phản hồi Google không chứa danh sách khóa (JWKS_FORMAT).','JWKS_FORMAT');
    const maxAge=Number(/max-age=(\d+)/i.exec(r.headers.get('cache-control')||'')?.[1]||60);
    cache={keys:data.keys,expires:now+Math.min(maxAge,3600)*1000};
  }
  return cache.keys.find(k=>k.kid===kid && k.kty==='RSA' && (!k.alg||k.alg==='RS256') && (!k.use||k.use==='sig'));
}
export async function verifyGoogle(token, env, getKey=googleKeys, now=Math.floor(Date.now()/1000)) {
  if (!env.GOOGLE_CLIENT_ID) fail(503,'Xác thực chưa được cấu hình.');
  if(typeof token!=='string'||token.length>8000) fail(401,'Mã đăng nhập không hợp lệ.');
  const parts=token.split('.');
  if(parts.length!==3) fail(401,'Mã đăng nhập không hợp lệ.');
  const [header,payload,sig]=parts;
  const h=parse(header), p=parse(payload);
  if(h?.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>256) fail(401,'Chữ ký không hợp lệ.');
  const jwk=await getKey(h.kid);
  if(!jwk) fail(401,'Không tìm thấy khóa xác minh.');
  let key,valid;
  try {key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);} catch {fail(503,'Worker không nhập được khóa xác minh Google (KEY_IMPORT).','KEY_IMPORT');}
  const signature=decode(sig);
  try {valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,signature,enc.encode(header+'.'+payload));} catch {fail(503,'Worker không thực hiện được xác minh chữ ký (SIGNATURE_VERIFY).','SIGNATURE_VERIFY');}
  if(!valid) fail(401,'Chữ ký không hợp lệ.');
  if(!p||!['accounts.google.com','https://accounts.google.com'].includes(p.iss)||
    p.aud!==env.GOOGLE_CLIENT_ID||(p.azp!==undefined&&p.azp!==env.GOOGLE_CLIENT_ID)||
    !Number.isInteger(p.exp)||p.exp<=now||!Number.isInteger(p.iat)||p.iat>now+60||
    p.iat<now-3600||p.exp-p.iat>3700||
    (p.nbf!==undefined&&(!Number.isInteger(p.nbf)||p.nbf>now+60))||
    typeof p.sub!=='string'||!p.sub) fail(401,'Phiên Google không hợp lệ hoặc đã hết hạn.');
  if(p.email_verified!==true||p.hd!==DOMAIN||typeof p.email!=='string'||
    !/^[^@\s]+@huce\.edu\.vn$/i.test(p.email)) fail(403,'Chỉ tài khoản Google Workspace HUCE đã xác minh.');
  return {email:p.email.toLowerCase(),sub:p.sub,expires:p.exp};
}
export async function verifyIdentity(token, env, getKey=googleKeys, now=Math.floor(Date.now()/1000)) {
  if(env.MEMBERS_REQUIRED==='1'&&!env.MEMBERS)fail(503,'Kho quản lý thành viên chưa sẵn sàng.');
  if (!env.AUTHORIZED_USERS_JSON) fail(503,'Xác thực chưa được cấu hình.');
  const identity=await verifyGoogle(token,env,getKey,now);
  let allow;
  try {allow=JSON.parse(env.AUTHORIZED_USERS_JSON);} catch {fail(503,'Danh sách phân quyền chưa hợp lệ.');}
  const {email,sub,expires}=identity;
  if(!allow||typeof allow!=='object'||Array.isArray(allow)) fail(503,'Danh sách phân quyền chưa hợp lệ.');
  const entry=env.MEMBERS?await memberCall(env,'lookup',identity):Object.hasOwn(allow,email)?allow[email]:null;
  // Pin Google's immutable subject as well as the verified email to protect against reassignments.
  if(!entry||!['admin','editor'].includes(entry.role)||entry.sub!==sub) fail(403,'Tài khoản chưa được cấp quyền quản trị.');
  return {email,role:entry.role,sub,expires};
}
// Enrollment does not grant a role or write access. It is disabled once the allowlist exists.
export async function checkSession(token,env,getKey=googleKeys,now=Math.floor(Date.now()/1000)) {
  if(env.MEMBERS_REQUIRED==='1'&&!env.MEMBERS)fail(503,'Kho quản lý thành viên chưa sẵn sàng.');
  if(env.AUTHORIZED_USERS_JSON) {
    const identity=await verifyGoogle(token,env,getKey,now);
    let allow;
    try {allow=JSON.parse(env.AUTHORIZED_USERS_JSON);} catch {fail(503,'Danh sách phân quyền chưa hợp lệ.');}
    if(!allow||typeof allow!=='object'||Array.isArray(allow)) fail(503,'Danh sách phân quyền chưa hợp lệ.');
    const entry=env.MEMBERS?await memberCall(env,'lookup',identity):Object.hasOwn(allow,identity.email)?allow[identity.email]:null;
    // An explicitly pending editor may identify their Google subject, but has no privileges.
    // verifyIdentity continues to reject this record until the administrator pins the subject.
    if(entry&&['admin','editor'].includes(entry.role)&&entry.sub===null&&(env.MEMBERS||entry.role==='editor')){
      if(env.MEMBERS)await memberCall(env,'enroll',identity);
      return {...identity,enrollmentOnly:true,enrollmentRole:entry.role,publishingAvailable:false,awaitingApproval:!!env.MEMBERS};
    }
    if(!entry||!['admin','editor'].includes(entry.role)||entry.sub!==identity.sub)
      fail(403,'Tài khoản chưa được cấp quyền quản trị.');
    return {email:identity.email,role:entry.role,expires:identity.expires,publishingAvailable:true,editorFeatures:['table-album-v1','image-v1','banner-v1','text-format-v1','faculty-v1','faculty-v2','structure-v1','structure-v2','section-v1','storage-v1','facebook-publish-v1',...(env.MEMBERS?['members-v1']:[]),...(env.AUDIT?['audit-v1']:[])]};
  }
  if(!env.PILOT_ENROLL_EMAIL) fail(503,'Cần cấu hình email khởi tạo trong Cloudflare.');
  if(typeof env.PILOT_ENROLL_EMAIL!=='string') fail(503,'Biến PILOT_ENROLL_EMAIL không phải chuỗi văn bản (ENROLL_CONFIG).','ENROLL_CONFIG');
  const {email,sub,expires}=await verifyGoogle(token,env,getKey,now);
  if(email!==env.PILOT_ENROLL_EMAIL.trim().toLowerCase()) fail(403,'Tài khoản không được phép khởi tạo.');
  return {email,sub,expires,enrollmentOnly:true,publishingAvailable:false};
}
export default {
  async fetch(req,env) {
    const origin=req.headers.get('Origin');
    const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Vary':'Origin'};
    const respond=(status,data)=>new Response(JSON.stringify(data),{status,headers});
    if(new URL(req.url).pathname==='/health'&&req.method==='GET'){
      if(env.MEMBERS_REQUIRED==='1'&&!env.MEMBERS)return respond(503,{service:'huce-auth-pilot',version:'22',publishingAvailable:false});
      if(env.MEMBERS){try{await memberCall(env,'health');}catch{return respond(503,{service:'huce-auth-pilot',version:'22',publishingAvailable:false});}}
      if(env.AUDIT_REQUIRED==='1'||env.AUDIT){try{await auditCall(env,'health');}catch{return respond(503,{service:'huce-auth-pilot',version:'22',publishingAvailable:false});}}
      return respond(200,{service:'huce-auth-pilot',version:'22',publishingAvailable:true,...(env.MEMBERS?{memberRegistryReady:true}:{}),...(env.AUDIT?{auditReady:true}:{})});
    }
    if(new URL(req.url).pathname==='/storage/actions-token'){try{return respond(200,await actionsStorageToken(req,env))}catch(e){return respond(e.status||503,{error:e.status?e.message:'Không thể cấp quyền kho.'})}}
    if(!env.SITE_ORIGIN||origin!==env.SITE_ORIGIN) return respond(403,{error:'Nguồn truy cập không được phép.'});
    Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'});
    const route=new URL(req.url).pathname;
    if(!['/session','/github-check',...CMS_ROUTES,...Object.keys(MEMBER_ROUTES),...Object.keys(AUDIT_ROUTES)].includes(route)) return respond(404,{error:'Không tìm thấy.'});
    if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
    if(req.method!=='POST') return respond(405,{error:'Phương thức không hợp lệ.'});
    try {
      const auth=req.headers.get('Authorization')||'';
      if(!auth.startsWith('Bearer ')) fail(401,'Hãy đăng nhập Google.');
      if(Object.hasOwn(MEMBER_ROUTES,route)||Object.hasOwn(AUDIT_ROUTES,route)){
        const actor=await verifyIdentity(auth.slice(7),env);
        if(actor.role!=='admin')fail(403,AUDIT_ROUTES[route]?'Chỉ Admin được xem nhật ký.':'Chỉ Admin được quản lý thành viên.');
        let data;try{const raw=await req.text();if(raw.length>4096)fail(413,'Yêu cầu quá lớn.');data=JSON.parse(raw);}
        catch(e){if(e.status)throw e;fail(400,'Yêu cầu không hợp lệ.');}
        if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'Yêu cầu không hợp lệ.');
        if(AUDIT_ROUTES[route])return respond(200,await auditCall(env,AUDIT_ROUTES[route],{before:data.before,limit:data.limit,from:data.from}));
        const op=MEMBER_ROUTES[route],call=()=>memberCall(env,op,actor,data);
        if(op==='list')return respond(200,await call());
        const current=typeof data.email==='string'&&env.MEMBERS?await memberCall(env,'lookup',{email:data.email.trim().toLowerCase()}):null;
        return respond(200,await audited(env,actor,()=>describeMember(op,data,current),call));
      }
      if(CMS_ROUTES.includes(route)) {
        const actor=await verifyIdentity(auth.slice(7),env);
        return respond(200,await cms(req,env,actor,route));
      }
      if(route==='/github-check') {
        const actor=await verifyIdentity(auth.slice(7),env);
        if(actor.role!=='admin') fail(403,'Chỉ quản trị viên kiểm tra kết nối GitHub.');
        return respond(200,await checkGitHub(env));
      }
      return respond(200,await checkSession(auth.slice(7),env));
    } catch(e) {
      return respond(e.status||503,{error:e.status?e.message:'Lỗi nội bộ Worker (INTERNAL).',...(e.code?{code:e.code}:{})});
    }
  }
};



