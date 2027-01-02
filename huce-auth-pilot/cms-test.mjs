import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {cms,renderBody,updateLists} from './cms.mjs';
const repo=p=>read(new URL('../'+p,import.meta.url),'utf8');
const blobSHA=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0'+text).digest('hex');
const original=JSON.parse(repo('data/posts.json'));
const sample=original.find(x=>x.wpId);
function fixture(){let h='a'.repeat(40),writes=0;const files=new Map(),blobs=new Map();function put(path,text){const sha=blobSHA(text);files.set(path,{sha,text});blobs.set(sha,text)}
for(const p of ['data/posts.json','index.html','tin-tuc/index.html','data/wp-sync-config.json','data/wp-sync-state.json'])put(p,repo(p));
put('data/trash.json','{"items":[],"purged":[]}');put(sample.path,'<article class="body">Original</article>');
const g={head:async()=>h,file:async(p,head,optional)=>{assert.equal(head,h);if(!files.has(p)&&!optional)throw Object.assign(Error('missing'),{status:404});return files.get(p)||null},commit:async(head,entries)=>{assert.equal(head,h);for(const e of entries){if(e.sha===null)files.delete(e.path);else put(e.path,e.content??blobs.get(e.sha))}h=String(++writes).padStart(40,'0');return h}};
return {files,call:(route,data={},role='editor')=>cms(new Request('https://test.invalid',{method:'POST',body:JSON.stringify({expectedHead:h,...data})}),{},{role},'/cms/'+route,async()=>g),writes:()=>writes};
}
test('actual list layout and empty lists',()=>{const l=updateLists(repo('index.html'),repo('tin-tuc/index.html'),original);assert.equal((l.archive.match(/class="item"/g)||[]).length,original.length);assert.match(updateLists(l.home,l.archive,[]).archive,/0 bài viết/)});
test('editor trash, restore original, admin purge with tombstone',async()=>{const f=fixture();const orig=f.files.get(sample.path);let r=await f.call('trash',{path:sample.path});assert.equal(f.files.has(sample.path),false);assert.equal(r.posts.length,original.length-1);assert.equal(r.trash.items[0].blob,orig.sha);r=await f.call('restore',{path:sample.path});assert.equal(f.files.get(sample.path).sha,orig.sha);assert.equal(r.post.syncLocked,true);await f.call('trash',{path:sample.path});await assert.rejects(f.call('purge',{path:sample.path}),{status:403});r=await f.call('purge',{path:sample.path},'admin');assert.equal(r.trash.purged[0].wpId,sample.wpId);assert.equal(r.trash.items.length,0)});
test('permissions, stale head and path validation before writes',async()=>{const f=fixture();await assert.rejects(f.call('head',{},'visitor'),{status:403});await assert.rejects(f.call('sync',{enabled:false}),{status:403});await assert.rejects(f.call('trash',{path:sample.path,expectedHead:'b'.repeat(40)}),{status:409});await assert.rejects(f.call('trash',{path:'../index.html'}),{status:400});assert.equal(f.writes(),0)});
test('editor publication and escaped title on actual lists',async()=>{const f=fixture(),r=await f.call('publish',{post:{title:'Bài <thử>',date:'2026-12-31',category:'Thông báo'},nodes:[{tag:'p',children:['<script>']}],attachments:[]});assert.equal(r.posts.length,original.length+1);assert.match(f.files.get(r.post.path).text,/&lt;script&gt;/);assert.match(f.files.get('index.html').text,/Bài &lt;thử&gt;/);const s=await f.call('publish',{path:r.post.path,post:{...r.post,title:'Bài sửa'},nodes:['Nội dung sửa'],attachments:[]});assert.equal(s.post.path,r.post.path);assert.equal(s.posts.length,r.posts.length)});
test('reject unsafe body and iframe',()=>{assert.throws(()=>renderBody([{tag:'script',children:['bad']}],sample.path),{status:400});assert.throws(()=>renderBody([{tag:'a',attrs:{href:'javascript:alert(1)'},children:['bad']}],sample.path),{status:400});assert.throws(()=>renderBody([{tag:'iframe',attrs:{src:'https://example.org/x.pdf'},children:[]}],sample.path),{status:400})});


test('table and album formatting survives trusted renderer, without arbitrary classes',()=>{
 const path=sample.path, node=(tag,attrs={},children=[])=>({tag,attrs,children});
 const table=node('div',{class:'cms-table-wrap malicious'},[node('table',{class:'cms-table'},[node('tbody',{},[node('tr',{},[node('th',{colspan:'2',class:'cms-align-center cms-w-50 bad'},['Tiêu đề'])])])])]);
 const album=node('div',{class:'cms-album cms-feature cms-cols-3 malicious'},[node('figure',{},[node('a',{href:'https://manhtringuyen.github.io/ltlskt-website/assets/uploads/0123456789abcdef-test.webp'},[node('img',{src:'https://manhtringuyen.github.io/ltlskt-website/assets/uploads/0123456789abcdef-thumb.webp',alt:'Ảnh'},[])]),node('figcaption',{},[node('span',{class:'cms-caption'},['Chú thích']),node('small',{class:'cms-credit'},['Nguồn'])])])]);
 const result=renderBody([table,album],path);
 for(const part of ['cms-table-wrap','cms-table','cms-align-center cms-w-50','colspan="2"','cms-album cms-feature cms-cols-3','cms-credit','cms-caption','loading="lazy"','test.webp','thumb.webp'])assert.ok(result.includes(part),part);
 assert.ok(!result.includes('malicious'));assert.ok(!result.includes(' bad'));
 assert.throws(()=>renderBody([node('div',{class:'cms-album'},[node('a',{href:'javascript:alert(1)'},['bad'])])],path),{status:400});
});
test('Facebook publication only queues explicit new native articles',async()=>{
  const f=fixture(),r=await f.call('publish',{post:{title:'Bài Facebook',date:'2027-01-02',category:'Thông báo',facebookPublish:true},nodes:['Nội dung'],attachments:[]});
  assert.equal(r.post.facebookPublishRequested,true);
  assert.equal(r.post.source,'github');
  const s=await f.call('publish',{path:r.post.path,post:{...r.post,title:'Sửa bài',facebookPublish:false},nodes:['Sửa'],attachments:[]});
  assert.equal(s.post.facebookPublishRequested,true);
});
test('standalone image keeps only approved size and position classes, in articles and sections',()=>{
 const node=(tag,attrs={},children=[])=>({tag,attrs,children}),src='https://manhtringuyen.github.io/ltlskt-website/assets/uploads/0123456789abcdef-anh.webp';
 const figure=node('figure',{class:'cms-image cms-size-medium cms-place-right cms-size-huge is-selected'},[node('img',{src,alt:'Ảnh'}),node('figcaption',{},[node('span',{class:'cms-caption'},['Chú thích'])])]);
 for(const section of [false,true]){const out=renderBody([figure],sample.path,{section});assert.match(out,/<figure class="cms-image cms-size-medium cms-place-right"><img /);assert.match(out,/cms-caption/)}
 assert.ok(!renderBody([node('div',{class:'cms-image cms-size-full'},['x'])],sample.path).includes('cms-image'));
});
