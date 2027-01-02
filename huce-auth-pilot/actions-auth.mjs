import {installationToken} from './github.mjs';
import {STORAGE_REPOS} from './storage.mjs';
const issuer='https://token.actions.githubusercontent.com';
const audience='ltlskt-wordpress-storage';
const workflow='manhtringuyen/ltlskt-website/.github/workflows/wordpress-sync.yml@refs/heads/main';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const decode=s=>{if(!/^[\w-]+$/.test(s)||s.length%4===1)throw Error('invalid token');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))};
export async function verifyActions(token,fetcher=fetch,now=Math.floor(Date.now()/1000)){
  try {
    if(typeof token!=='string'||token.length>16000)fail(401,'Mã OIDC không hợp lệ.');
    const [a,b,c,...rest]=token.split('.');if(!a||!b||!c||rest.length)fail(401,'Mã OIDC không hợp lệ.');
    const header=JSON.parse(new TextDecoder().decode(decode(a))),p=JSON.parse(new TextDecoder().decode(decode(b)));
    if(header.alg!=='RS256'||typeof header.kid!=='string')fail(401,'Chữ ký OIDC không hợp lệ.');
    const r=await fetcher(issuer+'/.well-known/jwks',{redirect:'manual'});if(!r.ok)fail(503,'Không lấy được khóa GitHub OIDC.');
    const jwk=(await r.json()).keys?.find(x=>x.kid===header.kid&&x.kty==='RSA');if(!jwk)fail(401,'Không có khóa xác minh.');
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(c),new TextEncoder().encode(a+'.'+b)))fail(401,'Chữ ký OIDC không hợp lệ.');
    if(p.iss!==issuer||p.aud!==audience||p.repository!=='manhtringuyen/ltlskt-website'||String(p.repository_id)!=='1516946737'||p.ref!=='refs/heads/main'||p.workflow_ref!==workflow||(p.job_workflow_ref&&p.job_workflow_ref!==workflow)||!['schedule','workflow_dispatch','push'].includes(p.event_name)||!Number.isInteger(p.exp)||p.exp<=now||!Number.isInteger(p.iat)||p.iat>now+60||p.iat<now-600||p.exp-p.iat>600||(p.nbf!==undefined&&(!Number.isInteger(p.nbf)||p.nbf>now+60)))fail(403,'Workflow không được cấp quyền lưu trữ.');
    return p;
  }catch(e){if(e.status)throw e;fail(401,'Mã OIDC không hợp lệ.')}
}
export async function actionsStorageToken(req,env){
  if(req.method!=='POST')fail(405,'Phương thức không hợp lệ.');
  const auth=req.headers.get('Authorization')||'';if(!auth.startsWith('Bearer '))fail(401,'Thiếu mã OIDC.');
  await verifyActions(auth.slice(7));
  const name=new URL(req.url).searchParams.get('repository');
  if(!STORAGE_REPOS.includes(name))fail(403,'Kho không được phép.');
  // Only the trusted main-branch workflow receives a short-lived token restricted to one media repository.
  return {token:await installationToken(env,'write',fetch,name)};
}
