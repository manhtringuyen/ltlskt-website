import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {renderBody,updateLists} from '../huce-auth-pilot/cms.mjs';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const posts=JSON.parse(read('data/posts.json')), seed=JSON.parse(read('data/student-info.json'));
const site=new URL('https://manhtringuyen.github.io/ltlskt-website/');
const ctx=vm.createContext({window:{},document:{currentScript:{src:new URL('assets/student-info.js',site).href},querySelectorAll:()=>[],querySelector:()=>null},URL,TextEncoder,TextDecoder,btoa,atob,Intl,Date,fetch:async()=>({ok:true,json:async()=>seed})});
for(const asset of ['assets/student-info.js','assets/taxonomy.js'])vm.runInContext(read(asset),ctx);
const S=ctx.window.LTLSKTInfo,T=ctx.window.LTLSKTTaxonomy;
const own=x=>JSON.parse(JSON.stringify(x));
const raw=seed.notices[Object.keys(seed.notices)[0]];

test('taxonomy and old routes remain compatible for every post',()=>{
 const training=T.groups.find(g=>g.key==='training');
 for(const id of ['tong-quan','thong-tin-hoc-tap','hoc-phan','tai-lieu','bai-tap'])assert.ok(training.items.some(i=>i[0]===id),id);
 assert.deepEqual(own(T.groups),JSON.parse(read('data/taxonomy.json')));
 assert.deepEqual(own(T.canonical({section:'training',topic:'hoat-dong',subtopic:2})),{section:'training',topic:'thong-tin-hoc-tap',subtopic:5});
 assert.equal(T.resolve({section:'training',topic:'sinh-vien',subtopic:4}).t,7);
 assert.equal(T.resolve({section:'research',topic:'sinh-vien',subtopic:2}).i[0],'sinh-vien');
 assert.ok(posts.length>=768);assert.equal(new Set(posts.map(x=>x.path)).size,posts.length);
 for(const p of posts){const x=T.resolve(p)||T.resolve(T.locate(p));assert.ok(x,p.path);assert.notEqual(x.i[0],'tong-quan')}
});

test('deadlines sort and expire by Vietnam date and end time',()=>{
 const allowed=Object.keys(seed.notices);
 assert.equal(S.listDeadlines(seed.notices,allowed,{date:'2027-01-01',time:'00:00'})[0].date,'2027-01-25');
 assert.equal(S.listDeadlines(seed.notices,allowed,{date:'2027-01-25',time:'10:59'})[0].date,'2027-01-25');
 assert.equal(S.listDeadlines(seed.notices,allowed,{date:'2027-01-25',time:'11:01'})[0].date,'2027-02-22');
 assert.equal(S.listDeadlines(seed.notices,[],{date:'2027-01-01',time:'00:00'}).length,0);
 assert.equal(S.listDeadlines(seed.notices,allowed,{date:'2027-02-23',time:'00:00'}).length,0);
 assert.equal(S.clock(new Date('2026-12-31T17:01:00Z')).date,'2027-01-01');
});
test('progress reflects elapsed planned time only',()=>{
 assert.equal(S.periodProgress(raw.period,'2027-01-01').percent,14);
 assert.equal(S.periodProgress(raw.period,'2027-01-01').week,1);
 assert.equal(S.periodProgress(raw.period,'2026-12-27').percent,0);
 assert.equal(S.periodProgress(raw.period,'2027-01-25').percent,100);
 assert.equal(S.periodProgress(raw.period,'2027-01-26'),null);
 assert.throws(()=>S.validate({period:{title:'Test',start:'2027-02-30',end:'2027-03-01'}}));
 assert.throws(()=>S.validate({deadlines:[{title:'Test',date:'2027-01-25',startTime:'11:00',endTime:'09:00'}]}));
});
test('authenticated Worker serialization, relative link migration, build and deletion',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ltlskt-learning-'));
 try{
  const article='2027/01/01/test/index.html',deleted='2027/01/01/deleted/index.html',legacy='2027/01/01/legacy/index.html';
  const base={title:'Test',date:'2027-01-01',category:'Tốt nghiệp'};
  fs.mkdirSync(path.join(tmp,'data'),{recursive:true});
  fs.writeFileSync(path.join(tmp,'data/taxonomy.json'),read('data/taxonomy.json'));
  fs.writeFileSync(path.join(tmp,'data/posts.json'),JSON.stringify([{...base,path:article,section:'training',topic:'sinh-vien',subtopic:3},{...base,path:legacy,section:'training',topic:'hoat-dong',subtopic:2}]));
  fs.writeFileSync(path.join(tmp,'data/student-info.json'),JSON.stringify({version:1,notices:{[deleted]:raw}}));
  for(const file of [article,legacy])fs.mkdirSync(path.dirname(path.join(tmp,file)),{recursive:true});
  const route=new URL('dao-tao/?muc=sinh-vien&tab=3#ltlskt-routing',site);
  const link=S.marker(raw,site);assert.equal(link.endsWith('#ltlskt-schedule'),true);
  assert.deepEqual(own(S.decode(new URL(link).searchParams.get('schedule'))),own(S.validate(raw)));
  const html=(href)=>renderBody([{tag:'p',children:['Bài kiểm tra']},{tag:'a',attrs:{href:route.href},children:['Chuyên mục']},{tag:'a',attrs:{href},children:['Dữ liệu tiến độ']}],article);
  fs.writeFileSync(path.join(tmp,article),html(link));fs.writeFileSync(path.join(tmp,legacy),'<p>Workshop</p>');
  const build=()=>execFileSync('python3',[path.join(root,'scripts/apply_route_index.py'),tmp],{encoding:'utf8'});
  build();
  let records=JSON.parse(fs.readFileSync(path.join(tmp,'data/student-info.json'))).notices;
  assert.deepEqual(records[article],own(S.validate(raw)));
  assert.equal(records[deleted],undefined);
  const migrated=JSON.parse(fs.readFileSync(path.join(tmp,'data/posts.json')));
  assert.equal(migrated[0].topic,'thong-tin-hoc-tap');assert.equal(migrated[0].subtopic,3);
  assert.equal(migrated[1].subtopic,5);
  fs.writeFileSync(path.join(tmp,article),html(S.marker({},site)));build();
  records=JSON.parse(fs.readFileSync(path.join(tmp,'data/student-info.json'))).notices;
  assert.deepEqual(records,{});
  // Source file still contains its metadata after build; deletion is explicit, not a stale fallback.
  assert.ok(fs.readFileSync(path.join(tmp,article),'utf8').includes('#ltlskt-schedule'));
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
test('published source article includes reloadable metadata marker',()=>{
 for(const [p,n] of Object.entries(seed.notices)){
  const body=read(p),m=body.match(/href="([^"]+#ltlskt-schedule)"/);
  assert.ok(m,p);
  const u=new URL(m[1].replaceAll('&amp;','&'),new URL(p,site));
  assert.deepEqual(own(S.decode(u.searchParams.get('schedule'))),own(S.validate(n)));
 }
});
