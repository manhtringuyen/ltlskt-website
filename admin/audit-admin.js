'use strict';
/* Chỉ đọc: máy chủ không có chức năng sửa hoặc xóa nhật ký. */
window.initAuditManager=({cms,allowed,session})=>{
 const $=id=>document.getElementById(id);let entries=[],next=null,busy=false;
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 const status=(t,bad=false)=>{$('audit-status').textContent=t;$('audit-status').className='status'+(bad?' error':'')};
 const when=s=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'medium'}).format(new Date(s));
 const kind=a=>['publish','trash','restore','purge'].includes(a)?'post':String(a).split('-')[0];
 // Mỗi thay đổi gồm một bản ghi trước khi lưu và một bản ghi kết quả.
 function records(){const ends=new Map(entries.filter(e=>e.phase==='end').map(e=>[e.ref,e]));return entries.filter(e=>e.phase==='start').map(e=>({...e,end:ends.get(e.seq)}))}
 const result=r=>!r.end?'Chưa xác nhận kết quả':r.end.ok?'Đã lưu':'Không thành công: '+(r.end.error||'');
 const changeText=c=>c.field+': '+(c.before?'“'+c.before+'” → ':'')+(c.after?'“'+c.after+'”':'(trống)')+(c.size?' ('+c.size+')':'');
 function shown(){const q=$('audit-search').value.trim().toLowerCase(),k=$('audit-kind').value;return records().filter(r=>(!k||kind(r.action)===k)&&(!q||[r.actor?.email,r.title,r.object,...(r.parts||[]),...(r.changes||[]).map(changeText)].join(' ').toLowerCase().includes(q)))}
 function render(){
  const list=shown(),out=$('audit-rows');out.replaceChildren();
  for(const r of list){
   const tr=el('tr');const td=(name,...nodes)=>{const x=el('td');x.dataset.label=name;x.append(...nodes);tr.append(x)};
   td('Thời gian',el('span','',when(r.at)),el('small','muted','#'+r.seq));
   td('Người sửa',el('span','',r.actor?.email||''),el('small','muted',r.actor?.role==='admin'?'Admin':'Editor'));
   td('Đối tượng sửa đổi',el('strong','',r.title||r.action),el('span','',r.object||''));
   const box=el('div','audit-changes'),all=r.changes||[];const item=c=>{const p=el('div','audit-change');p.append(el('b','',c.field+(c.size?' ('+c.size+')':'')));if(c.before)p.append(el('del','',c.before));if(c.after)p.append(el('ins','',c.after));if(!c.before&&!c.after)p.append(el('span','muted','(trống)'));return p};
   box.append(...all.slice(0,2).map(item));if(all.length>2){const d=el('details');d.append(el('summary','','Xem thêm '+(r.changeCount-2)+' thay đổi'),...all.slice(2).map(item));if(r.changeCount>all.length)d.append(el('small','muted','Chi tiết đầy đủ trong commit.'));box.append(d)}if(!all.length)box.append(el('span','muted','—'));td('Nội dung thay đổi',box);
   const parts=el('ul','audit-parts');parts.append(...(r.parts||[]).map(p=>el('li','',p)));td('Phần bị tác động',parts);
   const res=[el('span',r.end?.ok?'audit-ok':'audit-bad',result(r))];if(/^[a-f0-9]{40}$/.test(r.end?.commit||'')){const a=el('a','','Xem trên GitHub ↗');a.href='https://github.com/manhtringuyen/ltlskt-website/commit/'+r.end.commit;a.target='_blank';a.rel='noopener noreferrer';res.push(a)}td('Kết quả',...res);
   out.append(tr);
  }
  if(!list.length){const tr=el('tr'),x=el('td','muted',entries.length?'Không có bản ghi phù hợp trong phần đã tải.':'Chưa có thay đổi nào được ghi.');x.colSpan=6;tr.append(x);out.append(tr)}
  $('audit-more').hidden=!next;
 }
 async function load(reset){
  if(busy||!allowed())return;busy=true;const key=session();status('Đang tải nhật ký…');
  try{const r=await cms('/audit/list',{limit:100,...(reset||!next?{}:{before:next})});if(session()!==key)return;entries=reset?r.entries:[...entries,...r.entries];next=r.next;render();status('Đã tải '+records().length+' thay đổi.')}catch(e){status(e.message,true)}finally{busy=false}
 }
 async function verify(){
  if(busy||!allowed())return;busy=true;status('Đang kiểm tra chuỗi nhật ký…');
  try{let from=1,r;do{r=await cms('/audit/verify',{from});from=r.next}while(r.ok&&from);status(r.ok?'Nhật ký toàn vẹn: '+r.total+' bản ghi, không có bản ghi bị sửa hoặc thiếu.':'CẢNH BÁO: nhật ký bị sửa hoặc thiếu tại bản ghi #'+r.at+'.',!r.ok)}catch(e){status(e.message,true)}finally{busy=false}
 }
 function exportCSV(){
  const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  const rows=[['Số','Thời gian','Người sửa','Vai trò','Thao tác','Đối tượng','Nội dung thay đổi','Phần bị tác động','Kết quả','Commit','Mã băm'],...shown().map(r=>[r.seq,when(r.at),r.actor?.email,r.actor?.role,r.title,r.object,(r.changes||[]).map(changeText).join('\n'),(r.parts||[]).join('; '),result(r),r.end?.commit||'',r.hash])];
  const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=url;a.download='nhat-ky-sua-doi.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 $('audit-refresh').onclick=()=>load(true);$('audit-more').onclick=()=>load(false);$('audit-verify').onclick=verify;$('audit-export').onclick=exportCSV;$('audit-search').oninput=render;$('audit-kind').onchange=render;
 return {open:()=>load(true),reset:()=>{entries=[];next=null;$('audit-rows').replaceChildren();$('audit-more').hidden=true;status('')}};
};
