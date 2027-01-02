// GitHub App authentication. No browser exposure of signing material or installation tokens.
const OWNER='manhtringuyen', REPOSITORY='ltlskt-website';
export const REPO=OWNER+'/'+REPOSITORY;
const API='https://api.github.com';
const encoder=new TextEncoder();
function fail(status,code,message){throw Object.assign(new Error(message),{status,code});}
function concat(...a){const out=new Uint8Array(a.reduce((n,v)=>n+v.length,0));let i=0;for(const v of a){out.set(v,i);i+=v.length;}return out;}
function der(tag,contents){let n=contents.length;const len=[];if(n<128)len.push(n);else{const bytes=[];while(n){bytes.unshift(n&255);n=Math.floor(n/256);}len.push(128|bytes.length,...bytes);}return concat(Uint8Array.of(tag,...len),contents);}
function parsePEM(pem){
  if(typeof pem!=='string'||pem.length>20000)fail(503,'GH_KEY_CONFIG','Chưa cấu hình khóa riêng GitHub App.');
  // Dashboard inputs may preserve line breaks as escaped characters or wrap a pasted string in quotes.
  let value=pem.trim();
  if(value.startsWith('"')&&value.endsWith('"')){try{const decoded=JSON.parse(value);if(typeof decoded==='string')value=decoded;}catch{}}
  value=value.replace(/\\r\\n|\\n|\\r/g,'\n').replace(/[\u200b\u200c\u200d\ufeff]/g,'').trim();
  if(!value.startsWith('-----BEGIN '))fail(503,'GH_KEY_HEADER','Thiếu dòng BEGIN của khóa PEM. Mở file .pem và sao chép toàn bộ nội dung.');
  if(!/-----END (RSA PRIVATE KEY|PRIVATE KEY)-----$/.test(value))fail(503,'GH_KEY_FOOTER','Thiếu dòng END của khóa PEM. Hãy sao chép lại toàn bộ file.');
  const m=/^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----\s*([A-Za-z0-9+/=\s]+?)\s*-----END \1-----\s*$/.exec(value);
  if(!m)fail(503,'GH_KEY_FORMAT','Khóa GitHub App không đúng định dạng PEM.');
  let bytes;try{bytes=Uint8Array.from(atob(m[2].replace(/\s/g,'')),c=>c.charCodeAt(0));}catch{fail(503,'GH_KEY_FORMAT','Khóa GitHub App không đúng định dạng PEM.');}
  if(m[1]==='PRIVATE KEY')return bytes;
  // PKCS#1 RSA -> PKCS#8 PrivateKeyInfo with rsaEncryption OID.
  const version=Uint8Array.of(2,1,0);
  const algorithm=Uint8Array.of(0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00);
  return der(0x30,concat(version,algorithm,der(4,bytes)));
}
function b64url(v){let s='';for(let i=0;i<v.length;i+=4096)s+=String.fromCharCode(...v.subarray(i,i+4096));return btoa(s).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_');}
export async function makeAppJWT(env,now=Math.floor(Date.now()/1000)){
  const id=String(env.GITHUB_APP_ID||'');
  if(!/^\d+$/.test(id))fail(503,'GH_APP_CONFIG','Thiếu GitHub App ID.');
  let key;try{key=await crypto.subtle.importKey('pkcs8',parsePEM(env.GITHUB_PRIVATE_KEY),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);}catch(e){if(e.status)throw e;fail(503,'GH_KEY_IMPORT','Không đọc được khóa riêng GitHub App.');}
  const data=b64url(encoder.encode(JSON.stringify({alg:'RS256',typ:'JWT'})))+'.'+b64url(encoder.encode(JSON.stringify({iat:now-60,exp:now+540,iss:id})));
  let signature;try{signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(data));}catch{fail(503,'GH_SIGN','Không thể ký xác thực GitHub App.');}
  return data+'.'+b64url(new Uint8Array(signature));
}
export async function gh(path,token,method='GET',body,fetcher=fetch){
  // All callers use fixed repository and explicitly constructed GitHub API routes.
  let r;try{r=await fetcher(API+path,{method,redirect:'manual',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'LTLSKT-HUCE-CMS',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}catch{fail(503,'GH_FETCH','Worker không kết nối được GitHub API.');}
  if(!r.ok)fail([404,409,422].includes(r.status)?r.status:503,'GH_HTTP_'+r.status,'GitHub API trả lỗi HTTP '+r.status+'.');
  try{return await r.json();}catch{fail(503,'GH_RESPONSE','GitHub trả dữ liệu không hợp lệ.');}
}
export async function installationToken(env,access='read',fetcher=fetch,repository=REPOSITORY){
  if(!['read','write'].includes(access))fail(403,'GH_SCOPE','Phạm vi truy cập không hợp lệ.');
  if(!/^(ltlskt-website|ltlskt-media-0[1-2]|ltlskt-documents)$/.test(repository))fail(403,'GH_SCOPE','Kho lưu trữ không được phép.');
  const jwt=await makeAppJWT(env);
  const installation=await gh('/repos/'+OWNER+'/'+repository+'/installation',jwt,'GET',undefined,fetcher);
  if(!Number.isSafeInteger(installation.id)||installation.id<=0)fail(503,'GH_INSTALL','Chưa tìm thấy cài đặt GitHub App cho repository.');
  if(installation.permissions?.contents!=='write')fail(403,'GH_PERMISSIONS','GitHub App chưa có quyền Contents: Read and write.');
  const result=await gh('/app/installations/'+installation.id+'/access_tokens',jwt,'POST',{repositories:[repository],permissions:{contents:access}},fetcher);
  if(typeof result.token!=='string'||!result.token)fail(503,'GH_ACCESS','Không tạo được mã truy cập GitHub App.');
  return result.token;
}
export async function checkGitHub(env,fetcher=fetch){
  const token=await installationToken(env,'read',fetcher);
  const head=await gh('/repos/'+REPO+'/git/ref/heads/main',token,'GET',undefined,fetcher);
  if(!/^[a-f0-9]{40}$/i.test(head.object?.sha||''))fail(503,'GH_HEAD','Không đọc được nhánh main.');
  return {repository:REPO,branch:'main',head:head.object.sha,contentsPermission:'write',readTest:'ok',publishingAvailable:false};
}
