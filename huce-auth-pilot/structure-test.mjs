import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {cms} from './cms.mjs';
import {structureRequest} from './structure.mjs';
const groups=JSON.parse(fs.readFileSync(new URL('./taxonomy-fixture.json',import.meta.url),'utf8'));
const source=fs.readFileSync(new URL('../assets/taxonomy.js',import.meta.url),'utf8');
const model=globalThis.LTLSKTStructure,head='a'.repeat(40);
const ops=[{type:'add-tab',group:'training',topic:'hoc-phan',name:'Nguyên tắc kỹ thuật cơ bản'},{type:'rename-tab',group:'training',topic:'hoc-phan',tab:1,name:'Lịch sử kiến trúc I'},{type:'move-tab',group:'training',topic:'hoc-phan',tab:6,step:-1},{type:'toggle-tab',group:'training',topic:'hoc-phan',tab:2},{type:'add-direction',group:'research',topic:'huong-nghien-cuu',name:'Bảo tồn di sản'}];
const run=ops=>ops.reduce(model.change,groups);
test('stable ids and display ordering independent of stored tab indexes',()=>{let x=run(ops),i=x[1].items.find(i=>i[0]==='hoc-phan');assert.equal(i[3][6],'Nguyên tắc kỹ thuật cơ bản');assert.equal(i[4].originalLabels[1],'Lịch sử kiến trúc 1');assert.deepEqual(model.visibleTabs(i),[0,1,3,4,6,5]);assert.equal(model.courseList(x)[0][0],'lich-su-1');assert.equal(model.directions(x[2])[0][0],'huong-bao-ton-di-san');assert.equal(x[2].items[0][3].length,1)});
test('protected routes and invalid operations cannot be removed',()=>{assert.throws(()=>run([{type:'toggle-topic',group:'training',topic:'hoc-phan'}]));assert.throws(()=>run([{type:'rename-tab',group:'training',topic:'hoc-phan',tab:0,name:'Khác'}]));assert.throws(()=>run([{type:'add-tab',group:'training',topic:'hoc-phan',name:'<script>'}]))});
test('editor forbidden before repository connection',async()=>{for(const route of ['/cms/structure-read','/cms/structure-save'])await assert.rejects(cms(new Request('https://example.test',{method:'POST',body:'{}'}),{}, {role:'editor'},route,()=>{throw Error('must not connect')}),e=>e.status===403)});
test('optimistic concurrency rejects obsolete revision',async()=>{await assert.rejects(cms(new Request('https://example.test',{method:'POST',body:JSON.stringify({expectedHead:'b'.repeat(40),ops})}),{}, {role:'admin'},'/cms/structure-save',async()=>({head:async()=>head})),e=>e.status===409)});
test('save writes only canonical taxonomy and generated JavaScript, routes remain usable',async()=>{let result;const g={file:async p=>({text:p==='data/taxonomy.json'?JSON.stringify(groups):source}),commit:async(h,entries)=>{assert.equal(h,head);result=entries;return 'b'.repeat(40)}};const r=await structureRequest(g,head,{role:'admin'},'/cms/structure-save',{ops});assert.deepEqual(result.map(x=>x.path),['data/taxonomy.json','assets/taxonomy.js']);assert.equal(r.head,'b'.repeat(40));const context={window:{}};vm.runInNewContext(result[1].content,context);const tax=context.window.LTLSKTTaxonomy;assert.equal(tax.resolve({section:'training',topic:'hoc-phan',subtopic:6}).i[3][6],'Nguyên tắc kỹ thuật cơ bản');assert.equal(tax.resolve({section:'research',topic:'huong-nghien-cuu',subtopic:2}).t,0);assert.equal(tax.resolve({section:'research',topic:'huong-bao-ton-di-san',subtopic:0}).i[1],'Bảo tồn di sản')});

/* ---------- Sắp xếp, xóa, lưu trữ ---------- */
const added=[{type:'add-topic',group:'general',name:'Thư viện ảnh'},{type:'add-tab',group:'general',topic:'thu-vien-anh',name:'Năm 2026'},{type:'add-tab',group:'training',topic:'bai-tap',name:'Mô hình'},{type:'add-tab',group:'training',topic:'bai-tap',name:'Triển lãm'},{type:'add-direction',group:'research',topic:'huong-nghien-cuu',name:'Bảo tồn di sản'}];
const start=run(added),from=(g,ops)=>ops.reduce(model.change,g),find=(gs,k,t)=>gs.find(g=>g.key===k).items.find(i=>i[0]===t);
const taxonomyOf=gs=>{const context={window:{}};vm.runInNewContext(source.replace(/const groups=\[.*?\], courses=\[.*?\], works=new Map\(/,()=>'const groups='+JSON.stringify(gs)+', courses='+JSON.stringify(model.courseList(gs))+', works=new Map('),context);return context.window.LTLSKTTaxonomy};
const plain=x=>JSON.parse(JSON.stringify(x));
function repo({posts=[],live=posts,groups:gs=start,content={},settings={},pages={}}={}){
 const files={'data/taxonomy.json':JSON.stringify(gs),'assets/taxonomy.js':source,'data/posts.json':JSON.stringify(posts),'data/section-content.json':JSON.stringify(content),'data/section-content-settings.json':JSON.stringify(settings),...pages};
 const state={commits:0,entries:null,files};
 return {state,g:{file:async(p,h,optional)=>{if(files[p]===undefined){if(optional)return null;throw Object.assign(Error('missing '+p),{status:404})}return {text:files[p]}},published:async()=>live,commit:async(h,e)=>{state.commits++;state.entries=e;for(const x of e)files[x.path]=x.content;return 'b'.repeat(40)}}};
}
const save=(r,ops,role='admin')=>structureRequest(r.g,head,{role},'/cms/structure-save',{ops});
const post=(n,r,extra={})=>({path:'2027/01/0'+n+'/bai-'+n+'/index.html',title:'Bài '+n,date:'2027-01-0'+n,category:'Đào tạo',updated:'u'+n,...r,...extra});

test('drag order for modules, topics and subtopics never changes ids, indexes or labels',()=>{
 let x=from(start,[{type:'place-group',group:'architecture',before:'general'},{type:'place-topic',group:'training',topic:'bai-tap',before:'thong-tin-hoc-tap'},{type:'place-tab',group:'training',topic:'bai-tap',tab:5,before:1},{type:'place-tab',group:'training',topic:'bai-tap',tab:1,before:null}]);
 assert.deepEqual(x.map(g=>g.key),['architecture','general','training','research']);
 assert.deepEqual(find(x,'training','bai-tap')[3],find(start,'training','bai-tap')[3]);
 assert.deepEqual(model.orderedTabs(find(x,'training','bai-tap')),[0,5,2,3,4,1]);
 assert.deepEqual(x.find(g=>g.key==='training').items.map(i=>i[0]),['tong-quan','bai-tap','thong-tin-hoc-tap','hoc-phan','tai-lieu']);
 const a=taxonomyOf(start),b=taxonomyOf(x);
 for(const g of start)for(const i of g.items)i[3].forEach((name,t)=>{const r={section:g.key,topic:i[0],subtopic:t},p=a.resolve(r),q=b.resolve(r);assert.equal(q.i[0],p.i[0]);assert.equal(q.t,p.t);assert.equal(q.i[3][q.t],p.i[3][p.t])});
});
test('ordering works the same for buttons and drag, and default entries stay first',()=>{
 const m=from(start,[{type:'move-tab',group:'training',topic:'bai-tap',tab:5,step:-1}]),d=from(start,[{type:'place-tab',group:'training',topic:'bai-tap',tab:5,before:4}]);assert.deepEqual(m,d);
 for(const op of [{type:'place-topic',group:'training',topic:'hoc-phan',before:'tong-quan'},{type:'place-topic',group:'training',topic:'tong-quan',before:null},{type:'place-tab',group:'training',topic:'bai-tap',tab:2,before:0},{type:'place-tab',group:'training',topic:'bai-tap',tab:0,before:null},{type:'place-tab',group:'training',topic:'tai-lieu',tab:1,before:null},{type:'place-topic',group:'research',topic:'de-tai',before:'huong-bao-ton-di-san'},{type:'place-group',group:'general',before:'khong-co'}])assert.throws(()=>from(start,[op]),undefined,JSON.stringify(op));
});
test('every built-in topic and subtopic is protected from deletion and archiving',()=>{
 for(const g of groups)for(const i of g.items){for(const type of ['delete-topic','archive-topic'])assert.throws(()=>from(groups,[{type,group:g.key,topic:i[0]}]));i[3].forEach((_,tab)=>{for(const type of ['delete-tab','archive-tab'])assert.throws(()=>from(groups,[{type,group:g.key,topic:i[0],tab}]),undefined,i[0]+tab)})}
});
test('deleted items keep indexes, forward old references, and can be restored exactly',()=>{
 const x=from(start,[{type:'delete-tab',group:'training',topic:'bai-tap',tab:4,to:{section:'training',topic:'bai-tap',subtopic:2}},{type:'delete-topic',group:'general',topic:'thu-vien-anh',to:{section:'general',topic:'hoat-dong',subtopic:1}},{type:'delete-topic',group:'research',topic:'huong-bao-ton-di-san'}]),T=taxonomyOf(x);
 assert.equal(find(x,'training','bai-tap')[3][5],'Triển lãm');assert.equal(T.resolve({section:'training',topic:'bai-tap',subtopic:5}).i[3][5],'Triển lãm');
 assert.deepEqual(plain(T.canonical({section:'training',topic:'bai-tap',subtopic:4})),{section:'training',topic:'bai-tap',subtopic:2});
 assert.deepEqual(plain(T.routes({title:'x',section:'general',topic:'thu-vien-anh',subtopic:1})),[{section:'general',topic:'hoat-dong',subtopic:1}]);
 assert.equal(T.moved({section:'research',topic:'huong-bao-ton-di-san',subtopic:0}).i[0],'huong-nghien-cuu');assert.equal(T.moved({section:'training',topic:'bai-tap',subtopic:5}),null);
 assert(!T.visibleTabs(find(x,'training','bai-tap'),4).includes(4));assert(!T.visibleItems(x[0],'thu-vien-anh').some(i=>i[0]==='thu-vien-anh'));
 const again=from(x,[{type:'add-tab',group:'training',topic:'bai-tap',name:'Mô hình'}]);assert.equal(find(again,'training','bai-tap')[3].length,7);assert.throws(()=>from(again,[{type:'restore-tab',group:'training',topic:'bai-tap',tab:4}]));
 const back=from(x,[{type:'restore-tab',group:'training',topic:'bai-tap',tab:4},{type:'restore-topic',group:'general',topic:'thu-vien-anh'},{type:'restore-topic',group:'research',topic:'huong-bao-ton-di-san'}]),B=taxonomyOf(back);
 assert.equal(B.resolve({section:'training',topic:'bai-tap',subtopic:4}).t,4);assert.equal(B.resolve({section:'general',topic:'thu-vien-anh',subtopic:1}).i[3][1],'Năm 2026');
});
test('chained deletions follow through; archived items keep their links but leave menus and pickers',()=>{
 const x=from(start,[{type:'delete-tab',group:'training',topic:'bai-tap',tab:4,to:{section:'training',topic:'bai-tap',subtopic:5}},{type:'delete-tab',group:'training',topic:'bai-tap',tab:5,to:{section:'general',topic:'thu-vien-anh',subtopic:1}},{type:'archive-topic',group:'general',topic:'thu-vien-anh'}]),T=taxonomyOf(x);
 assert.deepEqual(plain(T.canonical({section:'training',topic:'bai-tap',subtopic:4})),{section:'general',topic:'thu-vien-anh',subtopic:1});
 assert(!model.assignableItems(x[0]).some(i=>i[0]==='thu-vien-anh'));assert(!model.visibleItems(x[0]).some(i=>i[0]==='thu-vien-anh'));
 for(const to of [{section:'general',topic:'thu-vien-anh',subtopic:0},{section:'general',topic:'gioi-thieu',subtopic:0},{section:'training',topic:'tong-quan',subtopic:0},{section:'training',topic:'bai-tap',subtopic:4},{section:'x',topic:'y',subtopic:0}])assert.throws(()=>from(x,[{type:'delete-topic',group:'research',topic:'huong-bao-ton-di-san',to}]));
});
test('unclassified posts are not hidden by a deleted subtopic that matched their title',()=>{
 const p={path:'2020/01/01/x/index.html',title:'Triển lãm sản phẩm đồ án',category:'Khác'},x=from(start,[{type:'delete-tab',group:'training',topic:'bai-tap',tab:5}]);
 assert.equal(taxonomyOf(start).locate(p).subtopic,5);assert.equal(taxonomyOf(x).locate(p).subtopic,2);
});
test('usage counts index, hidden article links and edits newer than the public index',async()=>{
 const r1={section:'training',topic:'bai-tap',subtopic:4},posts=[post(1,{}),post(2,r1),post(3,{}),post(4,{section:'training',topic:'bai-tap',subtopic:2})];
 const live=[{...posts[0],...r1,routes:[{section:'training',topic:'bai-tap',subtopic:2},r1]},posts[1],{...posts[2],updated:'cũ'},posts[3]];
 const r=repo({posts,live,content:{'general/thu-vien-anh/1':'<p>Ảnh</p>','general/thu-vien-anh/0':''},pages:{[posts[2].path]:'<article class="body"><a href="../../../../dao-tao/?muc=bai-tap&amp;tab=4#ltlskt-routing">x</a></article>'}});
 const u=await structureRequest(r.g,head,{role:'admin'},'/cms/structure-usage',{});
 assert.deepEqual(model.linkedPosts(start,u.posts,{section:'training',topic:'bai-tap',subtopic:4}).map(p=>p.title),['Bài 1','Bài 2','Bài 3']);
 assert.deepEqual(model.linkedContent(start,u.content,{section:'general',topic:'thu-vien-anh'}),['general/thu-vien-anh/1']);assert.equal(r.state.commits,0);
});
test('server refuses to delete linked items without a destination and never edits posts',async()=>{
 const posts=[post(1,{section:'training',topic:'bai-tap',subtopic:4})],op={type:'delete-tab',group:'training',topic:'bai-tap',tab:4};
 let r=repo({posts});await assert.rejects(save(r,[op]),{status:409});assert.equal(r.state.commits,0);
 await save(r,[{...op,to:{section:'training',topic:'bai-tap',subtopic:2}}]);assert.deepEqual(r.state.entries.map(e=>e.path),['data/taxonomy.json','assets/taxonomy.js']);
 r=repo({posts});r.g.published=async()=>{throw Error('offline')};await assert.rejects(save(r,[op]),{status:503});assert.equal(r.state.commits,0);
 r=repo({posts:Array.from({length:31},(_,n)=>({...post(1,{}),path:'2027/01/01/b-'+n+'/index.html'})),live:[]});await assert.rejects(save(r,[op]),{status:503});
 r=repo({posts,settings:{'general/hoat-dong/0':{mode:'content'}}});await assert.rejects(save(r,[{...op,to:{section:'general',topic:'hoat-dong',subtopic:0}}]),{status:400});
 r=repo({posts});await assert.rejects(save(r,[op],'editor'),{status:403});await assert.rejects(structureRequest(r.g,head,{role:'editor'},'/cms/structure-usage',{}),{status:403});
});
test('posts moved earlier in the same batch count towards the next deletion',async()=>{
 const r=repo({posts:[post(1,{section:'training',topic:'bai-tap',subtopic:4})]});
 await assert.rejects(save(r,[{type:'delete-tab',group:'training',topic:'bai-tap',tab:4,to:{section:'training',topic:'bai-tap',subtopic:5}},{type:'delete-tab',group:'training',topic:'bai-tap',tab:5}]),{status:409});assert.equal(r.state.commits,0);
});
test('page content is appended to the destination while the original stays recoverable',async()=>{
 const content={'general/thu-vien-anh/1':'<p>Ảnh 2026</p>','general/hoat-dong/0':'<p>Sẵn có</p>'},r=repo({content,settings:{'general/hoat-dong/0':{heading:'H',mode:'combined',history:[]}}});
 const del={type:'delete-topic',group:'general',topic:'thu-vien-anh'};await assert.rejects(save(r,[del]),{status:409});
 await save(r,[{...del,to:{section:'general',topic:'hoat-dong',subtopic:0}}]);const c=JSON.parse(r.state.files['data/section-content.json']),s=JSON.parse(r.state.files['data/section-content-settings.json']);
 assert.equal(c['general/hoat-dong/0'],'<p>Sẵn có</p><h3>Thư viện ảnh – Năm 2026</h3><p>Ảnh 2026</p>');assert.equal(c['general/thu-vien-anh/1'],'<p>Ảnh 2026</p>');assert.equal(s['general/hoat-dong/0'].history[0].ref,head);assert.equal(s['general/hoat-dong/0'].heading,'H');
});

/* ---------- Giữ thay đổi khi người khác vừa công bố ---------- */
test('pending changes are replayed on a newer structure with new ids remapped',()=>{
 const mine=[{type:'add-tab',group:'training',topic:'bai-tap',name:'Của tôi'},{type:'rename-tab',group:'training',topic:'bai-tap',tab:4,name:'Của tôi (sửa)'},{type:'place-tab',group:'training',topic:'bai-tap',tab:4,before:1},{type:'add-topic',group:'general',name:'Kho ảnh'},{type:'add-tab',group:'general',topic:'kho-anh',name:'2027'},{type:'delete-tab',group:'training',topic:'bai-tap',tab:4,to:{section:'general',topic:'kho-anh',subtopic:1}}];
 const theirs=from(groups,[{type:'add-tab',group:'training',topic:'bai-tap',name:'Người khác'},{type:'add-topic',group:'general',name:'Kho ảnh!'}]);
 const r=model.rebase(groups,theirs,mine);assert.deepEqual(r.failed,[]);assert.deepEqual(r.kept.map(k=>k.index),[0,1,2,3,4,5]);
 const tab=find(r.groups,'training','bai-tap');assert.deepEqual(tab[3].slice(4),['Người khác','Của tôi (sửa)']);assert.equal(tab[4].deletedTabs[4],undefined);assert.deepEqual(tab[4].deletedTabs[5],{section:'general',topic:'kho-anh-2',subtopic:1});
 assert.deepEqual(from(theirs,r.kept.map(k=>k.op)),r.groups);
});
test('replay drops only operations that no longer apply, including those depending on them',()=>{
 const mine=[{type:'add-tab',group:'training',topic:'bai-tap',name:'Trùng tên'},{type:'rename-tab',group:'training',topic:'bai-tap',tab:4,name:'X'},{type:'place-tab',group:'training',topic:'bai-tap',tab:1,before:4},{type:'rename-tab',group:'training',topic:'hoc-phan',tab:1,name:'Lịch sử I'}];
 const theirs=from(groups,[{type:'add-tab',group:'training',topic:'bai-tap',name:'Trùng tên'}]),r=model.rebase(groups,theirs,mine);
 assert.deepEqual(r.failed.map(f=>f.index),[0,1,2]);assert.deepEqual(r.kept.map(k=>k.index),[3]);assert.equal(find(r.groups,'training','bai-tap')[3][4],'Trùng tên');assert.equal(find(r.groups,'training','hoc-phan')[3][1],'Lịch sử I');
});
test('replay on an identical structure changes nothing',()=>{const r=model.rebase(groups,groups,added);assert.deepEqual(r.kept.map(k=>k.op),added);assert.deepEqual(r.groups,start)});
