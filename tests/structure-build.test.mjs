import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import '../assets/structure-model.js';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),model=globalThis.LTLSKTStructure,read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('site build follows deleted routes, module order and leaves article URLs alone',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ltlskt-structure-'));
 try{
  const groups=[{type:'add-tab',group:'training',topic:'bai-tap',name:'Mô hình'},{type:'delete-tab',group:'training',topic:'bai-tap',tab:4,to:{section:'general',topic:'hoat-dong',subtopic:1}},{type:'place-group',group:'architecture',before:'general'}].reduce(model.change,JSON.parse(read('huce-auth-pilot/taxonomy-fixture.json')));
  const put=(p,s)=>{fs.mkdirSync(path.dirname(path.join(tmp,p)),{recursive:true});fs.writeFileSync(path.join(tmp,p),s)};
  const a='2027/01/01/a/index.html',b='2027/01/01/b/index.html',base={title:'A',date:'2027-01-01',category:'Đồ án'};
  put('data/taxonomy.json',JSON.stringify(groups));put('assets/taxonomy.js',read('assets/taxonomy.js'));put('data/student-info.json','{"version":1,"notices":{}}');put('index.html',read('index.html'));
  put('data/posts.json',JSON.stringify([{...base,path:a},{...base,path:b,section:'training',topic:'bai-tap',subtopic:4}]));put(a,'<a href="../../../../dao-tao/?muc=bai-tap&amp;tab=4#ltlskt-routing">x</a>');put(b,'<p>b</p>');
  for(const p of ['data/legacy-upload-map.json','scripts/legacy-optimized-shas.json'])if(fs.existsSync(path.join(root,p)))put(p,read(p));
  try{execFileSync('python3',['-B',path.join(root,'scripts/apply_site_theme.py'),tmp],{encoding:'utf8',stdio:['ignore','pipe','pipe']})}catch(e){throw Error(e.stderr)}
  const posts=JSON.parse(fs.readFileSync(path.join(tmp,'data/posts.json')));assert.deepEqual(posts.map(p=>p.path),[a,b]);for(const p of posts)assert.deepEqual([p.section,p.topic,p.subtopic],['general','hoat-dong',1]);
  const home=fs.readFileSync(path.join(tmp,'index.html'),'utf8'),order=[...home.matchAll(/<a\b[^>]*href="(thong-tin-chung|dao-tao|nghien-cuu|kien-truc-muon-noi)\/"/g)].map(m=>m[1]),want=['kien-truc-muon-noi','thong-tin-chung','dao-tao','nghien-cuu'];
  assert.deepEqual(order,[...want,...want]);assert.deepEqual([...home.matchAll(/data-filter="([^"]+)"/g)].map(m=>m[1]),['all','architecture','general','training','research']);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
