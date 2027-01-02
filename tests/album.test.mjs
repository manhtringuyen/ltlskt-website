import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const window={};
vm.runInNewContext(fs.readFileSync(new URL('../assets/album.js',import.meta.url),'utf8'),{window,document:{currentScript:null,querySelector:()=>null,querySelectorAll:()=>[]},WeakMap,WeakSet});
const {rows}=window.LTLSKTAlbum,heights=(r,c,f)=>rows(r,c,f).map((x,i)=>x.share/r[i]),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b);
test('images in one album row share one height and fill the width',()=>{
  const r=[1.5,0.75,1.33],h=heights(r,3);near(h[0],h[1]);near(h[1],h[2]);near(rows(r,3).reduce((n,x)=>n+x.share,0),1);
});
test('an incomplete last row is not enlarged beyond the rows above',()=>{
  const r=[1.5,1.5,1.5,1.5],h=heights(r,3);near(h[3],h[0]);assert.ok(heights([1.5,1.5,1.5,0.7],3)[3]<=h[0]+1e-9);
});
test('panoramas and the lead image of a feature album take a whole row',()=>{
  near(rows([1.5,4.7,1.5,1.5],3)[1].share,1);near(rows([1.5,1.5,1.5],3,true)[0].share,1);
});
test('two images in a three column album fill the row',()=>{near(rows([1,2],3).reduce((n,x)=>n+x.share,0),1)});
