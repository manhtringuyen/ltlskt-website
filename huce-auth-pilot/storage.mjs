import {gh,installationToken,REPO} from './github.mjs';
export const MEDIA=['ltlskt-media-01','ltlskt-media-02'], DOCUMENTS=['ltlskt-documents'];
export const STORAGE_REPOS=[...MEDIA,...DOCUMENTS];
export const LIMIT=800_000_000, WARN=700_000_000;
const ROOT='https://manhtringuyen.github.io/', OWNER='manhtringuyen/';
const image=/\.(?:jpe?g|png|webp|gif)$/i, pathRE=/^assets\/uploads\/[a-zA-Z0-9._-]+\.(?:jpe?g|png|webp|gif|pdf|docx?|xlsx?|pptx?|dwg|zip|csv)$/i;
const sha=s=>/^[a-f0-9]{40}$/.test(s||'');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
export function storageURL(value,kind){
  try{const u=new URL(value);if(u.origin!==ROOT.slice(0,-1)||u.username||u.password)return false;
    const [,repo,...rest]=u.pathname.split('/');return (kind==='image'?MEDIA:kind==='pdf'?DOCUMENTS:STORAGE_REPOS).includes(repo)&&pathRE.test(rest.join('/'))&&(kind!=='image'||image.test(u.pathname))&&(kind!=='pdf'||/\.pdf$/i.test(u.pathname));
  }catch{return false}
}
export function destinationURL(repo,path){if(!STORAGE_REPOS.includes(repo)||!pathRE.test(path))fail(400,'Đường dẫn kho không hợp lệ.');return ROOT+repo+'/'+path}
export async function repoSnapshot(env,name,access='read',fetcher=fetch){
  const token=await installationToken(env,access,fetcher,name), api=(p,m='GET',b)=>gh('/repos/'+OWNER+name+'/'+p,token,m,b,fetcher);
  const head=(await api('git/ref/heads/main')).object?.sha;
  if(!sha(head))fail(503,'Không đọc được kho '+name);
  const base=(await api('git/commits/'+head)).tree?.sha;
  const tree=await api('git/trees/'+base+'?recursive=1');
  if(tree.truncated||!Array.isArray(tree.tree))fail(503,'Không kiểm kê đầy đủ được kho '+name);
  const blobs=tree.tree.filter(x=>x.type==='blob');
  if(blobs.some(x=>!Number.isSafeInteger(x.size)||!sha(x.sha)))fail(503,'Kích thước kho không hợp lệ.');
  return {api,head,base,bytes:blobs.reduce((n,x)=>n+x.size,0),files:blobs.filter(x=>x.path.startsWith('assets/uploads/')).length,paths:new Map(blobs.map(x=>[x.path,x]))};
}
export async function storageStatus(env,fetcher=fetch){
  const names=[REPO.split('/')[1],...STORAGE_REPOS];
  return {warningBytes:WARN,limitBytes:LIMIT,measuredAt:new Date().toISOString(),repositories:await Promise.all(names.map(async name=>{
    try{const r=await repoSnapshot(env,name,'read',fetcher);return {name,bytes:r.bytes,files:r.files,status:r.bytes>=LIMIT?'full':r.bytes>=WARN?'warning':'ok'};}
    catch(e){return {name,status:'unavailable',error:e.status===404?'Chưa có kho hoặc chưa cấp quyền GitHub App.':'Không đo được dung lượng.'};}
  }))};
}
function bytes(b64){return Uint8Array.from(atob(b64),c=>c.charCodeAt(0))}
async function blobSha(data){const prefix=new TextEncoder().encode('blob '+data.length+'\0'),b=new Uint8Array(prefix.length+data.length);b.set(prefix);b.set(data,prefix.length);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',b)),x=>x.toString(16).padStart(2,'0')).join('')}
export async function storeAttachments(env,attachments,snapshot=repoSnapshot){
  if(!attachments.length)return {};
  const entries=await Promise.all(attachments.map(async a=>{if(!pathRE.test(a.path))fail(400,'Đường dẫn kho không hợp lệ.');const b=bytes(a.content);return {...a,size:b.length,sha:await blobSha(b)}}));
  const result={};
  for(const [kind,names] of [['image',MEDIA],['document',DOCUMENTS]]){
    let todo=entries.filter(x=>image.test(x.path)===(kind==='image'));if(!todo.length)continue;
    for(const name of names){
      let r;try{r=await snapshot(env,name,'write')}catch(e){if(e.status===404||e.status===403)continue;throw e}
      const fresh=[];
      for(const a of todo){const existing=r.paths.get(a.path);if(existing){if(existing.sha!==a.sha)fail(409,'Trùng tên tệp khác nội dung: '+a.path);result[a.path]=destinationURL(name,a.path)}else fresh.push(a)}
      todo=fresh;
      if(!todo.length)break;
      if(r.bytes+todo.reduce((n,x)=>n+x.size,0)>LIMIT)continue;
      const tree=[];
      for(const a of todo){const b=await r.api('git/blobs','POST',{encoding:'base64',content:a.content});if(b.sha!==a.sha)fail(503,'Mã kiểm tra tệp không khớp.');tree.push({path:a.path,mode:'100644',type:'blob',sha:b.sha})}
      const t=await r.api('git/trees','POST',{base_tree:r.base,tree}),c=await r.api('git/commits','POST',{tree:t.sha,parents:[r.head],message:'HUCE CMS: lưu tệp đính kèm'});
      if((await r.api('git/ref/heads/main')).object?.sha!==r.head)fail(409,'Kho vừa thay đổi, hãy lưu lại.');
      await r.api('git/refs/heads/main','PATCH',{sha:c.sha,force:false});
      for(const a of todo)result[a.path]=destinationURL(name,a.path);
      todo=[];break;
    }
    if(todo.length)fail(503,'Kho '+kind+' không đủ dung lượng hoặc chưa được cấp quyền. Không đăng bài để tránh mất liên kết.');
  }
  return result;
}
export function rewriteAttachmentURLs(body,urls){
  return body.replace(/\b(src|href)="(?:https:\/\/manhtringuyen\.github\.io\/ltlskt-website\/|(?:\.\.\/)*)(assets\/uploads\/[a-zA-Z0-9._-]+)(?=[#?"&])/g,(m,attr,path)=>urls[path]?attr+'="'+urls[path]:m)
}
