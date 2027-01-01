'use strict';
(() => {
const clone=x=>JSON.parse(JSON.stringify(x));
const die=m=>{throw new Error(m)};
const protectedTopics=new Set(['gioi-thieu','doi-ngu','tong-quan','thong-tin-hoc-tap','hoc-phan','huong-nghien-cuu','all','tai-lieu']);
const fixedTabs=(g,i)=>g.key==='architecture'||['gioi-thieu','doi-ngu','tong-quan','tai-lieu','huong-nghien-cuu'].includes(i[0]);
const label=s=>{if(typeof s!=='string'||!s.trim()||s.trim().length>120||/[\x00-\x1f<>]/.test(s))die('Tên cần từ 1–120 ký tự, không chứa ký tự điều khiển.');return s.trim()};
const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,65).replace(/-+$/,'')||'muc';
const meta=i=>i[4]||(i[4]={});
const orderedTabs=i=>{const ids=i[3].map((_,j)=>j),order=i[4]?.order||[];return [...order.filter(j=>ids.includes(j)),...ids.filter(j=>!order.includes(j))]};
const visibleTabs=(i,current=-1)=>orderedTabs(i).filter(j=>j===current||!i[4]?.hiddenTabs?.includes(j));
const visibleItems=(g,current='')=>g.items.filter(i=>i[0]===current||(!i[4]?.hidden&&!i[4]?.parent));
const directions=g=>g.items.filter(i=>i[4]?.parent==='huong-nghien-cuu'&&!i[4]?.hidden);
const assignableItems=(g,current='')=>g.items.filter(i=>i[0]!=='tong-quan'&&(i[0]===current||!i[4]?.hidden));
const courseTitles=groups=>groups.find(g=>g.key==='training').items.find(i=>i[0]==='hoc-phan');
const courseList=groups=>{const i=courseTitles(groups),legacy=['lich-su-1','lich-su-2','ly-thuyet','dien-hoa','ve-ghi'];return i[3].slice(1).map((name,j)=>[legacy[j]||'hoc-phan-'+(j+1),name])};
function change(groups,op){
 if(!op||typeof op!=='object')die('Thao tác không hợp lệ.');
 const out=clone(groups),g=out.find(x=>x.key===op.group);if(!g)die('Không tìm thấy chuyên mục.');
 const i=g.items.find(x=>x[0]===op.topic),type=op.type;
 if(type==='add-topic'||type==='add-direction'){
  if(type==='add-direction'&&g.key!=='research')die('Hướng nghiên cứu thuộc Nghiên cứu khoa học.');
  if(g.items.length>=100)die('Đã đạt giới hạn nhóm nội dung.');
  const name=label(op.name);if(g.items.some(x=>x[1].toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');
  const base=(type==='add-direction'?'huong-':'')+slug(name);let id=base,n=2;while(g.items.some(x=>x[0]===id)||['sinh-vien','hoat-dong','tin-tuc'].includes(id))id=base+'-'+n++;
  g.items.push([id,name,'',['Tất cả'],type==='add-direction'?{parent:'huong-nghien-cuu'}:{}]);return out;
 }
 if(!i)die('Không tìm thấy nhóm nội dung.');
 if(type==='rename-topic'){const name=label(op.name);if(g.items.some(x=>x!==i&&x[1].toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');i[1]=name;return out}
 if(type==='toggle-topic'){if(protectedTopics.has(i[0])||g.items[0]===i)die('Mục hệ thống không thể ẩn.');meta(i).hidden=!i[4]?.hidden;return out}
 if(type==='move-topic'){
  const pos=g.items.indexOf(i),step=op.step;if(![-1,1].includes(step))die('Thứ tự không hợp lệ.');
  const same=g.items.filter(x=>Boolean(x[4]?.parent)===Boolean(i[4]?.parent));const target=same[same.indexOf(i)+step];if(!target||(!i[4]?.parent&&(g.items[0]===i||g.items[0]===target)))die('Không thể đổi vị trí này.');
  const j=g.items.indexOf(target);[g.items[pos],g.items[j]]=[g.items[j],g.items[pos]];return out;
 }
 if(fixedTabs(g,i))die('Các tab hệ thống được giữ cố định.');
 if(type==='add-tab'){
  if(i[3].length>=100)die('Đã đạt giới hạn chủ đề.');
  const name=label(op.name);if(i[3].some(x=>x.toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');
  i[3].push(name);return out;
 }
 const j=op.tab;if(!Number.isInteger(j)||j<=0||j>=i[3].length)die('Không thể chỉnh tab mặc định.');
 if(type==='rename-tab'){const name=label(op.name);if(i[3].some((x,k)=>k!==j&&x.toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');const m=meta(i);m.originalLabels||={};m.originalLabels[j]??=i[3][j];i[3][j]=name;return out}
 if(type==='toggle-tab'){const m=meta(i);m.hiddenTabs||=[];m.hiddenTabs=m.hiddenTabs.includes(j)?m.hiddenTabs.filter(k=>k!==j):[...m.hiddenTabs,j];return out}
 if(type==='move-tab'){const order=orderedTabs(i),p=order.indexOf(j),q=p+op.step;if(![-1,1].includes(op.step)||q<=0||q>=order.length)die('Không thể đổi vị trí này.');[order[p],order[q]]=[order[q],order[p]];meta(i).order=order;return out}
 die('Thao tác không được hỗ trợ.');
}
globalThis.LTLSKTStructure={clone,change,courseList,orderedTabs,visibleTabs,visibleItems,assignableItems,directions,fixedTabs,protectedTopics};
})();
