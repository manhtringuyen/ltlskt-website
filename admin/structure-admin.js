'use strict';
window.initStructureManager=({cms,getHead,setHead,allowed,setBusy,canSave,onSaved,canStructure,canArrange=()=>false,autoCount=()=>0,editContent})=>{
 const $=id=>document.getElementById(id),model=window.LTLSKTStructure;
 // notes[k] mô tả ops[k] bằng lời; chỉ ops được gửi lên máy chủ.
 let base=null,groups=null,ops=[],notes=[],revision='',selected='general',loading=false,usage=null,endDrag=null;
 const status=(text,error=false)=>{$('structure-status').textContent=text;$('structure-status').className='status'+(error?' error':'')};
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 const button=(label,fn,disabled=false,aria='')=>{const b=el('button','secondary compact',label);b.type='button';b.disabled=disabled;b.onclick=fn;if(aria){b.setAttribute('aria-label',aria);b.title=aria}return b};
 const group=key=>groups.find(g=>g.key===key);
 const topic=(g,id)=>g.items.find(i=>i[0]===id);
 const arrange=()=>canStructure()&&canArrange();

 /* ---------- Thao tác ---------- */
 function act(op,note,focus){
  if(loading||!canStructure())return false;const full={group:selected,...op};
  try{groups=model.change(groups,full);ops.push(full);notes.push(note);status('Có thay đổi chưa công bố.');render(focus);return true}catch(e){status(e.message,true);return false}
 }
 function ask(type,id,tab,name=''){
  if(loading||!groups)return;const value=prompt(type.startsWith('rename')?'Tên mới':'Tên cần thêm',name);if(value===null)return;
  act({type,topic:id,tab,name:value},type.startsWith('rename')?'Đổi tên “'+name+'” thành “'+value.trim()+'”':'Thêm “'+value.trim()+'”');
 }
 function contentButton(g,i,j,name){return button('Nội dung',()=>editContent(g.key,i[0],j,g.title+' / '+i[1]+(i[3].length>1?' / '+name:'')),ops.length>0||loading,'Nội dung: '+name)}

 /* ---------- Sắp xếp: kéo thả (chuột, cảm ứng), phím mũi tên và nút lên/xuống dùng chung một thao tác ---------- */
 function shift(list,id,step){const at=list.indexOf(id),to=at+step;if(at<0||to<0||to>=list.length)return undefined;return step<0?list[to]:list[to+1]??null}
 function controls(scope,ids,id,name,place){
  const at=ids.indexOf(id),move=step=>{const before=shift(ids,id,step);if(before!==undefined)place(before,(step<0?'up:':'down:')+scope.dataset.scope+':'+id)};
  const up=button('↑',()=>move(-1),at<=0,'Đưa “'+name+'” lên'),down=button('↓',()=>move(1),at===ids.length-1,'Đưa “'+name+'” xuống');
  up.dataset.focus='up:'+scope.dataset.scope+':'+id;down.dataset.focus='down:'+scope.dataset.scope+':'+id;
  return {up,down,handle:dragHandle(scope,ids,id,name,place,move)};
 }
 function dragHandle(scope,ids,id,name,place,move){
  const h=el('button','structure-handle','⠿');h.type='button';h.title='Kéo để sắp xếp';h.setAttribute('aria-label','Sắp xếp “'+name+'”: kéo, hoặc dùng phím mũi tên lên/xuống');h.dataset.focus='handle:'+scope.dataset.scope+':'+id;h.disabled=ids.length<2;
  h.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();const before=shift(ids,id,e.key==='ArrowUp'?-1:1);if(before!==undefined)place(before,h.dataset.focus)}};
  h.onpointerdown=e=>{
   if(e.button!==0||!e.isPrimary||loading||endDrag)return;e.preventDefault();h.focus();
   const rows=ids.map(x=>[...scope.children].find(c=>c.dataset.drag===String(x))),own=rows[ids.indexOf(id)];
   let started=false,before,x=e.clientX,y=e.clientY,frame=0;const startY=y,startX=x;
   const ghost=el('div','structure-ghost',name),line=el('div','structure-drop-line');line.setAttribute('aria-hidden','true');
   const locate=()=>{
    ghost.style.transform='translate('+Math.round(x+14)+'px,'+Math.round(y+10)+'px)';
    const rest=rows.filter(r=>r!==own),next=rest.find(r=>{const b=r.getBoundingClientRect();return y<b.top+b.height/2});
    before=next?ids[rows.indexOf(next)]:null;
    const at=ids.indexOf(id),still=before===(ids[at+1]??null);line.classList.toggle('unchanged',still);
    if(next)scope.insertBefore(line,next);else rest.at(-1).after(line);
   };
   const scroll=()=>{const edge=70,d=y<edge?-Math.ceil((edge-y)/6):y>innerHeight-edge?Math.ceil((y-innerHeight+edge)/6):0;if(d){window.scrollBy(0,d);locate()}frame=requestAnimationFrame(scroll)};
   const onMove=m=>{if(m.pointerId!==e.pointerId)return;x=m.clientX;y=m.clientY;if(!started){if(Math.hypot(x-startX,y-startY)<5)return;started=true;own.classList.add('structure-dragging');document.body.classList.add('structure-sorting');document.body.append(ghost);if(scope.dataset.scope==='topics'){const top=own.getBoundingClientRect().top;scope.classList.add('structure-compact');window.scrollBy(0,own.getBoundingClientRect().top-top)}frame=requestAnimationFrame(scroll)}locate()};
   const finish=apply=>{
    endDrag=null;cancelAnimationFrame(frame);ghost.remove();line.remove();own.classList.remove('structure-dragging');if(scope.classList.contains('structure-compact')){scope.classList.remove('structure-compact');own.scrollIntoView({block:'nearest'})}document.body.classList.remove('structure-sorting');
    document.removeEventListener('pointermove',onMove);document.removeEventListener('pointerup',onUp);document.removeEventListener('pointercancel',onCancel);document.removeEventListener('keydown',onKey,true);window.removeEventListener('blur',onCancel);
    if(apply&&started&&before!==(ids[ids.indexOf(id)+1]??null))place(before,h.dataset.focus);
   };
   const onUp=m=>{if(m.pointerId===e.pointerId)finish(true)},onCancel=()=>finish(false),onKey=k=>{if(k.key==='Escape'){k.preventDefault();k.stopPropagation();finish(false)}};
   endDrag=onCancel;
   document.addEventListener('pointermove',onMove);document.addEventListener('pointerup',onUp);document.addEventListener('pointercancel',onCancel);document.addEventListener('keydown',onKey,true);window.addEventListener('blur',onCancel);
  };
  return h;
 }

 /* ---------- Xóa và lưu trữ ---------- */
 const dialog=$('structure-remove-dialog');let removing=null;
 const removeStatus=(text,error=false)=>{$('structure-remove-status').textContent=text;$('structure-remove-status').className='status'+(error?' error':'')};
 const nameOf=(i,j)=>j===undefined?i[1]:i[3][j];
 async function openRemove(g,i,j){
  if(loading||!arrange())return;loading=true;setBusy(true);render();status('Đang kiểm tra bài viết và nội dung liên kết…');
  try{usage||=await cms('/cms/structure-usage',{expectedHead:revision});status(ops.length?'Có thay đổi chưa công bố.':'')}catch(e){status(e.message,true);return}finally{loading=false;setBusy(false);render()}
  const sel={section:g.key,topic:i[0],...(j===undefined?{}:{subtopic:j})},posts=model.linkedPosts(groups,usage.posts,sel),pages=model.linkedContent(groups,usage.content,sel),auto=j===undefined?0:autoCount(g,i,j);
  removing={group:g.key,topic:i[0],tab:j,name:nameOf(i,j),posts:posts.length,needsTarget:posts.length+pages.length>0};
  $('structure-remove-title').textContent='Xóa “'+removing.name+'”';
  $('structure-remove-summary').replaceChildren(...[
   posts.length+' bài viết đang gắn với mục này',pages.length+' trang nội dung đã soạn',
   ...(auto?[auto+' bài tự hiển thị theo tên mục; các bài này vẫn còn ở “Tất cả”']:[])
  ].map(t=>el('li','',t)));
  const list=$('structure-remove-posts');list.hidden=!posts.length;list.open=false;
  list.querySelector('ul').replaceChildren(...posts.slice(0,50).map(p=>el('li','',p.title)),...(posts.length>50?[el('li','muted','và '+(posts.length-50)+' bài khác')]:[]));
  $('structure-remove-note').textContent=removing.needsTarget?'Chọn chuyển nội dung sang nơi khác hoặc lưu trữ. Không bài viết nào bị xóa, địa chỉ bài viết giữ nguyên.':'Mục này chưa có nội dung liên kết. Có thể khôi phục sau khi xóa.';
  fillTarget(model.defaultTarget(groups,g,i,j));
  dialog.querySelector('[name=structure-remove-mode][value=delete]').checked=true;syncMode();removeStatus('');dialog.showModal();
 }
 function options(select,list,value){select.replaceChildren(...list.map(([v,t])=>new Option(t,v)));if(list.some(x=>x[0]===String(value)))select.value=String(value)}
 function fillTarget(to){
  const ok=(g,i)=>model.canReceive(g,i)&&!(g.key===removing.group&&i[0]===removing.topic&&removing.tab===undefined);
  const gs=groups.filter(g=>g.items.some(i=>ok(g,i)));options($('structure-target-group'),gs.map(g=>[g.key,g.title]),to.section);
  const g=group($('structure-target-group').value);options($('structure-target-topic'),g.items.filter(i=>ok(g,i)).map(i=>[i[0],(i[4]?.parent?'Hướng: ':'')+i[1]]),to.topic);
  const i=topic(g,$('structure-target-topic').value);options($('structure-target-tab'),model.visibleTabs(i).filter(j=>!(g.key===removing.group&&i[0]===removing.topic&&j===removing.tab)).map(j=>[String(j),i[3][j]]),to.subtopic??0);
 }
 const target=()=>({section:$('structure-target-group').value,topic:$('structure-target-topic').value,subtopic:Number($('structure-target-tab').value)});
 const mode=()=>dialog.querySelector('[name=structure-remove-mode]:checked').value;
 function syncMode(){const del=mode()==='delete';$('structure-target').hidden=!del||!removing.needsTarget;$('structure-remove-confirm').textContent=del?'Xóa khỏi cấu trúc':'Lưu trữ'}
 $('structure-target-group').onchange=()=>fillTarget({section:$('structure-target-group').value});
 $('structure-target-topic').onchange=()=>fillTarget({section:$('structure-target-group').value,topic:$('structure-target-topic').value});
 for(const r of dialog.querySelectorAll('[name=structure-remove-mode]'))r.onchange=syncMode;
 $('structure-remove-cancel').onclick=()=>dialog.close();
 $('structure-remove-confirm').onclick=()=>{
  const r=removing,del=mode()==='delete',kind=r.tab===undefined?'topic':'tab',op={group:r.group,type:(del?'delete-':'archive-')+kind,topic:r.topic,tab:r.tab};
  let note='Lưu trữ “'+r.name+'”';
  if(del){note='Xóa “'+r.name+'”';if(r.needsTarget){const to=target();if(r.posts&&usage.contentOnly.includes([to.section,to.topic,to.subtopic].join('/'))){removeStatus('Trang nhận chỉ hiển thị nội dung soạn riêng, không có danh sách bài. Hãy chọn trang khác.',true);return}op.to=to;note+=', chuyển '+(r.posts?r.posts+' bài':'nội dung')+' sang “'+place(to)+'”'}}
  if(act(op,note))dialog.close();else removeStatus($('structure-status').textContent,true);
 };
 const place=to=>{const r=model.follow(groups,to),g=group(r.section),i=topic(g,r.topic);return [g.title,i[1],...(i[3].length>1?[i[3][r.subtopic]]:[])].join(' / ')};

 /* ---------- Hiển thị ---------- */
 function restoreFocus(key){if(!key)return;const all=[...document.querySelectorAll('#dashboard-structure [data-focus]')],b=all.find(x=>x.dataset.focus===key);if(b&&!b.disabled){b.focus();return}const other=key.replace(/^(up|down):/,m=>m==='up:'?'down:':'up:');all.find(x=>x.dataset.focus===other&&!x.disabled)?.focus()}
 const reorderNote=(name,before,label)=>'Chuyển “'+name+'” '+(before===null?'xuống cuối':'lên trước “'+label(before)+'”');
 function renderGroups(){
  const nav=$('structure-groups');nav.replaceChildren();nav.dataset.scope='groups';const ids=groups.map(g=>g.key);
  for(const g of groups){
   const row=el('div','structure-group-row');row.dataset.drag=g.key;const b=button(g.title,()=>{selected=g.key;render()});b.classList.toggle('selected',g.key===selected);b.setAttribute('aria-pressed',String(g.key===selected));row.append(b);
   if(arrange()){const c=controls(nav,ids,g.key,g.title,(before,focus)=>act({group:g.key,type:'place-group',before},reorderNote(g.title,before,k=>group(k).title),focus));row.prepend(c.handle);row.append(c.up,c.down)}
   nav.append(row);
  }
 }
 function topicRow(g,i,scope,ids){
  const hidden=i[4]?.hidden,row=el('div','structure-row'+(i[4]?.parent&&hidden?' structure-hidden':'')),title=el('div','structure-label'),own=model.ownTopic(g,i);
  title.append(el('strong','',i[1]),el('small','muted',[hidden?'Đang ẩn':i[0],...(own?[]:['mục hệ thống'])].join(' · ')));row.append(title);
  const actions=el('div','structure-actions');if(i[4]?.parent)actions.append(contentButton(g,i,0,i[1]));
  if(canStructure()){
   actions.append(button('Đổi tên',()=>ask('rename-topic',i[0],null,i[1]),false,'Đổi tên “'+i[1]+'”'));
   if(arrange()&&ids.includes(i[0])){const c=controls(scope,ids,i[0],i[1],(before,focus)=>act({type:'place-topic',topic:i[0],before},reorderNote(i[1],before,k=>topic(group(selected),k)[1]),focus));row.prepend(c.handle);actions.append(c.up,c.down)}
   actions.append(button(hidden?'Hiện':'Ẩn',()=>act({type:'toggle-topic',topic:i[0]},(hidden?'Hiện “':'Ẩn “')+i[1]+'”'),g.items[0]===i||model.protectedTopics.has(i[0]),(hidden?'Hiện “':'Ẩn “')+i[1]+'”'));
   if(arrange()&&own){const b=button('Xóa',()=>openRemove(g,i),false,'Xóa hoặc lưu trữ “'+i[1]+'”');b.classList.add('structure-delete');actions.append(b)}
  }
  row.append(actions);return row;
 }
 function renderTabs(g,i,children){
  const order=model.orderedTabs(i).filter(j=>model.activeTab(i,j)),fixed=model.fixedTabs(g,i),ids=fixed?[]:order.filter(j=>j>0);children.dataset.scope='tabs-'+i[0];
  for(const j of order){
   const hidden=i[4]?.hiddenTabs?.includes(j),name=i[3][j],r=el('div','structure-row'+(hidden?' structure-hidden':''));r.append(el('div','structure-label',name+(hidden?' (ẩn)':'')));
   const a=el('div','structure-actions');a.append(contentButton(g,i,j,name));
   if(canStructure()&&j>0&&!fixed){
    a.append(button('Đổi tên',()=>ask('rename-tab',i[0],j,name),false,'Đổi tên “'+name+'”'));
    if(arrange()){r.dataset.drag=String(j);const c=controls(children,ids,j,name,(before,focus)=>act({type:'place-tab',topic:i[0],tab:j,before},reorderNote(name,before,k=>i[3][k]),focus));r.prepend(c.handle);a.append(c.up,c.down)}
    a.append(button(hidden?'Hiện':'Ẩn',()=>act({type:'toggle-tab',topic:i[0],tab:j},(hidden?'Hiện “':'Ẩn “')+name+'”'),false,(hidden?'Hiện “':'Ẩn “')+name+'”'));
    if(arrange()&&model.ownTab(g,i,j)){const b=button('Xóa',()=>openRemove(g,i,j),false,'Xóa hoặc lưu trữ “'+name+'”');b.classList.add('structure-delete');a.append(b)}
   }
   r.append(a);children.append(r);
  }
  if(canStructure()&&!fixed)children.append(button(i[0]==='hoc-phan'?'+ Thêm học phần':'+ Thêm chủ đề',()=>ask('add-tab',i[0])));
 }
 function renderArchive(g,tree){
  const rows=[];const add=(name,to,op)=>{const r=el('div','structure-row'),l=el('div','structure-label');l.append(el('strong','',name),el('small','muted',to?'Đã xóa · chuyển tới '+place(to):'Đã lưu trữ · ẩn khỏi menu, bài viết và liên kết cũ vẫn mở được'));r.append(l);if(arrange())r.append(button('Khôi phục',()=>act(op,'Khôi phục “'+name+'”'),false,'Khôi phục “'+name+'”'));rows.push(r)};
  for(const i of g.items){
   if(!model.activeTopic(i)){add(i[1],i[4].deleted,{type:'restore-topic',topic:i[0]});continue}
   i[3].forEach((name,j)=>{if(!model.activeTab(i,j))add(i[1]+' / '+name,model.tabDeleted(i,j),{type:'restore-tab',topic:i[0],tab:j})});
  }
  if(rows.length){const box=el('details','structure-archive');box.append(el('summary','','Đã lưu trữ và đã xóa ('+rows.length+')'),...rows);box.open=archiveOpen;box.ontoggle=()=>{archiveOpen=box.open};tree.append(box)}
 }
 let archiveOpen=false;
 function renderPreview(g){
  const menu=el('div','structure-preview-menu');menu.setAttribute('aria-label','Thứ tự menu chính');for(const x of groups)menu.append(el('span',x===g?'current':'',x.title));
  $('structure-preview').replaceChildren(menu,...model.visibleItems(g).map(i=>{const block=el('div','structure-preview-group');block.append(el('strong','',i[1]));const names=i[0]==='huong-nghien-cuu'?model.directions(g).map(d=>d[1]):model.visibleTabs(i).map(j=>i[3][j]);block.append(el('small','muted',names.join(' · ')));return block}));
  const box=$('structure-changes');box.hidden=!notes.length;box.querySelector('ol').replaceChildren(...notes.map(n=>el('li','',n)));
 }
 function render(focus){
  endDrag?.();
  const nav=$('structure-groups'),tree=$('structure-tree');tree.replaceChildren();nav.inert=tree.inert=loading;$('structure-add').hidden=!canStructure();$('structure-add').disabled=loading||!groups;$('structure-reload').disabled=loading;
  $('structure-save').disabled=$('structure-undo').disabled=$('structure-reset').disabled=!ops.length||loading;
  $('structure-save').hidden=$('structure-undo').hidden=$('structure-reset').hidden=!canStructure();$('structure-help').hidden=!arrange();
  if(!groups){nav.replaceChildren();$('structure-preview').replaceChildren();$('structure-changes').hidden=true;return}
  renderGroups();
  const g=group(selected);$('structure-group-title').textContent=g.title;tree.dataset.scope='topics';
  const ids=g.items.filter((i,n)=>n>0&&!i[4]?.parent&&model.activeTopic(i)).map(i=>i[0]);
  for(const i of g.items){
   if(i[4]?.parent||!model.activeTopic(i))continue;
   const section=el('section','structure-branch'+(i[4]?.hidden?' structure-hidden':''));if(ids.includes(i[0]))section.dataset.drag=i[0];section.append(topicRow(g,i,tree,ids));
   const children=el('div','structure-children');
   if(i[0]==='huong-nghien-cuu'&&g.key==='research'){
    children.dataset.scope='directions';children.append(contentButton(g,i,0,i[3][0]));const dirs=g.items.filter(x=>x[4]?.parent===i[0]&&model.activeTopic(x)),dirIds=dirs.map(d=>d[0]);
    for(const d of dirs){const r=topicRow(g,d,children,dirIds);r.dataset.drag=d[0];children.append(r)}
    if(canStructure())children.append(button('+ Thêm hướng nghiên cứu',()=>ask('add-direction',i[0])));
   } else renderTabs(g,i,children);
   section.append(children);tree.append(section);
  }
  renderArchive(g,tree);renderPreview(g);restoreFocus(focus);
 }

 /* ---------- Tải, hoàn tác, khôi phục, công bố ---------- */
 const clear=()=>{ops=[];notes=[]};
 async function open(){if(!allowed()||loading||ops.length)return;loading=true;setBusy(true);status('Đang tải cấu trúc…');try{const h=await getHead();const r=await cms(canStructure()?'/cms/structure-read':'/cms/section-list',{expectedHead:h});revision=r.head;usage=null;base=r.groups;groups=model.clone(base);status(canStructure()&&!canArrange()?'Máy chủ chưa hỗ trợ sắp xếp và xóa. Đăng nhập lại sau khi Worker được triển khai.':'Đã tải cấu trúc đang công bố.');}catch(e){status(e.message,true)}finally{loading=false;setBusy(false);render()}}
 $('structure-add').onclick=()=>ask('add-topic');
 $('structure-undo').onclick=()=>{const last=notes.at(-1);ops.pop();notes.pop();groups=ops.reduce(model.change,model.clone(base));render();status('Đã hoàn tác: '+last+(ops.length?'. Còn thay đổi chưa công bố.':'.'))};
 $('structure-reset').onclick=()=>{if(confirm('Bỏ tất cả thay đổi cấu trúc chưa công bố?')){clear();groups=model.clone(base);render();status('Đã khôi phục bản đang công bố.')}};
 $('structure-reload').onclick=()=>{if(!ops.length||confirm('Bỏ thay đổi chưa công bố và tải lại cấu trúc?')){clear();open()}};
 $('structure-save').onclick=async()=>{if(!allowed()||!ops.length||!canSave()||!confirm('Công bố '+ops.length+' thay đổi cấu trúc lên website?\n\n'+notes.slice(0,12).map(n=>'• '+n).join('\n')+(notes.length>12?'\n• …':'')+'\n\nCác liên kết cũ được giữ nguyên.'))return;loading=true;setBusy(true);render();status('Đang công bố cấu trúc…');try{const r=await cms('/cms/structure-save',{expectedHead:revision,ops});revision=r.head;usage=null;base=r.groups;groups=model.clone(base);clear();setHead(r.head);await onSaved(model.clone(r.groups),r.head);status('Đã lưu lên GitHub. Website công khai sẽ cập nhật sau khi GitHub Pages triển khai.')}catch(e){status(e.message,true)}finally{loading=false;setBusy(false);render()}};
 return {open,dirty:()=>ops.length>0,reset:()=>{if(dialog.open)dialog.close();base=null;groups=null;usage=null;clear();revision='';render()}};
};
