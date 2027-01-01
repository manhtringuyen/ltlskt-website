'use strict';
window.initFacultyManager=function({cms,allowed,supported,getHead,setHead,setBusy,getPosts}){
const $=id=>document.getElementById('faculty-'+id),dialog=$('dialog');
const types={publication:'Công bố khoa học',research:'Hướng nghiên cứu',project:'Đề tài / dự án',teaching:'Giảng dạy',activity:'Hoạt động chuyên môn',other:'Bài viết liên quan'};
const roles={author:'Tác giả',coauthor:'Đồng tác giả',lead:'Chủ nhiệm',member:'Thành viên',advisor:'Hướng dẫn',participant:'Tham gia',related:'Liên quan'};
const fields=['name','title','position','kind','photo','email','bio','education','teaching','researchInterests','professional','cv'],lists=['education','teaching','researchInterests','professional'];
let data=null,current='',changed=false,working=false;
const status=(s,error=false)=>{$('status').textContent=s;$('status').className='status'+(error?' error':'')};
const option=(labels)=>Object.entries(labels).map(([v,l])=>new Option(l,v));$('type').replaceChildren(...option(types));$('role').replaceChildren(...option(roles));
const get=()=>data?.profiles.find(p=>p.id===current);
function fill(){const p=get();if(!p)return;for(const k of fields)$(k).value=lists.includes(k)?(p[k]||[]).join('\n'):p[k]||'';renderRelations()}
function selector(){ $('select').replaceChildren(...data.profiles.map(p=>new Option(p.name,p.id)));$('select').value=current;fill()}
function renderRelations(){const box=$('relations');box.replaceChildren();const posts=new Map(getPosts().map(p=>[p.path,p]));for(const r of data.relations.filter(r=>r.facultyId===current)){const row=document.createElement('div');row.className='faculty-relation';const label=document.createElement('span');label.textContent=(posts.get(r.path)?.title||'Bài không còn công khai: '+r.path)+' — '+types[r.type]+' · '+roles[r.role];const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Xóa';b.onclick=()=>{data.relations=data.relations.filter(x=>x!==r);changed=true;renderRelations()};row.append(label,b);box.append(row)}}
const norm=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
function search(){const q=norm($('query').value.trim());$('post').replaceChildren(new Option('Chọn bài viết',''));if(!q)return;for(const p of getPosts().filter(p=>norm(p.title+' '+p.date).includes(q)).slice(0,80))$('post').add(new Option(p.date+' · '+p.title,p.path))}
$('query').oninput=search;
$('select').onchange=()=>{current=$('select').value;fill()};
for(const k of fields)$(k).oninput=()=>{const p=get();if(!p)return;p[k]=lists.includes(k)?$(k).value.split('\n').map(s=>s.trim()).filter(Boolean):$(k).value;if(k==='name')$('select').selectedOptions[0].textContent=p.name;changed=true};
$('new').onclick=()=>{const name=prompt('Họ và tên giảng viên mới');if(!name?.trim())return;let id=norm(name).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');if(!id)return;if(data.profiles.some(p=>p.id===id)){status('Mã giảng viên đã tồn tại.',true);return}const p={id,name:name.trim(),kind:'staff'};for(const k of fields)if(!(k in p))p[k]=lists.includes(k)?[]:'';data.profiles.push(p);current=id;changed=true;selector()};
$('add').onclick=()=>{const path=$('post').value,type=$('type').value,role=$('role').value;if(!path||!get()){status('Chọn bài viết và giảng viên trước.',true);return}const r={facultyId:current,path,type,role};if(data.relations.some(x=>Object.keys(r).every(k=>x[k]===r[k]))){status('Liên kết đã tồn tại.',true);return}data.relations.push(r);changed=true;renderRelations();status('Đã thêm liên kết vào bản đang chỉnh sửa.')};
function workingState(v){working=v;setBusy(v);for(const n of dialog.querySelectorAll('input,button,textarea,select'))n.disabled=v}
$('open').onclick=async()=>{if(!allowed()||working)return;if(!supported()){alert('Quản lý hồ sơ cần Worker CMS phiên bản faculty-v1. Chức năng xem hồ sơ trên website vẫn hoạt động.');return}if(changed&&!confirm('Bỏ thay đổi hồ sơ chưa lưu?'))return;data=null;workingState(true);dialog.showModal();status('Đang tải hồ sơ…');try{const r=await cms('/cms/faculty-read',{expectedHead:getHead()});data=r.data;current=data.profiles[0]?.id||'';changed=false;selector();search();status('')}catch(e){status(e.message,true)}finally{workingState(false);if(!data)for(const n of dialog.querySelectorAll('input,textarea,select,button:not(#faculty-close)'))n.disabled=true}};
$('save').onclick=async()=>{if(!allowed()||working||!data)return;workingState(true);status('Đang lưu…');try{const r=await cms('/cms/faculty-save',{expectedHead:getHead(),data});setHead(r.head);data=r.data;changed=false;selector();status('Đã lưu. Website sẽ cập nhật khi GitHub Pages phát hành.')}catch(e){status(e.message,true)}finally{workingState(false)}};
function close(){if(working)return;if(changed&&!confirm('Bỏ thay đổi hồ sơ chưa lưu?'))return;changed=false;dialog.close()}
$('close').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close()});return {dirty:()=>changed};
};
