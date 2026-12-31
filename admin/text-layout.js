'use strict';
// Apply formatting to complete selected paragraphs without relying on browser-generated inline styles.
window.alignEditorSelection=function(editor,selection,align){
  if(!['left','center','right','justify'].includes(align)||!selection?.rangeCount)return 0;
  let range=selection.getRangeAt(0);if(!editor.contains(range.startContainer)||!editor.contains(range.endContainer))return 0;
  const doc=editor.ownerDocument, blockSelector='p,div,h1,h2,h3,h4,li,blockquote,td,th';
  const element=n=>n?.nodeType===1?n:n?.parentElement;
  const editable=n=>{const e=element(n);return !!e&&editor.contains(e)&&!e.closest('[contenteditable="false"]')};
  const nearest=n=>{const e=element(n);if(!editable(n))return null;const b=e.closest(blockSelector);return b&&b!==editor&&editor.contains(b)?b:null};
  const rootBlock=n=>n.nodeType===1&&(n.matches('p,div,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,table,figure,hr,section,article')||n.matches('[contenteditable="false"]'));
  const collapsed=range.collapsed,start=doc.createElement('span'),end=collapsed?null:doc.createElement('span');
  // Mark exact boundaries while wrapping naked first-line text (contenteditable often
  // leaves the first paragraph directly under editor, with no block to format).
  if(end){const r=range.cloneRange();r.collapse(false);r.insertNode(end)}
  {const r=range.cloneRange();r.collapse(true);r.insertNode(start)}
  const marked=doc.createRange();marked.setStartAfter(start);if(end)marked.setEndBefore(end);else marked.collapse(true);
  const groups=[];let group=[];
  for(const n of [...editor.childNodes]){if(rootBlock(n)){if(group.length)groups.push(group);group=[];}else group.push(n)}
  if(group.length)groups.push(group);
  for(const nodes of groups){
    if(!nodes.some(n=>n===start||n===end||n.nodeType===1&&(n.contains(start)||end&&n.contains(end))||!collapsed&&marked.intersectsNode(n)))continue;
    const div=doc.createElement('div');editor.insertBefore(div,nodes[0]);nodes.forEach(n=>div.append(n));
    if(!div.textContent.trim()&&!div.querySelector('br,img,iframe'))div.append(doc.createElement('br'));
  }
  range=doc.createRange();range.setStartAfter(start);if(end)range.setEndBefore(end);else range.collapse(true);
  const blocks=new Set();const add=n=>{const b=nearest(n);if(b)blocks.add(b)};
  if(collapsed)add(start);
  else{
    const walker=doc.createTreeWalker(editor,NodeFilter.SHOW_TEXT);let n;
    while((n=walker.nextNode())){
      if(!n.nodeValue.length||!editable(n)||!range.intersectsNode(n))continue;
      const a=range.startContainer===n?range.startOffset:0,b=range.endContainer===n?range.endOffset:n.length;
      if(b>a)add(n);
    }
    for(const node of editor.querySelectorAll(blockSelector)){if(editable(node)&&!node.textContent.trim()&&!node.querySelector(blockSelector)&&range.intersectsNode(node))add(node)}
    if(!blocks.size){add(start);if(end)add(end)}
  }
  for(const b of blocks){
    for(const c of [...b.classList])if(/^cms-text-(left|center|right|justify)$/.test(c)||/^cms-align-(left|center|right)$/.test(c))b.classList.remove(c);
    b.removeAttribute('align');b.style.removeProperty('text-align');b.classList.add('cms-text-'+align);
  }
  // The live range adjusts automatically when markers are removed.
  start.remove();end?.remove();selection.removeAllRanges();selection.addRange(range);
  return blocks.size;
};
