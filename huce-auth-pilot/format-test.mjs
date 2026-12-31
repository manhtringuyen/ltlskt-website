import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderBody} from './cms.mjs';
test('preserves alignment and validated text colors only',()=>{
  const p={tag:'p',attrs:{class:'cms-text-justify cms-color-red bad',style:'position:fixed',onclick:'alert(1)'},children:[{tag:'span',attrs:{class:'cms-color-blue cms-text-right unknown'},children:['Kiến trúc']}]};
  assert.equal(renderBody([p],'2027/01/01/test/index.html'),'<p class="cms-text-justify cms-color-red"><span class="cms-color-blue">Kiến trúc</span></p>');
  for(const a of ['left','right','center','justify'])assert.match(renderBody([{tag:'p',attrs:{class:'cms-text-'+a},children:['text']}],'2027/01/01/test/index.html'),new RegExp('cms-text-'+a));
});
