'use strict';
(() => {
const clone=x=>JSON.parse(JSON.stringify(x));
const die=m=>{throw new Error(m)};
/* Các mục có sẵn của hệ thống: [mã nhóm]: số chủ đề gốc. Chỉ số chủ đề không bao giờ bị đánh lại,
   nên mục nằm ngoài danh sách này chắc chắn do quản trị viên tạo. */
const SYSTEM={
 general:{'gioi-thieu':4,'doi-ngu':2,'hoat-dong':4,'hop-tac':3},
 training:{'tong-quan':1,'thong-tin-hoc-tap':8,'hoc-phan':6,'tai-lieu':3,'bai-tap':4},
 research:{'huong-nghien-cuu':1,'de-tai':3,'cong-bo':4,'hoi-thao':3,'sinh-vien':3,'du-lieu':3},
 architecture:{all:3,housing:3,public:3,culture:3,other:3}
};
const ownTopic=(g,i)=>!Object.hasOwn(SYSTEM[g.key]||{},i[0]);
const ownTab=(g,i,j)=>j>0&&!fixedTabs(g,i)&&(ownTopic(g,i)||j>=SYSTEM[g.key][i[0]]);
const tabDeleted=(i,j)=>i[4]?.deletedTabs?.[j];
const tabArchived=(i,j)=>!!i[4]?.archivedTabs?.includes(j);
const activeTopic=i=>!i[4]?.deleted&&!i[4]?.archived;
const activeTab=(i,j)=>!tabDeleted(i,j)&&!tabArchived(i,j);
/* Mục đã xóa vẫn giữ mã và chỉ số cũ, kèm địa chỉ chuyển tiếp; bài viết không phải sửa. */
const follow=(groups,r)=>{for(let n=0;n<50;n++){const i=groups.find(g=>g.key===r.section)?.items.find(x=>x[0]===r.topic),to=i?.[4]?.deleted||tabDeleted(i||[],r.subtopic??0);if(!to)break;r={...r,...to}}return r};
const protectedTopics=new Set(['gioi-thieu','doi-ngu','tong-quan','thong-tin-hoc-tap','hoc-phan','huong-nghien-cuu','all','tai-lieu']);
const fixedTabs=(g,i)=>g.key==='architecture'||['gioi-thieu','doi-ngu','tong-quan','tai-lieu','huong-nghien-cuu'].includes(i[0]);
const label=s=>{if(typeof s!=='string'||!s.trim()||s.trim().length>120||/[\x00-\x1f<>]/.test(s))die('Tên cần từ 1–120 ký tự, không chứa ký tự điều khiển.');return s.trim()};
const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,65).replace(/-+$/,'')||'muc';
const meta=i=>i[4]||(i[4]={});
const orderedTabs=i=>{const ids=i[3].map((_,j)=>j),order=i[4]?.order||[];return [...order.filter(j=>ids.includes(j)),...ids.filter(j=>!order.includes(j))]};
const visibleTabs=(i,current=-1)=>orderedTabs(i).filter(j=>!tabDeleted(i,j)&&(j===current||!i[4]?.hiddenTabs?.includes(j)));
const visibleItems=(g,current='')=>g.items.filter(i=>!i[4]?.deleted&&(i[0]===current||(!i[4]?.hidden&&!i[4]?.parent)));
const directions=g=>g.items.filter(i=>i[4]?.parent==='huong-nghien-cuu'&&!i[4]?.hidden);
const assignableItems=(g,current='')=>g.items.filter(i=>i[0]!=='tong-quan'&&!i[4]?.deleted&&(i[0]===current||!i[4]?.hidden));
const courseTitles=groups=>groups.find(g=>g.key==='training').items.find(i=>i[0]==='hoc-phan');
const courseList=groups=>{const i=courseTitles(groups),legacy=['lich-su-1','lich-su-2','ly-thuyet','dien-hoa','ve-ghi'];return i[3].slice(1).map((name,j)=>[legacy[j]||'hoc-phan-'+(j+1),name])};
/* Nơi có thể nhận bài viết: trang danh sách đang hoạt động, không ẩn. */
const canReceive=(g,i)=>activeTopic(i)&&!i[4]?.hidden&&!['tong-quan','gioi-thieu','doi-ngu'].includes(i[0]);
function checkTarget(groups,to,from){
 if(!to||typeof to!=='object')die('Hãy chọn nơi nhận nội dung.');
 const g=groups.find(x=>x.key===to.section),i=g?.items.find(x=>x[0]===to.topic),j=to.subtopic;
 if(!i||!Number.isInteger(j)||j<0||j>=i[3].length||!canReceive(g,i)||!visibleTabs(i).includes(j))die('Nơi nhận nội dung không hợp lệ.');
 if(g.key===from.section&&i[0]===from.topic&&(from.subtopic===undefined||from.subtopic===j))die('Nơi nhận phải khác mục bị xóa.');
 return {section:g.key,topic:i[0],subtopic:j};
}
function defaultTarget(groups,g,i,j){
 if(j!==undefined)return canReceive(g,i)?{section:g.key,topic:i[0],subtopic:0}:defaultTarget(groups,g,i);
 if(i[4]?.parent)return {section:g.key,topic:i[4].parent,subtopic:0};
 const next=g.items.find(x=>x!==i&&!x[4]?.parent&&canReceive(g,x));if(!next)die('Chuyên mục không còn nơi nhận nội dung.');
 return {section:g.key,topic:next[0],subtopic:visibleTabs(next)[0]};
}
const inside=(r,sel)=>r.section===sel.section&&r.topic===sel.topic&&(sel.subtopic===undefined||Number(r.subtopic??0)===sel.subtopic);
const linkedPosts=(groups,entries,sel)=>entries.filter(p=>p.routes.some(r=>inside(follow(groups,r),sel)));
const contentRoute=key=>{const [section,topic,tab]=key.split('/');return {section,topic,subtopic:Number(tab)}};
const linkedContent=(groups,keys,sel)=>keys.filter(k=>inside(follow(groups,contentRoute(k)),sel));
const place=(list,x,before)=>{const rest=list.filter(y=>y!==x);if(before===undefined)rest.push(x);else rest.splice(rest.indexOf(before),0,x);return rest};
function change(groups,op){
 if(!op||typeof op!=='object')die('Thao tác không hợp lệ.');
 const out=clone(groups),g=out.find(x=>x.key===op.group);if(!g)die('Không tìm thấy chuyên mục.');
 const i=g.items.find(x=>x[0]===op.topic),type=op.type;
 if(type==='place-group'){
  const before=op.before===null?undefined:out.find(x=>x.key===op.before);if(op.before!==null&&!before||before===g)die('Vị trí không hợp lệ.');
  return place(out,g,before);
 }
 if(type==='add-topic'||type==='add-direction'){
  if(type==='add-direction'&&g.key!=='research')die('Hướng nghiên cứu thuộc Nghiên cứu khoa học.');
  if(g.items.length>=100)die('Đã đạt giới hạn nhóm nội dung.');
  const name=label(op.name);if(g.items.some(x=>!x[4]?.deleted&&x[1].toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');
  const base=(type==='add-direction'?'huong-':'')+slug(name);let id=base,n=2;while(g.items.some(x=>x[0]===id)||['sinh-vien','hoat-dong','tin-tuc'].includes(id))id=base+'-'+n++;
  g.items.push([id,name,'',['Tất cả'],type==='add-direction'?{parent:'huong-nghien-cuu'}:{}]);return out;
 }
 if(!i)die('Không tìm thấy nhóm nội dung.');
 const sameName=(x)=>x!==i&&!x[4]?.deleted&&x[1].toLowerCase()===i[1].toLowerCase();
 if(type==='restore-topic'){
  if(activeTopic(i))die('Mục này đang hoạt động.');if(g.items.some(sameName))die('Đã có mục khác cùng tên. Đổi tên mục đó trước khi khôi phục.');
  const m=meta(i);delete m.deleted;delete m.archived;delete m.hidden;return out;
 }
 if(!activeTopic(i))die('Mục đã lưu trữ hoặc đã xóa. Hãy khôi phục trước.');
 if(type==='delete-topic'||type==='archive-topic'){
  if(!ownTopic(g,i))die('Mục hệ thống không thể xóa hoặc lưu trữ.');
  const m=meta(i);
  if(type==='delete-topic')m.deleted=op.to?checkTarget(out,op.to,{section:g.key,topic:i[0]}):defaultTarget(out,g,i);else m.archived=true;
  m.hidden=true;return out;
 }
 if(type==='place-topic'){
  const before=op.before===null?undefined:g.items.find(x=>x[0]===op.before),parent=i[4]?.parent;
  if(op.before!==null&&(!before||before===i||!activeTopic(before)||before[4]?.parent!==parent)||g.items[0]===i||before===g.items[0])die('Không thể đổi vị trí này.');
  g.items=place(g.items,i,before);return out;
 }
 if(type==='rename-topic'){const name=label(op.name);if(g.items.some(x=>x!==i&&!x[4]?.deleted&&x[1].toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');i[1]=name;return out}
 if(type==='toggle-topic'){if(protectedTopics.has(i[0])||g.items[0]===i)die('Mục hệ thống không thể ẩn.');meta(i).hidden=!i[4]?.hidden;return out}
 if(type==='move-topic'){
  const pos=g.items.indexOf(i),step=op.step;if(![-1,1].includes(step))die('Thứ tự không hợp lệ.');
  const same=g.items.filter(x=>activeTopic(x)&&x[4]?.parent===i[4]?.parent);const target=same[same.indexOf(i)+step];if(!target||(!i[4]?.parent&&(g.items[0]===i||g.items[0]===target)))die('Không thể đổi vị trí này.');
  const j=g.items.indexOf(target);g.items.splice(pos,1);g.items.splice(j,0,i);return out;
 }
 if(fixedTabs(g,i))die('Các tab hệ thống được giữ cố định.');
 if(type==='add-tab'){
  if(i[3].length>=100)die('Đã đạt giới hạn chủ đề.');
  const name=label(op.name);if(i[3].some((x,k)=>!tabDeleted(i,k)&&x.toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');
  i[3].push(name);return out;
 }
 const j=op.tab;if(!Number.isInteger(j)||j<=0||j>=i[3].length)die('Không thể chỉnh tab mặc định.');
 if(type==='restore-tab'){
  if(activeTab(i,j))die('Chủ đề này đang hoạt động.');if(i[3].some((x,k)=>k!==j&&!tabDeleted(i,k)&&x.toLowerCase()===i[3][j].toLowerCase()))die('Đã có chủ đề khác cùng tên. Đổi tên chủ đề đó trước khi khôi phục.');
  const m=meta(i);if(m.deletedTabs){delete m.deletedTabs[j];if(!Object.keys(m.deletedTabs).length)delete m.deletedTabs}
  for(const k of ['archivedTabs','hiddenTabs'])if(m[k])m[k]=m[k].filter(x=>x!==j);return out;
 }
 if(!activeTab(i,j))die('Chủ đề đã lưu trữ hoặc đã xóa. Hãy khôi phục trước.');
 if(type==='delete-tab'||type==='archive-tab'){
  if(!ownTab(g,i,j))die('Chủ đề hệ thống không thể xóa hoặc lưu trữ.');
  const m=meta(i);
  if(type==='delete-tab')(m.deletedTabs||={})[j]=op.to?checkTarget(out,op.to,{section:g.key,topic:i[0],subtopic:j}):defaultTarget(out,g,i,j);
  else m.archivedTabs=[...(m.archivedTabs||[]),j];
  m.hiddenTabs=[...new Set([...(m.hiddenTabs||[]),j])];return out;
 }
 if(type==='place-tab'){
  const before=op.before===null?undefined:op.before;
  if(before!==undefined&&(!Number.isInteger(before)||before<=0||before>=i[3].length||before===j||!activeTab(i,before)))die('Không thể đổi vị trí này.');
  meta(i).order=place(orderedTabs(i),j,before);return out;
 }
 if(type==='rename-tab'){const name=label(op.name);if(i[3].some((x,k)=>k!==j&&!tabDeleted(i,k)&&x.toLowerCase()===name.toLowerCase()))die('Tên đã tồn tại.');const m=meta(i);m.originalLabels||={};m.originalLabels[j]??=i[3][j];i[3][j]=name;return out}
 if(type==='toggle-tab'){const m=meta(i);m.hiddenTabs||=[];m.hiddenTabs=m.hiddenTabs.includes(j)?m.hiddenTabs.filter(k=>k!==j):[...m.hiddenTabs,j];return out}
 if(type==='move-tab'){const order=orderedTabs(i),live=order.filter(k=>activeTab(i,k)),q=live.indexOf(j)+op.step;if(![-1,1].includes(op.step)||q<=0||q>=live.length)die('Không thể đổi vị trí này.');const at=order.indexOf(live[q]);order.splice(order.indexOf(j),1);order.splice(at,0,j);meta(i).order=order;return out}
 die('Thao tác không được hỗ trợ.');
}
globalThis.LTLSKTStructure={clone,change,courseList,orderedTabs,visibleTabs,visibleItems,assignableItems,directions,fixedTabs,protectedTopics,ownTopic,ownTab,activeTopic,activeTab,tabDeleted,canReceive,defaultTarget,follow,linkedPosts,linkedContent,contentRoute};
})();
