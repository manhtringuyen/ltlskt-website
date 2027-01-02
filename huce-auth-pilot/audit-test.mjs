import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AuditLog,auditCall,audited,describeCMS,describeMember,textChange} from './audit.mjs';
import {cms,CMS_ROUTES} from './cms.mjs';
import worker from './worker.mjs';
const head='a'.repeat(40),actor={email:'admin@huce.edu.vn',role:'admin'};
function store(){
 const data=new Map();
 const storage={get:async k=>structuredClone(data.get(k)),put:async o=>{for(const [k,v] of Object.entries(o))data.set(k,structuredClone(v))},list:async({start,end})=>new Map([...data].filter(([k])=>k>=start&&k<end).sort(([a],[b])=>a<b?-1:1)),delete:()=>{throw Error('must never delete')},deleteAll:()=>{throw Error('must never delete')}};
 const log=new AuditLog({storage}),env={AUDIT_REQUIRED:'1',AUDIT:{idFromName:x=>x,get:()=>({fetch:(u,o)=>log.fetch(new Request(u,o))})}};return {data,env};
}
const taxonomy=readFileSync(new URL('./taxonomy-fixture.json',import.meta.url),'utf8');
function repo(extra={}){
 const files={'data/taxonomy.json':taxonomy,'assets/taxonomy.js':readFileSync(new URL('../assets/taxonomy.js',import.meta.url),'utf8'),'data/wp-sync-config.json':'{"enabled":true}',...extra},commits=[];
 return {files,commits,connect:async()=>({head:async()=>head,published:async()=>[],api:async()=>({sha:head}),file:async(p,h,optional)=>{if(files[p]===undefined){if(optional)return null;throw Object.assign(Error('x'),{status:404})}return {text:files[p],sha:'c'.repeat(40)}},commit:async(h,entries,message)=>{commits.push({entries,message});return 'd'.repeat(40)}})};
}
const call=(env,r,route,data,who=actor)=>cms(new Request('https://x.test',{method:'POST',body:JSON.stringify({expectedHead:head,...data})}),env,who,route,r.connect);

test('concurrent records form one unbroken chain and pages are complete',async()=>{
 const {env}=store();await Promise.all(Array.from({length:230},(_,n)=>auditCall(env,'append',{phase:'start',n})));
 const a=await auditCall(env,'list',{limit:200}),b=await auditCall(env,'list',{limit:200,before:a.next});assert.deepEqual([...a.entries,...b.entries].map(e=>e.seq),Array.from({length:230},(_,n)=>230-n));assert.equal(b.next,null);assert.equal((await auditCall(env,'verify',{})).ok,true);
});
test('there is no operation, route or role that edits or deletes the log',async()=>{
 const {env,data}=store();await auditCall(env,'append',{phase:'start'});const before=JSON.stringify([...data]);
 for(const op of ['delete','clear','purge','remove','update','put','deleteAll','constructor','__proto__','toString'])await assert.rejects(auditCall(env,op,{seq:1}),{status:404});assert.equal(JSON.stringify([...data]),before);
 const w={SITE_ORIGIN:'https://site.test',...env};for(const route of ['/audit/delete','/audit/append','/audit/clear','/audit/purge'])assert.equal((await worker.fetch(new Request('https://w.test'+route,{method:'POST',headers:{Origin:w.SITE_ORIGIN,Authorization:'Bearer x'}}),w)).status,404);
 assert(!CMS_ROUTES.some(r=>r.includes('audit')));for(const route of ['/audit/list','/audit/verify'])assert.equal((await worker.fetch(new Request('https://w.test'+route,{method:'POST',headers:{Origin:w.SITE_ORIGIN},body:'{}'}),w)).status,401);
 const source=readFileSync(new URL('./audit.mjs',import.meta.url),'utf8');assert(!/storage\.(delete|deleteAll|sql)/.test(source));
});
test('altered, removed and truncated records are all detected',async()=>{
 const make=async()=>{const s=store();for(let n=0;n<5;n++)await auditCall(s.env,'append',{phase:'start',object:'Bài '+n});return s},k=n=>'e:'+String(n).padStart(12,'0');
 let s=await make();s.data.get(k(3)).object='khác';assert.deepEqual((await auditCall(s.env,'verify',{})).at,3);
 s=await make();s.data.delete(k(2));assert.equal((await auditCall(s.env,'verify',{})).ok,false);
 s=await make();s.data.delete(k(5));assert.equal((await auditCall(s.env,'verify',{})).ok,false);
});
test('change is refused when the log cannot be written; failures are recorded',async()=>{
 const r=repo();await assert.rejects(call({AUDIT_REQUIRED:'1'},r,'/cms/sync',{enabled:false}),{status:503});assert.equal(r.commits.length,0);
 const {env}=store();await assert.rejects(audited(env,actor,()=>({title:'x'}),async()=>{throw Object.assign(Error('Website vừa thay đổi.'),{status:409})}),{status:409});const l=(await auditCall(env,'list',{})).entries;assert.equal(l[0].ok,false);assert.equal(l[0].ref,l[1].seq);assert.equal(l[0].error,'Website vừa thay đổi.');
});
test('every CMS write is logged with actor, object, before/after, affected parts and commit',async()=>{
 const {env}=store(),r=repo();await call(env,r,'/cms/sync',{enabled:false});
 await call(env,r,'/cms/structure-save',{ops:[{type:'rename-tab',group:'training',topic:'hoc-phan',tab:1,name:'Lịch sử I'}]});
 const e=(await auditCall(env,'list',{})).entries.reverse();assert.equal(e.length,4);assert.deepEqual(e[0].actor,actor);assert.deepEqual(e[0].changes,[{field:'Bật đồng bộ',before:'Có',after:'Không'}]);assert.deepEqual(e[0].parts,['Đồng bộ WordPress']);assert.equal(e[1].commit,'d'.repeat(40));
 assert.match(r.commits[0].message,new RegExp('#1 '+e[0].hash));assert(!r.commits[0].message.includes('@'));
 assert.equal(e[2].object,'Đào tạo');assert.match(e[2].changes[0].before,/Lịch sử kiến trúc 1$/);assert.match(e[2].changes[0].after,/Lịch sử I$/);
 await call(env,r,'/cms/structure-read',{});assert.equal((await auditCall(env,'list',{})).total,4);
});
test('article edits show only the changed text and category',async()=>{
 const path='2027/01/01/a/index.html',page=(t,c)=>'<article class="body"><p>Mở đầu giữ nguyên. '+t+' Kết thúc giữ nguyên.</p><a href="../?x#ltlskt-routing">Chuyên mục: '+c+'</a></article>',p={path,title:'Cũ',date:'2027-01-01',category:'Đào tạo'};
 const before=async x=>({text:x===path?page('Ngày 22/02/2026','Đào tạo / A'):JSON.stringify([p])});
 const d=await describeCMS('/cms/publish',{path},[{path,content:page('Ngày 22/02/2027','Đào tạo / B')},{path:'data/posts.json',content:JSON.stringify([{...p,title:'Mới'}])}],before);
 assert.equal(d.title,'Sửa bài viết');assert.equal(d.object,'Mới');assert.deepEqual(d.changes.map(c=>c.field),['Tiêu đề','Chuyên mục','Nội dung bài']);assert.equal(d.changes[2].before,'…22/02/2026');assert.equal(d.changes[2].after,'…22/02/2027');assert(d.parts.includes('Đào tạo / B'));
 assert.deepEqual(textChange('<p>a</p>','<b>a</b>')[0].before,'');
});
test('membership changes describe the affected account and roles',()=>{const d=describeMember('role',{email:'A@huce.edu.vn',role:'admin'},{role:'editor',sub:'1'});assert.equal(d.object,'a@huce.edu.vn');assert.deepEqual(d.changes,[{field:'Quyền',before:'Editor',after:'Admin'}])});
