import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyURL,rewriteLegacyHTML} from './legacy.mjs';
import {renderBody} from './cms.mjs';
import map from '../data/legacy-upload-map.json' with {type:'json'};
const image=Object.keys(map).find(k=>map[k]==='ltlskt-media-01'), pdf=Object.keys(map).find(k=>map[k]==='ltlskt-documents'&&k.endsWith('.pdf'));
const root='https://manhtringuyen.github.io/', old=root+'ltlskt-website/assets/uploads/';
test('all 2410 migrated paths resolve to the exact destination',()=>{
  assert.equal(Object.keys(map).length,2410);
  for(const [name,repo] of Object.entries(map))assert.equal(legacyURL(old+name),root+repo+'/assets/uploads/'+encodeURIComponent(name));
});
test('redirect retains query and fragment and refuses other origins/unknown names',()=>{
  assert.equal(legacyURL(old+pdf+'?v=1#page=2'),root+'ltlskt-documents/assets/uploads/'+pdf+'?v=1#page=2');
  for(const url of ['https://example.com/ltlskt-website/assets/uploads/'+image,old+'unknown.jpg',old+'__proto__',root+'ltlskt-media-01/assets/uploads/'+image])assert.equal(legacyURL(url),url);
});
test('legacy content and old section revisions are normalized without touching new pending uploads',()=>{
  const src='<img src="../../../../assets/uploads/'+image+'"><a href="/ltlskt-website/assets/uploads/'+pdf+'#page=2">Tài liệu</a><img src="assets/uploads/new-image.jpg">';
  const s=rewriteLegacyHTML(src);
  assert(s.includes(root+'ltlskt-media-01/assets/uploads/'+image));assert(s.includes(root+'ltlskt-documents/assets/uploads/'+pdf+'#page=2'));assert(s.includes('src="assets/uploads/new-image.jpg"'));
  assert.equal(rewriteLegacyHTML(s),s);
  const body=renderBody([{tag:'img',attrs:{src:old+image,alt:''},children:[]}],'2026/12/31/test/index.html');
  assert(body.includes(root+'ltlskt-media-01/assets/uploads/'+image));
});
