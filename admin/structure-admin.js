'use strict';
window.initStructureManager=({cms,getHead,setHead,allowed,setBusy,canSave,onSaved,canStructure,editContent})=>{
 const $=id=>document.getElementById(id),model=window.LTLSKTStructure;
 let base=null,groups=null,ops=[],revision='',selected='general',loading=false;
 const status=(text,error=false)=>{$('structure-status').textContent=text;$('structure-status').className='status'+(error?' error':'')};
 const button=(label,fn,disabled=false)=>{const b=document.createElement('button');b.type='button';b.className='secondary compact';b.textContent=label;b.disabled=disabled;b.onclick=fn;return b};
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 function act(op){if(loading||!canStructure())return;try{groups=model.change(groups,{group:selected,...op});ops.push({group:selected,...op});status('Có thay đổi chưa công bố.');render()}catch(e){status(e.message,true)}}
 function ask(type,topic,tab,name=''){if(loading||!groups)return;const value=prompt(type.startsWith('rename')?'Tên mới':'Tên cần thêm',name);if(value!==null)act({type,topic,tab,name:value})}
 function contentButton(g,i,j,name){return button('Nội dung',()=>editContent(g.key,i[0],j,g.title+' / '+i[1]+(i[3].length>1?' / '+name:'')),ops.length>0||loading)}
 function render(){
  const nav=$('structure-groups'),tree=$('structure-tree');nav.replaceChildren();tree.replaceChildren();nav.inert=tree.inert=loading;$('structure-add').hidden=!canStructure();$('structure-add').disabled=loading||!groups;$('structure-reload').disabled=loading;
  $('structure-save').disabled=!ops.length||loading;$('structure-undo').disabled=!ops.length||loading;$('structure-reset').disabled=!ops.length||loading;
  $('structure-save').hidden=$('structure-undo').hidden=$('structure-reset').hidden=!canStructure();
  if(!groups){$('structure-preview').replaceChildren();return;}
  for(const g of groups){const b=button(g.title,()=>{selected=g.key;render()});b.classList.toggle('selected',g.key===selected);nav.append(b)}
  const g=groups.find(g=>g.key===selected);$('structure-group-title').textContent=g.title;
  for(const [index,i] of g.items.entries()){
   if(i[4]?.parent)continue;
   const hidden=i[4]?.hidden,section=el('section','structure-branch'+(hidden?' structure-hidden':''));
   const row=el('div','structure-row');const title=el('div','structure-label');title.append(el('strong','',i[1]),el('small','muted',hidden?'Đang ẩn':i[0]));row.append(title);
   const actions=el('div','structure-actions');if(canStructure())actions.append(button('Đổi tên',()=>ask('rename-topic',i[0],null,i[1])),button('↑',()=>act({type:'move-topic',topic:i[0],step:-1}),index<=1),button('↓',()=>act({type:'move-topic',topic:i[0],step:1}),index===0||!g.items.slice(index+1).some(x=>!x[4]?.parent)),button(hidden?'Hiện':'Ẩn',()=>act({type:'toggle-topic',topic:i[0]}),index===0||model.protectedTopics.has(i[0])));row.append(actions);section.append(row);
   const children=el('div','structure-children');
   if(i[0]==='huong-nghien-cuu'&&g.key==='research'){
    const dirs=g.items.filter(x=>x[4]?.parent===i[0]);dirs.forEach((d,k)=>{
     const r=el('div','structure-row'+(d[4]?.hidden?' structure-hidden':''));r.append(el('div','structure-label',d[1]+(d[4]?.hidden?' (ẩn)':'')));
     const a=el('div','structure-actions');a.append(contentButton(g,d,0,d[1]));if(canStructure())a.append(button('Đổi tên',()=>ask('rename-topic',d[0],null,d[1])),button('↑',()=>act({type:'move-topic',topic:d[0],step:-1}),!k),button('↓',()=>act({type:'move-topic',topic:d[0],step:1}),k===dirs.length-1),button(d[4]?.hidden?'Hiện':'Ẩn',()=>act({type:'toggle-topic',topic:d[0]})));r.append(a);children.append(r);
    });children.prepend(contentButton(g,i,0,i[3][0]));if(canStructure())children.append(button('+ Thêm hướng nghiên cứu',()=>ask('add-direction',i[0])));
   } else{
    const order=model.orderedTabs(i);order.forEach((j,k)=>{
     const r=el('div','structure-row'+(i[4]?.hiddenTabs?.includes(j)?' structure-hidden':''));r.append(el('div','structure-label',i[3][j]+(i[4]?.hiddenTabs?.includes(j)?' (ẩn)':'')));
     const a=el('div','structure-actions');a.append(contentButton(g,i,j,i[3][j]));if(canStructure()&&j>0&&!model.fixedTabs(g,i)){a.append(button('Đổi tên',()=>ask('rename-tab',i[0],j,i[3][j])),button('↑',()=>act({type:'move-tab',topic:i[0],tab:j,step:-1}),k<=1),button('↓',()=>act({type:'move-tab',topic:i[0],tab:j,step:1}),k===order.length-1),button(i[4]?.hiddenTabs?.includes(j)?'Hiện':'Ẩn',()=>act({type:'toggle-tab',topic:i[0],tab:j})));}r.append(a);children.append(r);
    });if(canStructure()&&!model.fixedTabs(g,i))children.append(button(i[0]==='hoc-phan'?'+ Thêm học phần':'+ Thêm chủ đề',()=>ask('add-tab',i[0])));
   }
   section.append(children);tree.append(section);
  }
  $('structure-preview').replaceChildren(...model.visibleItems(g).map(i=>{const block=el('div','structure-preview-group');block.append(el('strong','',i[1]));const names=i[0]==='huong-nghien-cuu'?model.directions(g).map(d=>d[1]):model.visibleTabs(i).map(j=>i[3][j]);block.append(el('small','muted',names.join(' · ')));return block}));
 }
 async function open(){if(!allowed()||loading||ops.length)return;loading=true;setBusy(true);status('Đang tải cấu trúc…');try{const h=await getHead();const r=await cms(canStructure()?'/cms/structure-read':'/cms/section-list',{expectedHead:h});revision=r.head;base=r.groups;groups=model.clone(base);status('Đã tải cấu trúc đang công bố.');}catch(e){status(e.message,true)}finally{loading=false;setBusy(false);render()}}
 $('structure-add').onclick=()=>ask('add-topic');
 $('structure-undo').onclick=()=>{ops.pop();groups=ops.reduce(model.change,model.clone(base));render();status(ops.length?'Có thay đổi chưa công bố.':'Đã hoàn tác.')};
 $('structure-reset').onclick=()=>{if(confirm('Bỏ tất cả thay đổi cấu trúc chưa công bố?')){ops=[];groups=model.clone(base);render();status('Đã khôi phục bản đang công bố.')}};
 $('structure-reload').onclick=()=>{if(!ops.length||confirm('Bỏ thay đổi chưa công bố và tải lại cấu trúc?')){ops=[];open()}};
 $('structure-save').onclick=async()=>{if(!allowed()||!ops.length||!canSave()||!confirm('Công bố cấu trúc mới lên website? Các liên kết cũ được giữ nguyên.'))return;loading=true;setBusy(true);render();status('Đang công bố cấu trúc…');try{const r=await cms('/cms/structure-save',{expectedHead:revision,ops});revision=r.head;base=r.groups;groups=model.clone(base);ops=[];setHead(r.head);await onSaved(r.groups,r.head);status('Đã lưu lên GitHub. Website công khai sẽ cập nhật sau khi GitHub Pages triển khai.')}catch(e){status(e.message,true)}finally{loading=false;setBusy(false);render()}};
 return {open,dirty:()=>ops.length>0,reset:()=>{base=null;groups=null;ops=[];revision='';render()}};
};

