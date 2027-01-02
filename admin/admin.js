'use strict';
(() => {
  const REPO='manhtringuyen/ltlskt-website', BRANCH='main', API='https://api.github.com';
  const SITE=new URL('../',location.href), $=id=>document.getElementById(id);
  const ed=$('editor'), els={title:$('title'),date:$('date'),category:$('category'),shortTitle:$('short-title'),summary:$('summary')};
  let auditSupported=false,fbPublishSupported=false,fbPublishState={},membersSupported=false,sectionSupported=false,structureSupported=false,structureArrange=false,facultySupported=false,googleToken='',googleRole='',albumSupported=false,bannerSupported=false,formatSupported=false,trash={items:[],purged:[]},trashView=false;
  // Đăng nhập GitHub dự phòng ghi thẳng vào GitHub, không qua nhật ký sửa đổi. Bật lại: đổi false thành true.
  const GITHUB_FALLBACK=false;
  const WORKER='https://ltlskt-huce-auth-pilot.trinm-26a.workers.dev', CLIENT='48331430087-ulnapltam1jp8k7s39tjcnje18pib0v1.apps.googleusercontent.com';
  let sessionReady=false,sessionIdentity='',sessionTimer=null;
  // Remember only the user's preference; never persist Google credentials or GitHub tokens.
  const AUTO_SIGNIN_KEY='ltlskt-admin-auto-signin-v1';
  function remembered(){try{return localStorage.getItem(AUTO_SIGNIN_KEY)==='1'}catch{return false}}
  function rememberAutoSignIn(on){try{if(on)localStorage.setItem(AUTO_SIGNIN_KEY,'1');else localStorage.removeItem(AUTO_SIGNIN_KEY)}catch{}}
  $('remember-session').checked=remembered();
  $('remember-session').addEventListener('change',()=>{if(!$('remember-session').checked){rememberAutoSignIn(false);window.google?.accounts?.id?.cancel();}});
  const connected=()=>sessionReady, admin=()=>sessionReady&&(!!token||googleRole==='admin');
  let token='', head='', posts=[], editing=null, dirty=false, busy=false, savedRange=null, syncConfig=null,fbSyncConfig=null;
  const pending=new Map();
  const isStoragePDF=u=>u.origin===SITE.origin&&/\/(?:ltlskt-website|ltlskt-documents)\/assets\/uploads\/[A-Za-z0-9._-]+\.pdf$/i.test(u.pathname);

  // Dashboard is presentation only. Existing authenticated CMS, role checks and
  // article editing state remain the sole authority for all data mutations.
  let adminView='overview',dashboardPins=new Set();
  function renderDashboard(){
    const q=norm($('dashboard-search').value.trim()),rows=$('dashboard-recent-list');
    const categoryName=p=>taxonomy.resolve(taxonomy.routes(p)[0])?.g.title||p.category||'';
    const found=posts.filter(p=>!q||norm([p.title,p.shortTitle,p.category,categoryName(p),p.date,dateText(p.date)].join(' ')).includes(q)),limit=q?30:5;
    $('recent-title').textContent=q?'Kết quả tìm kiếm':'Bài viết gần đây';rows.replaceChildren();
    for(const p of found.slice(0,limit)){
      const tr=document.createElement('tr'),td=()=>document.createElement('td'),title=td(),category=td(),date=td(),action=td();
      if(dashboardPins.has(p.path)){const pin=document.createElement('span');pin.className='dashboard-pin';pin.textContent='📌 ';pin.title='Ghim trang chủ';title.append(pin)}
      title.append(document.createTextNode(p.shortTitle||p.title));title.className='dashboard-post-title';category.textContent=categoryName(p);date.textContent=dateText(p.date);date.className='dashboard-date';
      const b=document.createElement('button');b.type='button';b.className='secondary dashboard-edit';b.textContent='Chỉnh sửa';b.disabled=busy||!connected();b.onclick=()=>openPost(p);action.append(b);tr.append(title,category,date,action);rows.append(tr);
    }
    if(!found.length){const tr=document.createElement('tr'),empty=document.createElement('td');empty.colSpan=4;empty.textContent=q?'Không tìm thấy bài viết.':'Chưa có bài viết.';empty.className='dashboard-empty';tr.append(empty);rows.append(tr)}
    $('dashboard-recent-count').textContent=Math.min(found.length,limit)+' / '+found.length+' bài viết';
  }
  function setAdminView(view){
    if(!['overview','posts','sync','trash','structure','members','audit'].includes(view))return;
    if(view==='audit'&&!canViewAudit())return;
    if(view==='members'&&!canManageMembers())return;
    if(view==='structure'&&!(sectionSupported&&['admin','editor'].includes(googleRole)||googleRole==='admin'&&structureSupported))return;
    const changed=adminView!==view;adminView=view;
    if(changed)window.scrollTo(0,0);
    $('dashboard-overview').hidden=view!=='overview';
    $('dashboard-sync').hidden=view!=='sync';
    $('dashboard-structure').hidden=view!=='structure';
    $('dashboard-members').hidden=view!=='members';$('dashboard-audit').hidden=view!=='audit';
    $('dashboard-workspace').hidden=!['posts','trash'].includes(view);
    $('dashboard-workspace').classList.toggle('trash-mode',view==='trash');
    $('dashboard-title').textContent={overview:'Quản lý website',posts:'Quản lý bài viết',sync:'Đồng bộ nội dung',trash:'Thùng rác',structure:'Quản lý cấu trúc và nội dung',members:'Quản lý thành viên',audit:'Nhật ký sửa đổi'}[view];
    for(const b of document.querySelectorAll('.dashboard-nav-button')){const active=b.dataset.adminView===view||(view==='trash'&&b.id==='trash-nav');if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}
    if(view==='overview')renderDashboard();
    if(view==='members')refreshMembers();
    if(view==='audit')auditManager.open();
    if(view==='structure'&&changed)structureManager.open();
    if(view==='posts'&&trashView){trashView=false;renderList()}
  }
  function enableDashboard(){
    $('faculty-card').hidden=$('faculty-open').hidden;$('faculty-nav').hidden=$('faculty-open').hidden;
    $('banner-card').hidden=$('banner-open').hidden;$('banner-nav').hidden=$('banner-open').hidden;
    $('trash-nav').hidden=!googleToken;
    $('members-nav').hidden=$('members-card').hidden=!canManageMembers();
    if(!canManageMembers())$('members-rows').replaceChildren();
    $('audit-nav').hidden=!canViewAudit();if(!canViewAudit())auditManager.reset();
    $('structure-nav').hidden=$('structure-card').hidden=!(sectionSupported&&['admin','editor'].includes(googleRole)||googleRole==='admin'&&structureSupported);
    setAdminView((structureManager.dirty()||sectionManager.dirty())?'structure':editBlocked||editing||dirty?'posts':'overview');
    schedule.pinned('home').then(p=>{dashboardPins=p;renderDashboard()}).catch(()=>{});
  }
  for(const b of document.querySelectorAll('[data-admin-view]'))b.addEventListener('click',()=>{if(connected()&&!busy)setAdminView(b.dataset.adminView)});
  $('dashboard-search').addEventListener('input',renderDashboard);
  $('dashboard-new').addEventListener('click',()=>{if(connected())newPost()});
  $('dashboard-all').addEventListener('click',()=>{if(!connected()||busy)return;$('post-search').value=$('dashboard-search').value;setAdminView('posts');renderList()});
  $('faculty-nav').addEventListener('click',()=>{if(connected()&&!busy&&!$('faculty-open').hidden)$('faculty-open').click()});
  $('banner-nav').addEventListener('click',()=>{if(connected()&&!busy&&!$('banner-open').hidden)$('banner-open').click()});
  $('trash-nav').addEventListener('click',()=>{if(connected()&&!busy&&googleToken){setAdminView('posts');$('show-trash').click()}});

  const taxonomy=window.LTLSKTTaxonomy, schedule=window.LTLSKTInfo, routeMarker='#ltlskt-routing';
  const routeFields={section:$('section-select'),topic:$('topic-select'),subtopic:$('subtopic-select')};
  const currentRoute=()=>({section:routeFields.section.value,topic:routeFields.topic.value,subtopic:Number(routeFields.subtopic.value)});
  function setRoute(r={section:'training',topic:'thong-tin-hoc-tap',subtopic:0}){
    r=taxonomy.canonical(r);const explicit=taxonomy.resolve(r),g=explicit?.g||taxonomy.groups.find(g=>g.key===r.section)||taxonomy.groups.find(g=>g.key==='training'),available=window.LTLSKTStructure.assignableItems(g,r.topic),i=available.find(i=>i[0]===r.topic)||available[0];
    routeFields.section.value=g.key;routeFields.topic.replaceChildren(...available.map(o=>new Option(o[1],o[0])));routeFields.topic.value=i[0];routeFields.subtopic.replaceChildren(...window.LTLSKTStructure.visibleTabs(i,explicit?.t??-1).map(j=>new Option(i[3][j],String(j))));routeFields.subtopic.value=String(explicit?.t||0);routeFields.subtopic.disabled=i[3].length<=1;
  }
  routeFields.section.onchange=()=>{setRoute({section:routeFields.section.value});markDirty()};
  routeFields.topic.onchange=()=>{setRoute({section:routeFields.section.value,topic:routeFields.topic.value});markDirty()};
  routeFields.subtopic.onchange=()=>markDirty();
  const extraRoutes=$('extra-routes');
  function extraRow(r={section:'general',topic:'hoat-dong',subtopic:0}){
    const row=document.createElement('div');row.className='extra-route';
    const fields={};for(const [key,label] of [['section','Chuyên mục bổ sung'],['topic','Nhóm nội dung'],['subtopic','Chủ đề']]){
      const l=document.createElement('label');l.textContent=label;const select=document.createElement('select');select.dataset.route=key;l.append(select);row.append(l);fields[key]=select;
    }
    const fill=(value)=>{value=taxonomy.canonical(value);const g=taxonomy.groups.find(g=>g.key===value.section)||taxonomy.groups[0],allowed=window.LTLSKTStructure.assignableItems(g,value.topic),i=allowed.find(i=>i[0]===value.topic)||allowed[0];fields.section.replaceChildren(...taxonomy.groups.map(g=>new Option(g.title,g.key)));fields.section.value=g.key;fields.topic.replaceChildren(...allowed.map(i=>new Option(i[1],i[0])));fields.topic.value=i[0];fields.subtopic.replaceChildren(...window.LTLSKTStructure.visibleTabs(i,taxonomy.resolve(value)?.t??-1).map(j=>new Option(i[3][j],String(j))));fields.subtopic.value=String(taxonomy.resolve(value)?.t||0);fields.subtopic.disabled=i[3].length<=1};
    fill(r);fields.section.onchange=()=>{fill({section:fields.section.value});markDirty()};fields.topic.onchange=()=>{fill({section:fields.section.value,topic:fields.topic.value});markDirty()};fields.subtopic.onchange=markDirty;
    const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent='Xóa';remove.onclick=()=>{row.remove();markDirty()};row.append(remove);extraRoutes.append(row);
  }
  function setExtraRoutes(r){extraRoutes.replaceChildren();for(const x of taxonomy.routes(r).slice(1))extraRow(x)}
  function selectedRoutes(){const primary=currentRoute(),list=[primary,...[...extraRoutes.children].map(row=>({section:row.querySelector('[data-route=section]').value,topic:row.querySelector('[data-route=topic]').value,subtopic:Number(row.querySelector('[data-route=subtopic]').value)}))];return taxonomy.routes({...primary,routes:list})}
  $('add-route').onclick=()=>{extraRow();markDirty()};
  function routeFromArticle(article,path,p){
    const rr=[];for(const link of article.querySelectorAll('a[href]')){try{const u=new URL(link.getAttribute('href'),fileURL(path));if(u.hash!==routeMarker||u.origin!==SITE.origin)continue;const g=taxonomy.groups.find(g=>u.pathname===new URL(g.slug+'/',SITE).pathname);if(!g)continue;const candidate={section:g.key,topic:u.searchParams.get('muc'),subtopic:Number(u.searchParams.get('tab'))};if(taxonomy.resolve(candidate)){rr.push(taxonomy.canonical(candidate));link.remove()}}catch{}}
    const primary=rr[0]||taxonomy.locate(p);return {...primary,routes:taxonomy.routes({...primary,routes:rr.length?rr:p.routes})};
  }
  const scheduleBox=$('schedule-fields'), scheduleEnabled=$('schedule-enabled'), milestoneList=$('schedule-milestones');
  function milestone(d={}){
    if(milestoneList.children.length>=8)throw Error('Tối đa 8 mốc trong một bài.');
    const row=document.createElement('div');row.className='schedule-row';
    const fields=[['title','Tên mốc','text',130],['date','Ngày','date'],['startTime','Giờ bắt đầu','time'],['endTime','Giờ kết thúc','time'],['group','Lớp / Nhóm','text',80],['place','Địa điểm','text',100],['note','Ghi chú','text',180]];
    for(const [key,label,type,max] of fields){const l=document.createElement('label');l.textContent=label;const e=document.createElement('input');e.type=type;e.dataset.key=key;if(max)e.maxLength=max;e.value=d[key]||'';l.append(e);row.append(l)}
    const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Xóa mốc';b.onclick=()=>{row.remove();markDirty()};row.append(b);milestoneList.append(row)
  }
  const pinHome=$('pin-home'),pinCategory=$('pin-category'),pinExpiry=$('pin-expiry');
  function updatePinFields(){pinExpiry.hidden=!(pinHome.checked||pinCategory.checked)}
  $('pin-editor').addEventListener('input',()=>{updatePinFields();markDirty()});
  function setSchedule(n={}){n=schedule.validate(n||{});pinHome.checked=!!n.pinHome;pinCategory.checked=!!n.pinCategory;updatePinFields();scheduleEnabled.checked=!!(n.period||n.deadlines?.length||n.facts?.length);scheduleBox.hidden=!scheduleEnabled.checked;const p=n.period||{};for(const k of ['title','group','start','end'])$('period-'+k).value=p[k]||'';$('schedule-pin').value=n.pinnedUntil||'';$('schedule-facts').value=(n.facts||[]).map(x=>x.join(' | ')).join('\n');milestoneList.replaceChildren();for(const d of n.deadlines||[])milestone(d)}
  function getSchedule(){const pin={pinHome:pinHome.checked,pinCategory:pinCategory.checked,...(pinHome.checked||pinCategory.checked?{pinnedUntil:$('schedule-pin').value}:{})};if(!scheduleEnabled.checked)return schedule.validate(pin);const p=Object.fromEntries(['title','group','start','end'].map(k=>[k,$('period-'+k).value.trim()]));const deadlines=[...milestoneList.children].map(row=>Object.fromEntries([...row.querySelectorAll('[data-key]')].map(e=>[e.dataset.key,e.value.trim()]))).filter(d=>Object.values(d).some(Boolean));const facts=$('schedule-facts').value.split('\n').filter(x=>x.trim()).map(x=>{const at=x.indexOf('|');if(at<1||!x.slice(at+1).trim())throw Error('Mỗi dòng thông tin bổ sung cần dạng Tên | Nội dung.');return [x.slice(0,at).trim(),x.slice(at+1).trim()]});if((p.title||p.group)&&!p.start&&!p.end)throw Error('Nhập cả ngày bắt đầu và ngày kết thúc giai đoạn, hoặc để trống tên giai đoạn.');return schedule.validate({...(p.start||p.end?{period:p}:{}),deadlines,facts,...pin})}
  function withScheduleMarker(body,n){if(!Object.values(n).some(v=>Array.isArray(v)?v.length:!!v))return body;return body+'<a href="'+esc(schedule.marker(n,SITE))+'">Dữ liệu hiển thị và tiến độ</a>'}
  scheduleEnabled.onchange=()=>{scheduleBox.hidden=!scheduleEnabled.checked;markDirty()};
  $('schedule-add').onclick=()=>{try{milestone();markDirty()}catch(e){display('publish-status',e.message,'error')}};
  $('schedule-editor').addEventListener('input',()=>markDirty());
  function routeLabel(r){const x=taxonomy.resolve(r);return x?[x.g.title,x.i[1],x.i[3][x.t]].join(' / '):''}
  function withRouteMarker(body,r){for(const entry of taxonomy.routes(r)){const x=taxonomy.resolve(entry);if(!x)throw Error('Chọn chuyên mục và nhóm nội dung hợp lệ.');const u=new URL(x.g.slug+'/?'+new URLSearchParams({muc:x.i[0],tab:String(x.t)}),SITE);u.hash=routeMarker;body+='<a href="'+esc(u.href)+'">Chuyên mục: '+esc(routeLabel(entry))+'</a>'}return body}
  function routeCategory(r){if(editing&&taxonomy.resolve(editing)&&editing.section===r.section&&editing.topic===r.topic&&editing.subtopic===r.subtopic)return editing.category;return taxonomy.legacy(r)}
  const validPath=p=>typeof p==='string'&&/^\d{4}\/\d{2}\/\d{2}\/[a-z0-9][a-z0-9-]*\/index\.html$/.test(p);
  const editQuery=new URLSearchParams(location.search).get('edit');
  let requestedEdit=validPath(editQuery)?editQuery:null,editBlocked=editQuery!==null;
  if(editBlocked){$('edit-login-hint').hidden=false;$('edit-login-hint').textContent=requestedEdit?'Sau khi đăng nhập, bài viết đã chọn sẽ tự động mở để chỉnh sửa.':'Đường dẫn bài viết không hợp lệ. Hãy chọn một bài trong trang quản trị.'}
  function updateEditLocation(path){
    requestedEdit=null;editBlocked=false;$('edit-target-status').hidden=true;$('edit-login-hint').hidden=true;
    const url=new URL(location.href);if(path)url.searchParams.set('edit',path);else url.searchParams.delete('edit');
    history.replaceState(null,'',url.href);
  }
  async function openRequestedEdit(){
    if(!editBlocked||!connected()||busy)return;
    const p=requestedEdit&&posts.find(x=>x.path===requestedEdit);
    if(p&&await openPost(p)){$('editor-title').scrollIntoView({block:'start'});return;}
    const warning=$('edit-target-status');warning.hidden=false;
    display('edit-target-status',p?'Không mở được bài viết đã chọn. Hãy thử chọn lại bài từ danh sách.':requestedEdit?'Bài viết không còn trong danh sách hoặc đã bị xóa. Hãy chọn bài khác.':'Đường dẫn bài viết không hợp lệ. Hãy chọn bài khác.','error');
    setBusy(false);
  }
  const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d));
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
  const slug=s=>norm(s).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,85).replace(/-+$/,'')||'bai-viet';
  const dateText=d=>d.split('-').reverse().join('/');
  const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
  const sortPosts=ps=>[...ps].sort((a,b)=>b.date.localeCompare(a.date)||String(b.updated||'').localeCompare(String(a.updated||''))||a.path.localeCompare(b.path));
  const fileURL=path=>new URL(path,SITE).href;
  const apiPath=path=>'/repos/'+REPO+'/'+path;
  const fileRoute=(path,ref)=>apiPath('contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref='+encodeURIComponent(ref));
  const display=(id,message,kind='')=>{$(id).textContent=message;$(id).className='status'+(kind?' '+kind:'')};
  const markDirty=()=>{dirty=true;$('edit-status').textContent='Chưa lưu'};
  const setBusy=v=>{busy=v;$('post-form').classList.toggle('busy',v);$('post-form').inert=v||!connected();$('publish').disabled=v||!connected()||editBlocked;$('new-post').disabled=v||!connected();$('connect').disabled=v;$('disconnect').disabled=v;$('sync-toggle').disabled=v||!connected()||!admin()||!syncConfig;$('fb-sync-toggle').disabled=v||!connected()||googleRole!=='admin'||!fbSyncConfig;$('trash-post').disabled=v||!googleToken||!editing;$('show-trash').disabled=v||!googleToken;for(const b of document.querySelectorAll('#dashboard-overview button,.dashboard-nav button'))b.disabled=v||!connected()};
  function verifyPosts(data){if(!Array.isArray(data)||data.some(p=>!validPath(p.path)||!validDate(p.date)||typeof p.title!=='string'||typeof p.category!=='string')||new Set(data.map(p=>p.path)).size!==data.length)throw Error('Danh mục bài viết không hợp lệ. Không xuất bản để tránh ghi đè dữ liệu.');return sortPosts(data)}
  async function api(route,method='GET',data){if(!token)throw Error('Chưa kết nối GitHub.');if(!route.startsWith('/')||route.startsWith('//'))throw Error('Địa chỉ API không hợp lệ.');const res=await fetch(API+route,{method,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28',...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,cache:'no-store',credentials:'omit',redirect:'error'});let j;try{j=await res.json()}catch{j={}}if(!res.ok){let e=new Error(res.status===401?'Mã truy cập không hợp lệ hoặc đã hết hạn.':res.status===403?'GitHub từ chối quyền truy cập. Kiểm tra quyền Contents: Read and write.':res.status===409||res.status===422?'GitHub phát hiện xung đột hoặc dữ liệu chưa hợp lệ. Tải lại trước khi đăng.':'GitHub trả về lỗi '+res.status+'.');e.status=res.status;throw e}return j}
  async function cms(route,data={}){if(!googleToken)throw Error('Hãy đăng nhập Google HUCE.');const r=await fetch(WORKER+route,{method:'POST',headers:{Authorization:'Bearer '+googleToken,'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'omit',cache:'no-store',redirect:'error'});let j;try{j=await r.json()}catch{throw Error('Worker trả phản hồi không hợp lệ.')}if(!r.ok){const e=Error(j.error||'Worker trả lỗi '+r.status);e.status=r.status;throw e}return j}
  async function getHead(){if(googleToken)return (await cms('/cms/head')).head;const r=await api(apiPath('git/ref/heads/'+BRANCH));return r.object.sha}
  async function readFile(path,ref){if(googleToken)return (await cms('/cms/read',{path,expectedHead:ref})).text;const r=await api(fileRoute(path,ref));if(r.encoding!=='base64'||typeof r.content!=='string')throw Error('Không đọc được '+path);return new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
  async function maybeExists(path,ref){try{await api(fileRoute(path,ref));return true}catch(e){if(e.status===404)return false;throw e}}
  async function currentPosts(ref){return verifyPosts(JSON.parse(await readFile('data/posts.json',ref)))}
  async function currentTrash(ref){try{return JSON.parse(await readFile('data/trash.json',ref))}catch(e){if(e.status===404)return {items:[],purged:[]};throw e}}
  function renderList(){renderFacebookPublish();renderDashboard();const q=norm($('post-search').value),list=$('post-list');list.replaceChildren();if(trashView){renderTrash(list,q);return}let n=0;for(const p of posts){if(!norm(p.title+' '+p.category+' '+p.date).includes(q))continue;n++;const b=document.createElement('button');b.type='button';b.className='post-row'+(editing?.path===p.path?' selected':'');const small=document.createElement('small');small.textContent=dateText(p.date)+' · '+p.category+(p.wpId?(p.syncLocked?' · WP (khóa)':' · WordPress'):p.source==='facebook'?' · Facebook':' · GitHub')+(p.facebookPublishRequested?' · FB: '+({'published':'Đã đăng','claimed':'Cần kiểm tra','uncertain':'Cần kiểm tra','rejected':'Lỗi'}[fbPublishState[p.path]?.status]||'Chờ đăng'):'');b.append(small,document.createTextNode(p.shortTitle||p.title));b.onclick=()=>openPost(p);list.append(b)}$('list-info').textContent=n+' / '+posts.length+' bài viết'}
  function resetPending(){activeCell=null;activeAlbum=null;refreshContext();for(const a of pending.values())URL.revokeObjectURL(a.preview);pending.clear();renderFiles()}
  function renderFiles(){const l=$('file-list');l.replaceChildren();for(const [id,a] of pending){if(!ed.querySelector('[data-pending="'+id+'"]'))continue;const p=document.createElement('p');p.textContent=a.file.name+' · '+Math.ceil(a.file.size/1024)+' KB (chưa đăng)';l.append(p)}}
  function renderFacebookPublish(){const p=$('fb-publish-panel');if(!p)return;p.hidden=!googleToken||!fbPublishSupported||!!editing;if(p.hidden)$('fb-publish').checked=false;}
  function newPost(force=false){if(busy||(!force&&dirty&&!confirm('Bỏ nội dung chưa lưu để tạo bài mới?')))return;if(!force){updateEditLocation(null);setAdminView('posts')}resetPending();$('fb-publish').checked=false;editing=null;trashView=false;$('trash-post').disabled=true;$('sync-lock-panel').hidden=true;$('sync-lock').checked=true;for(const k of ['title','shortTitle','summary'])els[k].value='';els.date.value=today();els.category.value='Đào tạo';setRoute();extraRoutes.replaceChildren();setSchedule();ed.replaceChildren();savedRange=null;dirty=false;$('editor-title').textContent='Bài viết mới';$('edit-status').textContent='Bản soạn';$('publish').textContent='Đăng bài viết';display('publish-status','');renderList()}
  function storeSelection(){const s=window.getSelection();if(s&&s.rangeCount&&ed.contains(s.getRangeAt(0).startContainer))savedRange=s.getRangeAt(0).cloneRange()}
  function restoreSelection(){ed.focus();const s=window.getSelection();if(!s)return;try{if(savedRange&&ed.contains(savedRange.startContainer)){s.removeAllRanges();s.addRange(savedRange)}else{const r=document.createRange();r.selectNodeContents(ed);r.collapse(false);s.removeAllRanges();s.addRange(r)}}catch{}}
  function insertNode(node){restoreSelection();const s=window.getSelection();if(!s?.rangeCount){ed.append(node);return}const r=s.getRangeAt(0);r.deleteContents();r.insertNode(node);r.setStartAfter(node);r.collapse(true);s.removeAllRanges();s.addRange(r);storeSelection();markDirty()}
  function localRelative(url,path){const base=SITE.pathname;const u=new URL(url);if(u.origin!==SITE.origin||!u.pathname.startsWith(base))return u.href;const r=u.pathname.slice(base.length);const depth=path.split('/').length-1;return '../'.repeat(depth)+r+u.search+u.hash}
  function validLink(s,base){try{const u=new URL(s,base);if(u.protocol==='https:'||u.protocol==='mailto:'||(u.protocol==='http:'&&u.origin===SITE.origin))return u.href}catch{}return null}
  const ALLOW=new Set('p div span br h1 h2 h3 h4 ul ol li b strong i em u s strike blockquote hr figure figcaption small img a table thead tbody tfoot tr td th mark iframe'.split(' '));
  const DROP=new Set('script style object embed form input button textarea select video audio svg math link meta base'.split(' '));
const TEXT_BLOCK=new Set(['p','div','h2','h3','h4','li','blockquote','td','th']);
  const TEXT_COLORS={"#171717":"black","#5d5d57":"gray","#b72d22":"red","#990033":"crimson","#a44a00":"orange","#856404":"gold","#216b38":"green","#006d77":"teal","#1857a5":"blue","#183153":"navy","#6e3c96":"purple","#754c24":"brown"};
  const colorClass=c=>/^cms-color-(black|gray|red|crimson|orange|gold|green|teal|blue|navy|purple|brown)$/.test(c);
  const alignClass=c=>/^cms-text-(left|center|right|justify)$/.test(c);
  function approvedClasses(tag,raw){return String(raw).split(/\s+/).filter(c=>tag==='div'&&/^(wp-block-file|cms-table-wrap|cms-album|cms-grid|cms-feature|cms-slide|cms-cols-[234])$/.test(c)||tag==='table'&&c==='cms-table'||['td','th'].includes(tag)&&/^(cms-align-(left|center|right)|cms-w-(10|20|30|40|50|60|70|80|90|100))$/.test(c)||tag==='span'&&c==='cms-caption'||tag==='small'&&c==='cms-credit'||TEXT_BLOCK.has(tag)&&alignClass(c)||(['span','a','b','strong','i','em','u','s','strike','mark'].includes(tag)||TEXT_BLOCK.has(tag))&&colorClass(c)).join(' ')}
  function paletteName(raw){let h=String(raw||'').trim().toLowerCase();const rgb=/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(h);if(rgb&&rgb.slice(1).every(n=>Number(n)<=255))h='#'+rgb.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join('');return TEXT_COLORS[h]||''}
  function applySafeFormatting(source,target,tag){const align=source.style.textAlign||source.getAttribute('align');if(TEXT_BLOCK.has(tag)&&['left','center','right','justify'].includes(align)){for(const c of [...target.classList])if(alignClass(c))target.classList.remove(c);target.classList.add('cms-text-'+align)}const color=paletteName(source.style.color||source.getAttribute('color'));if(color&&(['span','a','b','strong','i','em','u','s','strike','mark'].includes(tag)||TEXT_BLOCK.has(tag))){for(const c of [...target.classList])if(colorClass(c))target.classList.remove(c);target.classList.add('cms-color-'+color)}}
  function safeBody(source,{base=SITE.href,mode='edit',path=null}={}){
    const doc=new DOMParser().parseFromString('<body>'+source+'</body>','text/html');
    const out=document.createElement('div');
    function copy(node,dst){
      if(node.nodeType===Node.TEXT_NODE){dst.append(document.createTextNode(node.nodeValue));return}
      if(node.nodeType!==Node.ELEMENT_NODE)return;
      let tag=node.tagName.toLowerCase();
      if(DROP.has(tag))return;
      if(tag==='font')tag='span';
      if(!ALLOW.has(tag)){for(const ch of node.childNodes)copy(ch,dst);return}
      if(tag==='h1')tag='h2';
      const p=node.getAttribute('data-pending'),item=p&&pending.get(p);
      const e=document.createElement(tag);
      if(tag==='a'||tag==='img'||tag==='iframe'){
        const attr=tag==='a'?'href':'src';
        let url=item?(mode==='publish'?fileURL(item.path):item.preview):validLink(node.getAttribute(attr)||'',base);
        if(!item&&!node.getAttribute(attr))url=null;
        if(tag==='iframe'){
          // Only render PDFs hosted on this website, never arbitrary embedded pages.
          try{const u=new URL(url);if(!isStoragePDF(u))return}catch{return}
          e.className='pdf-preview';e.loading='lazy';e.title=node.getAttribute('title')||'Tài liệu PDF';e.contentEditable='false';
        }
        if(!url){if(tag==='a')for(const ch of node.childNodes)copy(ch,dst);return}
        const u=mode==='publish'&&path?localRelative(url,path):url;
        e.setAttribute(attr,u);
        if(tag==='a'){e.target='_blank';e.rel='noopener noreferrer'}
        if(tag==='img'){e.alt=node.getAttribute('alt')||item?.file.name||'';e.loading='lazy'}
        if(item&&mode==='edit')e.dataset.pending=p;
      }
      if(tag==='div'&&node.classList.contains('wp-block-file'))e.className='wp-block-file';
      const safeClasses=approvedClasses(tag,node.getAttribute('class')||'');if(safeClasses)e.className=safeClasses;applySafeFormatting(node,e,tag);
      if(mode==='edit'&&tag==='div'&&e.classList.contains('cms-album'))e.contentEditable='false';
      if(['td','th'].includes(tag))for(const a of ['colspan','rowspan']){const n=Number(node.getAttribute(a));if(Number.isInteger(n)&&n>0&&n<100)e.setAttribute(a,String(n))}
      for(const ch of node.childNodes)copy(ch,e);
      dst.append(e);
    }
    for(const n of doc.body.childNodes)copy(n,out);
    return out.innerHTML
  }
  async function openPost(p){if(busy)return;if(!connected()){display('auth-status','Đăng nhập để mở và sửa bài viết cũ.','error');return}if(dirty&&!confirm('Bỏ nội dung chưa lưu để mở bài khác?'))return;setAdminView('posts');setBusy(true);try{const currentHead=await getHead();if(currentHead!==head){posts=await currentPosts(currentHead);trash=await currentTrash(currentHead);head=currentHead;p=posts.find(x=>x.path===p.path);if(!p)throw Error('Bài đã được thay đổi hoặc xóa.')}const text=await readFile(p.path,head),doc=new DOMParser().parseFromString(text,'text/html'),article=doc.querySelector('article.body');if(!article)throw Error('Không tìm thấy nội dung bài viết.');resetPending();editing={...p};$('sync-lock-panel').hidden=!p.wpId;$('sync-lock').checked=true;$('sync-lock').disabled=googleRole==='editor';for(const k of Object.keys(els))els[k].value=p[k]||'';const r=routeFromArticle(article,p.path,p);Object.assign(editing,r);setRoute(r);setExtraRoutes(r);setSchedule(schedule.extract(article,fileURL(p.path),SITE)||{});ed.innerHTML=safeBody(article.innerHTML,{base:fileURL(p.path)});savedRange=null;dirty=false;$('editor-title').textContent='Chỉnh sửa bài viết';$('edit-status').textContent='Đã tải';$('publish').textContent='Cập nhật bài viết';display('publish-status','');updateEditLocation(p.path);renderList();return true}catch(e){display('publish-status',e.message,'error');return false}finally{setBusy(false)}}
  async function connect(){if(!GITHUB_FALLBACK||busy||googleToken)return;const value=$('token').value.trim();$('token').value='';if(!/^github_pat_[A-Za-z0-9_]+$/.test(value)){display('auth-status','Dùng fine-grained token bắt đầu bằng github_pat_…','error');return}token=value;setBusy(true);display('auth-status','Đang kiểm tra quyền truy cập…');try{const who=await api('/user'),repo=await api('/repos/'+REPO);if(!repo.permissions?.push)throw Error('Tài khoản này chưa có quyền ghi vào repository.');checkSessionIdentity('github:'+who.login);const h=await getHead();if(editing&&dirty&&head&&h!==head)throw Error('Bài cũ có thể đã thay đổi. Tải bản nháp và mở lại bài từ GitHub trước khi sửa tiếp.');posts=await currentPosts(h);trash=await currentTrash(h);head=h;renderList();await loadSync(true);renderList();showSession('github:'+who.login,who.login+' · GitHub');}catch(e){token='';display('auth-status',e.message,'error')}finally{setBusy(false)}await openRequestedEdit()}
  function checkSessionIdentity(identity){
    if(sessionIdentity&&sessionIdentity!==identity)throw Error('Phiên trước thuộc tài khoản khác. Tải lại trang để đổi tài khoản.');
  }
  async function refreshStorage(){
    const out=$('storage-rows'),status=$('storage-status'),chart=$('storage-chart'),alerts=$('storage-alerts'),button=$('storage-refresh');
    out.replaceChildren();chart.replaceChildren();chart.hidden=true;alerts.replaceChildren();
    if(!googleToken){status.textContent='Đăng nhập Google HUCE để kiểm tra dung lượng.';return}
    button.disabled=true;status.textContent='Đang kiểm tra…';
    try{const r=await cms('/cms/storage-status');if(!connected())return;
      window.LTLSKTStorageDashboard.render(r,{out,chart,alerts});
      status.textContent='Kiểm tra: '+new Date(r.measuredAt).toLocaleString('vi-VN')+' · Dung lượng tệp, không phải băng thông hay lịch sử Git.';
    }catch(e){status.textContent='Không kiểm tra được: '+e.message;}finally{button.disabled=false;}
  }
  $('storage-refresh').onclick=refreshStorage;
  function canViewAudit(){return connected()&&!!googleToken&&googleRole==='admin'&&auditSupported}
  const auditManager=window.initAuditManager({cms,allowed:canViewAudit,session:()=>googleToken});
  function canManageMembers(){return connected()&&!!googleToken&&googleRole==='admin'&&membersSupported}
  let memberBusy=false;
  function renderMembers(data){
    const out=$('members-rows');out.replaceChildren();
    const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
    for(const m of data.members||[]){
      const tr=make('tr'),email=make('td',m.email),role=make('td'),status=make('td'),action=make('td');
      const badge=make('span',({active:'Đã kích hoạt',verified:'Chờ Admin duyệt',pending:'Chờ đăng nhập Google'})[m.status]||m.status,'storage-badge storage-'+(m.status==='active'?'ok':m.status==='verified'?'warning':'unavailable'));status.append(badge);
      if(m.protected||m.self){
        role.textContent=m.role==='admin'?'Admin':'Editor';action.textContent=m.protected?'Admin khởi tạo · Được bảo vệ':'Tài khoản của bạn';
      }else{
        const select=make('select');select.setAttribute('aria-label','Vai trò của '+m.email);for(const name of ['editor','admin'])select.append(new Option(name==='admin'?'Admin':'Editor',name));select.value=m.role;role.append(select);
        const btn=(label,call)=>{const b=make('button',label,'secondary');b.type='button';b.onclick=call;action.append(b);return b};
        btn('Lưu quyền',()=>{if(select.value!==m.role&&confirm('Đổi quyền '+m.email+' thành '+select.options[select.selectedIndex].text+'?'))mutateMember('role',{email:m.email,role:select.value,revision:m.revision})});
        if(m.status==='verified')btn('Duyệt kích hoạt',()=>{if(confirm('Kích hoạt '+m.email+' với quyền '+m.role+'?'))mutateMember('approve',{email:m.email,role:m.role,revision:m.revision})});
        const remove=btn('Thu hồi',()=>{if(confirm('Thu hồi quyền của '+m.email+'?'))mutateMember('remove',{email:m.email,revision:m.revision})});remove.classList.add('members-revoke');
      }
      tr.append(email,role,status,action);out.append(tr);
    }
    if(!out.children.length){const tr=make('tr'),td=make('td','Chưa có thành viên.');td.colSpan=4;tr.append(td);out.append(tr)}
  }
  async function memberRequest(op,data={}){
    if(!canManageMembers()||memberBusy)return false;
    const session=googleToken;memberBusy=true;
    $('members-refresh').disabled=true;$('members-form').inert=true;$('members-rows').inert=true;
    $('members-status').textContent=op==='list'?'Đang tải thành viên…':'Đang lưu…';
    try{
      const r=await cms('/members/'+op,data);if(!canManageMembers()||googleToken!==session)return false;
      renderMembers(r);$('members-status').textContent=op==='list'?(r.members?.length||0)+' thành viên':'Đã cập nhật quyền thành viên.';return true;
    }catch(e){if(googleToken===session){$('members-status').textContent=e.message;if(e.status===401||e.status===403)$('members-rows').replaceChildren()}return false}
    finally{memberBusy=false;$('members-refresh').disabled=false;$('members-form').inert=false;$('members-rows').inert=false}
  }
  function refreshMembers(){return memberRequest('list')}
  function mutateMember(op,data){return memberRequest(op,data)}
  $('members-refresh').onclick=refreshMembers;
  $('members-form').onsubmit=async e=>{e.preventDefault();const email=$('members-email').value.trim().toLowerCase(),role=$('members-role').value;if(!/@huce\.edu\.vn$/.test(email)){$('members-status').textContent='Chỉ chấp nhận tài khoản HUCE.';return}if(await mutateMember('invite',{email,role}))$('members-email').value=''};
  function showSession(identity,label,expires=0){
    sessionIdentity=identity;sessionReady=true;
    $('auth-chip').textContent=label;$('sync-admin-controls').hidden=!admin();$('fb-sync-admin-controls').hidden=googleRole!=='admin';$('banner-open').hidden=!(googleRole==='admin'&&bannerSupported);$('faculty-open').hidden=!['admin','editor'].includes(googleRole);
    $('login-screen').hidden=true;$('login-screen').inert=true;
    $('management-area').hidden=false;$('management-area').inert=false;enableDashboard();refreshStorage();
    clearTimeout(sessionTimer);
    if(Number.isFinite(expires)&&expires>0)sessionTimer=setTimeout(expireSession,Math.max(0,expires*1000-Date.now()));
  }
  function expireSession(){
    if(busy){sessionTimer=setTimeout(expireSession,1000);return}
    sectionManager.suspend();
    sessionReady=false;googleToken='';googleRole='';token='';syncConfig=null;fbSyncConfig=null;membersSupported=false;auditManager.reset();$('members-rows').replaceChildren();$('members-email').value='';
    for(const id of ['preview-dialog','link-dialog','youtube-dialog','table-dialog','merge-dialog','album-dialog','banner-dialog','faculty-dialog','structure-remove-dialog'])if($(id).open)$(id).close();
    $('management-area').hidden=true;$('management-area').inert=true;
    $('login-screen').hidden=false;$('login-screen').inert=false;$('google-help').hidden=true;
    display('auth-status','Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng cùng tài khoản để tiếp tục.');
    setBusy(false);
  }
  function disconnect(){
    if(busy)return;
    if((dirty||structureManager.dirty()||sectionManager.dirty())&&!confirm('Bạn có nội dung chưa lưu. Đăng xuất và bỏ bản soạn?'))return;
    auditManager.reset();sectionManager.reset();structureManager.reset();dirty=false;sessionReady=false;clearTimeout(sessionTimer);token='';googleToken='';googleRole='';rememberAutoSignIn(false);
    window.google?.accounts?.id?.cancel();window.google?.accounts?.id?.disableAutoSelect();location.reload();
  }
  function getData(){const d=Object.fromEntries(Object.entries(els).map(([k,e])=>[k,e.value.trim()]));const r=currentRoute();if(!d.title||!validDate(d.date)||!taxonomy.resolve(r))throw Error('Hãy nhập tiêu đề, ngày đăng và chuyên mục.');if(r.topic==='tong-quan')throw Error('Tổng quan chỉ hiển thị tự động.');Object.assign(d,r,{category:routeCategory(r),routes:selectedRoutes()});const n=getSchedule();schedule.marker(n,SITE);if(!ed.textContent.trim()&&!ed.querySelector('img,a,iframe'))throw Error('Bài viết chưa có nội dung.');return d}
  function safeFilename(name){const i=name.lastIndexOf('.'),ext=i>=0?name.slice(i+1).toLowerCase():'',base=slug(i>=0?name.slice(0,i):name).slice(0,60);if(!/^(pdf|jpe?g|png|webp|gif|docx?|xlsx?|pptx?|dwg|zip|csv)$/.test(ext))return null;return base+'.'+ext}
  function newID(){return crypto.randomUUID().replace(/-/g,'').slice(0,16)}
  function addFiles(files){prunePending();let size=[...pending.values()].reduce((n,a)=>n+a.file.size,0),errors=[];for(const file of files){const name=safeFilename(file.name);if(pending.size>=25||!name||file.size>10*1024*1024||!file.size||size+file.size>25*1024*1024){errors.push(file.name);continue}size+=file.size;const id=newID(),preview=URL.createObjectURL(file),path='assets/uploads/'+id+'-'+name;pending.set(id,{file,preview,path});const div=document.createElement('div');if(/\.(jpe?g|png|webp|gif)$/i.test(name)){const img=document.createElement('img');img.src=preview;img.alt=file.name;img.dataset.pending=id;div.append(img)}else{if(name.endsWith('.pdf'))div.className='wp-block-file';const a=document.createElement('a');a.href=preview;a.dataset.pending=id;a.textContent=file.name;div.append(a)}insertNode(div);insertNode(document.createElement('br'))}renderFiles();if(errors.length)display('publish-status','Tệp không hợp lệ hoặc vượt giới hạn: '+errors.join(', '),'error')}
  async function encodeFile(file){return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)})}
  async function uploadFile(item){throw Error('Hãy đăng nhập Google HUCE để lưu tệp vào kho riêng.')}
  function pageTemplate(p,body){const root='../'.repeat(p.path.split('/').length-1);return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(p.title)+' | Lý thuyết và Lịch sử Kiến trúc – HUCE</title><link rel="stylesheet" href="'+root+'assets/articles.css?v=album-table-1"><script defer src="'+root+'assets/album.js"></script><link rel="icon" type="image/jpeg" sizes="180x180" href="'+root+'assets/department-logo.jpg"><link rel="stylesheet" href="'+root+'assets/site-theme.css?v=6"></head><body><div class="utility"><div class="wrap"><span>Trường Đại học Xây dựng Hà Nội · Khoa Kiến trúc và Quy hoạch đô thị</span><span>HUCE</span></div></div><header class="brand"><div class="wrap"><a class="wordmark" href="'+root+'index.html" aria-label="Trang chủ"><img src="'+root+'assets/department-logo.jpg" width="60" height="60" alt="Logo bộ môn"></a><div class="brandname">NHÓM CHUYÊN MÔN<br>LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>Department of Theory and History of Architecture</small></div></div></header><nav class="nav" aria-label="Điều hướng chính"><div class="wrap"><a href="'+root+'index.html">Trang chủ</a><a href="'+root+'thong-tin-chung/">Thông tin chung</a><a href="'+root+'dao-tao/">Đào tạo</a><a href="'+root+'nghien-cuu/">Nghiên cứu khoa học</a><a href="'+root+'kien-truc-muon-noi/">Kiến trúc muôn nơi</a><a class="searchbtn" href="'+root+'tim-kiem/"><span class="search-icon" aria-hidden="true"></span>Tìm kiếm</a><a class="admin-login" href="'+root+'admin/">Đăng nhập quản trị</a></div></nav><main class="wrap"><a class="back" href="'+root+'tin-tuc/">← Tất cả thông báo</a><div class="heading"><div class="type">'+esc(p.category)+'</div><h1>'+esc(p.title)+'</h1><div class="meta"><time datetime="'+p.date+'">'+dateText(p.date)+'</time> · Nhóm chuyên môn LTLSKT</div></div><div class="layout"><article class="body">'+body+'</article><aside class="source"><h2>Thông báo</h2><p>Tra cứu các thông báo khác của Nhóm chuyên môn.</p><a href="'+root+'tin-tuc/">Xem tất cả thông báo →</a></aside></div></main><footer class="footer"><div class="wrap"><div><strong>Nhóm chuyên môn Lý thuyết và Lịch sử Kiến trúc</strong><p>Khoa Kiến trúc và Quy hoạch đô thị · Trường Đại học Xây dựng Hà Nội</p><p>Liên hệ: <a href="mailto:bm.ltlskt@huce.edu.vn">bm.ltlskt@huce.edu.vn</a></p></div><nav aria-label="Liên kết cuối trang"><a href="'+root+'thong-tin-chung/">Thông tin chung</a><a href="'+root+'dao-tao/">Đào tạo</a><a href="'+root+'nghien-cuu/">Nghiên cứu khoa học</a><a href="'+root+'kien-truc-muon-noi/">Kiến trúc muôn nơi</a><a id="noi-bo" href="https://drive.google.com/">Tài nguyên nội bộ (Google Drive)</a><a href="'+root+'admin/">Quản lý website</a></nav></div></footer></body></html>'}
  const hrefFor=p=>p.path.replace(/index\.html$/,'');
  function homeMarkup(p){const [y,m,d]=p.date.split('-');return '<article class="notice"><time datetime="'+p.date+'">'+d+'<small>TH'+m+' · '+y+'</small></time><div><small>'+esc(p.category.toUpperCase())+'</small><h3><a href="'+esc(hrefFor(p))+'">'+esc(p.shortTitle||p.title)+'</a></h3><p>'+esc(p.summary||'Xem bài viết')+'</p></div></article>'}
  function archiveMarkup(p){return '<article class="item" data-category="'+esc(p.category)+'"><time datetime="'+p.date+'">'+dateText(p.date)+'</time><div><span class="type">'+esc(p.category)+'</span><a href="../'+esc(hrefFor(p))+'">'+esc(p.title)+'</a></div></article>'}
  function updateLists(home,archive,list){
    const h=new DOMParser().parseFromString(home,'text/html'),a=new DOMParser().parseFromString(archive,'text/html');
    const notices=h.querySelector('#notices'),all=h.querySelector('#thong-bao .section-head a'),listing=a.querySelector('.listing'),count=a.querySelector('#count'),cats=a.querySelector('#category');
    if(!notices||!all||!listing||!count||!cats)throw Error('Bố cục trang chủ hoặc danh mục đã thay đổi. Không ghi đè.');
    notices.innerHTML=list.slice(0,4).map(homeMarkup).join('');all.textContent='Tất cả '+list.length+' bài ↗';listing.innerHTML=list.map(archiveMarkup).join('');count.textContent=list.length+' thông báo';
    const range=a.querySelector('.heading .muted');if(range&&list.length)range.textContent=dateText(list[list.length-1].date)+' – '+dateText(list[0].date)+' · '+list.length+' bài viết';
    cats.replaceChildren();let o=document.createElement('option');o.value='';o.textContent='Tất cả chủ đề';cats.append(o);for(const c of [...new Set(list.map(p=>p.category))].sort((x,y)=>x.localeCompare(y,'vi'))){o=document.createElement('option');o.textContent=c;cats.append(o)}
    return {home:'<!doctype html>\n'+h.documentElement.outerHTML,archive:'<!doctype html>\n'+a.documentElement.outerHTML}
  }
  async function publish(event){event.preventDefault();if(!connected()||busy||editBlocked)return;let data;try{data=getData()}catch(e){display('publish-status',e.message,'error');return}setBusy(true);display('publish-status','Đang kiểm tra phiên bản mới nhất…');try{
    if(googleToken){await publishGoogle(data);return;}
    const h=await getHead();if(h!==head)throw Error('Repository đã có cập nhật khác trong lúc anh/chị soạn bài. Tải bản nháp, làm mới trang rồi mở lại để tránh ghi đè.');
    const latest=await currentPosts(h),removed=await currentTrash(h);let path=editing?.path;
    if(editing&&!latest.some(x=>x.path===path))throw Error('Bài đã thay đổi hoặc không còn tồn tại.');
    if(!path){const base=data.date.replace(/-/g,'/')+'/'+slug(data.title);path=base+'/index.html';let n=2;while(latest.some(x=>x.path===path)||removed.items.some(x=>x.post.path===path)||removed.purged.some(x=>x.path===path)||await maybeExists(path,h))path=base+'-'+n+++'/index.html'}
    if(!validPath(path))throw Error('Đường dẫn bài viết không hợp lệ.');
    const p={...(editing||{}),...data,path,updated:new Date().toISOString(),...(editing?.wpId?{syncLocked:$('sync-lock').checked}:{source:'github'})},next=sortPosts([...latest.filter(x=>x.path!==path),p]);
    const [home,archive,base]=await Promise.all([readFile('index.html',h),readFile('tin-tuc/index.html',h),api(apiPath('git/commits/'+h))]);
    const linked=updateLists(home,archive,next),body=withScheduleMarker(withRouteMarker(safeBody(ed.innerHTML,{mode:'publish',path,base:SITE.href}),data),getSchedule());
    const bodyDoc=new DOMParser().parseFromString('<body>'+body+'</body>','text/html');
    // New local PDFs get an in-page viewer, just like imported WordPress attachments.
    for(const b of bodyDoc.querySelectorAll('.wp-block-file')){if(b.querySelector('iframe'))continue;const a=b.querySelector('a[href]');if(!a)continue;try{const u=new URL(a.getAttribute('href'),fileURL(path));if(isStoragePDF(u)){const f=bodyDoc.createElement('iframe');f.className='pdf-preview';f.src=a.getAttribute('href')+'#view=FitH';f.title=a.textContent||'Tài liệu PDF';f.loading='lazy';b.prepend(f)}}catch{}}
    const docText=pageTemplate(p,bodyDoc.body.innerHTML);
    const entries=[];const ids=new Set([...ed.querySelectorAll('[data-pending]')].map(x=>x.dataset.pending));
    for(const id of ids){const item=pending.get(id);if(!item)continue;display('publish-status','Đang tải tệp '+item.file.name+'…');entries.push(await uploadFile(item))}
    const texts={[path]:docText,'data/posts.json':JSON.stringify(next,null,2)+'\n','index.html':linked.home,'tin-tuc/index.html':linked.archive};
    if(p.wpId&&!p.syncLocked){const state=JSON.parse(await readFile('data/wp-sync-state.json',h));if(!state.posts[String(p.wpId)])throw Error('Thiếu thông tin đồng bộ. Khóa bài trước khi lưu.');const raw=new TextEncoder().encode(docText),prefix=new TextEncoder().encode('blob '+raw.length+'\0'),joined=new Uint8Array(prefix.length+raw.length);joined.set(prefix);joined.set(raw,prefix.length);const digest=await crypto.subtle.digest('SHA-1',joined);state.posts[String(p.wpId)].localBlob=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');texts['data/wp-sync-state.json']=JSON.stringify(state,null,2)+'\n';}
    for(const [key,content] of Object.entries(texts))entries.push({path:key,mode:'100644',type:'blob',content});
    display('publish-status','Đang lưu bài và cập nhật trang chủ…');const tree=await api(apiPath('git/trees'),'POST',{base_tree:base.tree.sha,tree:entries});
    const c=await api(apiPath('git/commits'),'POST',{message:(editing?'Cập nhật: ':'Đăng bài: ')+data.title.slice(0,160),tree:tree.sha,parents:[h]});
    if(await getHead()!==h)throw Error('Có cập nhật khác trong khi đăng. Bài chưa xuất bản; tải lại trước khi thử lại.');
    await api(apiPath('git/refs/heads/'+BRANCH),'PATCH',{sha:c.sha,force:false});
    posts=next;head=c.sha;editing=p;updateEditLocation(p.path);routeFromArticle(bodyDoc.body,path,p);schedule.extract(bodyDoc.body,fileURL(path),SITE);ed.innerHTML=safeBody(bodyDoc.body.innerHTML,{base:fileURL(path)});resetPending();dirty=false;savedRange=null;$('editor-title').textContent='Chỉnh sửa bài viết';$('edit-status').textContent='Đã lưu';$('publish').textContent='Cập nhật bài viết';display('publish-status','Đã lưu thành công trên GitHub. GitHub Pages đang phát hành; bài sẽ xuất hiện sau khi triển khai.','ok');const link=document.createElement('a');link.href=fileURL(path);link.target='_blank';link.rel='noopener noreferrer';link.textContent=' Mở bài viết ↗';$('publish-status').append(link);renderList();
  }catch(e){display('publish-status',e.message+' Nội dung đang soạn vẫn được giữ trong trang.','error')}finally{setBusy(false)}}
  function preview(){try{const p=getData(),target=$('preview-content');target.replaceChildren();const h=document.createElement('h1');h.textContent=p.title;const m=document.createElement('p');m.className='meta';m.textContent=dateText(p.date)+' · '+taxonomy.routes(p).map(routeLabel).join(' · ');const b=document.createElement('div');b.innerHTML=safeBody(ed.innerHTML,{mode:'edit'});target.append(h,m);const facts=schedule.factsFor(getSchedule());if(facts.length){const section=document.createElement('section');const heading=document.createElement('h2');heading.textContent='Thông tin chính';section.append(heading);for(const [k,v] of facts){const row=document.createElement('p');row.textContent=k+': '+v;section.append(row)}target.append(section)}target.append(b);window.LTLSKTYoutube?.render(b);$('preview-dialog').showModal()}catch(e){display('publish-status',e.message,'error')}}
  function saveDraft(){try{const draft={version:1,...Object.fromEntries(Object.entries(els).map(([k,e])=>[k,e.value])),...currentRoute(),routes:selectedRoutes(),schedule:getSchedule(),body:safeBody(ed.innerHTML,{mode:'edit'}),path:editing?.path||null,baseHead:editing?head:null};const d=new DOMParser().parseFromString('<body>'+draft.body+'</body>','text/html');for(const e of d.querySelectorAll('[data-pending]')){const a=pending.get(e.dataset.pending);e.replaceWith(d.createTextNode('[Đính kèm lại: '+(a?.file.name||'tệp')+']'))}draft.body=d.body.innerHTML;const u=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=u;link.download='ban-nhap-'+slug(draft.title||'bai-moi')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(u),3000);display('publish-status','Bản nháp đã được tải xuống. Tệp đính kèm chưa đăng cần chọn lại khi mở bản nháp.','ok')}catch(e){display('publish-status',e.message,'error')}}
  async function loadDraft(file){if(!file)return;if(dirty&&!confirm('Mở bản nháp và thay nội dung đang soạn?'))return;try{const d=JSON.parse(await file.text());if(d.version!==1||typeof d.body!=='string')throw Error('Không phải bản nháp của trang quản trị.');const target=validPath(d.path)&&posts.find(x=>x.path===d.path)||null;if(target&&!connected())throw Error('Kết nối GitHub trước khi mở bản nháp của bài cũ.');if(target&&d.baseHead!==head)throw Error('Repository đã thay đổi kể từ khi lưu bản nháp bài cũ. Mở bài hiện tại rồi sao chép nội dung cần sửa thủ công để tránh ghi đè.');resetPending();editing=target;$('sync-lock-panel').hidden=!editing?.wpId;$('sync-lock').checked=true;$('sync-lock').disabled=googleRole==='editor';for(const k of Object.keys(els))els[k].value=String(d[k]||'');setRoute(taxonomy.resolve(d)?d:taxonomy.locate(d));setExtraRoutes(d);let restoredSchedule=d.schedule;if(restoredSchedule===undefined&&target){const original=new DOMParser().parseFromString(await readFile(target.path,head),'text/html').querySelector('article.body');if(!original)throw Error('Không thể kiểm tra mốc thời gian bài cũ.');restoredSchedule=schedule.extract(original,fileURL(target.path),SITE)}setSchedule(restoredSchedule||{});ed.innerHTML=safeBody(d.body);$('editor-title').textContent=editing?'Chỉnh sửa bài viết':'Bài viết mới';$('publish').textContent=editing?'Cập nhật bài viết':'Đăng bài viết';markDirty();renderList()}catch(e){display('publish-status',e.message,'error')}}
  async function loadSync(authenticated=false){
    if(!authenticated)return;
    try{const get=async path=>JSON.parse(await readFile(path,head));
      const [cfg,state]=await Promise.all([get('data/wp-sync-config.json'),get('data/wp-sync-state.json')]);if(typeof cfg.enabled!=='boolean')throw Error();syncConfig=cfg; $('sync-info').textContent=cfg.enabled?'Đồng bộ tự động: BẬT':'Đồng bộ tự động: TẮT';$('sync-toggle').textContent=cfg.enabled?'Tắt đồng bộ':'Bật đồng bộ';const r=state.lastResult;$('sync-result').textContent=r?'Nhật ký đã lưu: '+new Date(r.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · Mới '+r.new+' · Sửa '+r.updated+' · Khóa '+r.locked+' · Không còn công khai '+r.missing+' · Lỗi '+r.errors+(r.remaining!=null?' · Còn '+r.remaining+' bài':'')+'. Xem Actions để biết lần kiểm tra mới nhất.':'';if(!busy)$('sync-toggle').disabled=!connected()||!admin();
    }catch{$('sync-info').textContent='Không tải được trạng thái đồng bộ.';}
    try{
      const [cfg,state]=await Promise.all(['data/fb-sync-config.json','data/fb-sync-state.json'].map(p=>readFile(p,head).then(JSON.parse)));
      if(typeof cfg.enabled!=='boolean')throw Error('Cấu hình không hợp lệ');
      try{fbPublishState=JSON.parse(await readFile('data/fb-publish-state.json',head)).posts||{}}catch{fbPublishState={}};fbSyncConfig=cfg;const connected=state.status==='connected';const queue=posts.filter(p=>p.facebookPublishRequested);const sent=queue.filter(p=>fbPublishState[p.path]?.status==='published').length,waiting=queue.filter(p=>!fbPublishState[p.path]).length;$('fb-publish-result').textContent='Website → Facebook: Đã đăng '+sent+' · Chờ đăng '+waiting+' · Cần kiểm tra '+(queue.length-sent-waiting)+'.';
      $('fb-sync-info').textContent=!cfg.enabled?'Đồng bộ tự động: TẮT':connected?'Đồng bộ tự động: BẬT · Đã kết nối':state.status==='connection-error'?'Cần kiểm tra lại kết nối Meta hoặc kho lưu trữ':'Chờ kết nối Meta Page Access Token';
      $('fb-sync-info').className='status '+(cfg.enabled&&connected?'ok':cfg.enabled?'warning':'');
      $('fb-sync-toggle').textContent=cfg.enabled?'Tắt đồng bộ':'Bật đồng bộ';
      $('fb-sync-connect').hidden=connected;
      const r=state.lastResult;
      $('fb-sync-result').textContent=r?'Lần kiểm tra: '+new Date(r.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · Mới '+r.new+' · Bỏ qua link website '+r.wordpress+' · Trùng '+r.duplicate+' · Bài chia sẻ/không rõ nguồn '+r.shared+' · Không công khai '+r['not-public']+' · Lỗi '+r.errors+' · Còn '+r.remaining+' bài.':'Chưa có lượt lấy bài qua API Facebook.';
    }catch{$('fb-sync-info').textContent='Chưa tải được cấu hình Facebook.';}
  }
  async function toggleFbSync(){
    if(!connected()||googleRole!=='admin'||busy||!fbSyncConfig)return;
    const enabled=!fbSyncConfig.enabled;if(!confirm(enabled?'Bật đồng bộ tự động từ Facebook?':'Tạm dừng lấy bài từ Facebook?'))return;
    setBusy(true);try{const r=await cms('/cms/sync',{expectedHead:head,source:'facebook',enabled});head=r.head;await loadSync(true);display('fb-sync-action-status','Đã lưu cấu hình.','ok')}catch(e){display('fb-sync-action-status',e.message,'error')}finally{setBusy(false)}
  }
  async function toggleSync(){
    if(!connected()||!admin()||busy||!syncConfig)return;
    const enabled=!syncConfig.enabled;if(!confirm(enabled?'Bật đồng bộ tự động từ WordPress?':'Tạm dừng lấy bài từ WordPress?'))return;
    setBusy(true);try{if(googleToken){const r=await cms('/cms/sync',{expectedHead:head,enabled});head=r.head;await loadSync(true);display('sync-action-status','Đã lưu cấu hình.','ok');return;}const h=await getHead();if(h!==head)throw Error('Repository đã thay đổi. Tải bản nháp và làm mới trước khi đổi cài đặt.');const cfg=JSON.parse(await readFile('data/wp-sync-config.json',h)),r=await api(fileRoute('data/wp-sync-config.json',h));cfg.enabled=enabled;const bytes=new TextEncoder().encode(JSON.stringify(cfg,null,2)+'\n');const updated=await api(apiPath('contents/data/wp-sync-config.json'),'PUT',{message:enabled?'Bật đồng bộ WordPress':'Tắt đồng bộ WordPress',sha:r.sha,branch:BRANCH,content:btoa(String.fromCharCode(...bytes))});head=updated.commit.sha;await loadSync(true);display('sync-action-status','Đã lưu cấu hình.','ok')}catch(e){display('sync-action-status',e.message,'error')}finally{setBusy(false)}
  }
  async function connectGoogle(result){
    if(busy||token||sessionReady||!result?.credential)return;$('google-help').hidden=true;googleToken=result.credential;setBusy(true);display('auth-status','Đang xác minh tài khoản…');
    try{const info=await cms('/session');if(info.enrollmentOnly){$('google-help').hidden=!!info.awaitingApproval;throw Error(info.awaitingApproval?'Đã xác minh tài khoản Google HUCE. Hãy liên hệ Admin để duyệt kích hoạt.':'Tài khoản chưa được kích hoạt. Vui lòng xác minh tài khoản.');}if(!info.publishingAvailable||!['admin','editor'].includes(info.role))throw Error('Chức năng xuất bản Google chưa triển khai xong.');
      checkSessionIdentity(info.email);googleRole=info.role;fbPublishSupported=info.editorFeatures?.includes('facebook-publish-v1')===true;membersSupported=info.editorFeatures?.includes('members-v1')===true;auditSupported=info.editorFeatures?.includes('audit-v1')===true;sectionSupported=info.editorFeatures?.includes('section-v1')===true;structureSupported=info.editorFeatures?.includes('structure-v1')===true;structureArrange=info.editorFeatures?.includes('structure-v2')===true;facultySupported=info.editorFeatures?.includes('faculty-v2')===true;albumSupported=info.editorFeatures?.includes('table-album-v1')===true;bannerSupported=info.editorFeatures?.includes('banner-v1')===true;formatSupported=info.editorFeatures?.includes('text-format-v1')===true;const h=await getHead(),stale=!!(editing&&head&&head!==h);posts=await currentPosts(h);trash=await currentTrash(h);if(!stale)head=h;trashView=false;
      renderList();await loadSync(true);renderList();showSession(info.email,info.email+' · '+(googleRole==='admin'?'Admin':'Editor'),info.expires);rememberAutoSignIn($('remember-session').checked);window.google?.accounts?.id?.cancel();if(stale)display('publish-status','Website đã thay đổi trong thời gian đăng xuất. Tải bản nháp nếu cần và mở lại bài trước khi lưu.','error');
    }catch(e){googleToken='';googleRole='';if(e.status===401||e.status===403){rememberAutoSignIn(false);$('remember-session').checked=false}display('auth-status',e.message,'error')}finally{setBusy(false)}
    await openRequestedEdit();
  }
  window.addEventListener('load',()=>{if(window.google?.accounts?.id){const keep=remembered();google.accounts.id.initialize({client_id:CLIENT,hd:'huce.edu.vn',auto_select:keep,callback:connectGoogle});google.accounts.id.renderButton($('google-button'),{theme:'outline',size:'large',text:'signin_with',locale:'vi'});if(keep&&!connected()&&!busy)google.accounts.id.prompt();}else display('auth-status','Không tải được Google Identity. Kiểm tra mạng rồi tải lại trang.'+(GITHUB_FALLBACK?' Có thể dùng GitHub dự phòng.':''),'error')});
  function serializeBody(html){const doc=new DOMParser().parseFromString('<body>'+html+'</body>','text/html');for(const div of doc.querySelectorAll('.wp-block-file')){if(div.querySelector('iframe'))continue;const a=div.querySelector('a[href]');if(!a)continue;try{const u=new URL(a.href);if(isStoragePDF(u)){const f=doc.createElement('iframe');f.src=u.href+'#view=FitH';f.title=a.textContent;div.prepend(f)}}catch{}}
    function node(n){if(n.nodeType===Node.TEXT_NODE)return n.nodeValue;if(n.nodeType!==Node.ELEMENT_NODE)return null;const attrs={};for(const k of ['href','src','alt','title','class','colspan','rowspan'])if(n.hasAttribute(k))attrs[k]=n.getAttribute(k);return {tag:n.tagName.toLowerCase(),attrs,children:[...n.childNodes].map(node).filter(x=>x!==null)}}return [...doc.body.childNodes].map(node).filter(x=>x!==null);}
  async function publishGoogle(data){if(!albumSupported&&ed.querySelector('.cms-album,.cms-table'))throw Error('Worker đang cập nhật. Tải lại trang sau khi triển khai xong để lưu đúng album và bảng.');const body=safeBody(ed.innerHTML,{mode:'publish',base:SITE.href});if(!formatSupported&&/cms-(?:text|color)-/.test(body))throw Error('Worker đang cập nhật. Tải lại trang để giữ định dạng chữ và căn lề.');const attachments=[];for(const id of new Set([...ed.querySelectorAll('[data-pending]')].map(x=>x.dataset.pending))){const item=pending.get(id);if(!item)continue;display('publish-status','Đang chuẩn bị '+item.file.name+'…');attachments.push({path:item.path,content:await encodeFile(item.file)})}
    const result=await cms('/cms/publish',{expectedHead:head,path:editing?.path||null,post:{...data,syncLocked:$('sync-lock').checked,facebookPublish:!editing&&fbPublishSupported&&$('fb-publish').checked},nodes:serializeBody(withScheduleMarker(withRouteMarker(body,data),getSchedule())),attachments});
    posts=verifyPosts(result.posts);trash=result.trash;head=result.head;editing={...result.post,section:data.section,topic:data.topic,subtopic:data.subtopic,routes:data.routes};updateEditLocation(editing.path);const updatedBody=body.replace(/(?:https:\/\/manhtringuyen\.github\.io\/ltlskt-website\/|(?:\.\.\/)*)?(assets\/uploads\/[A-Za-z0-9._-]+)/g,(m,p)=>result.attachmentURLs?.[p]||m);ed.innerHTML=safeBody(updatedBody,{mode:'edit',base:SITE.href});resetPending();dirty=false;savedRange=null;$('editor-title').textContent='Chỉnh sửa bài viết';$('edit-status').textContent='Đã lưu';$('publish').textContent='Cập nhật bài viết';$('sync-lock-panel').hidden=!editing.wpId;display('publish-status',result.post.facebookPublishRequested?'Đã lưu trên GitHub. Bài được xếp hàng đăng Facebook sau khi website phát hành.':'Đã lưu trên GitHub. Đợi GitHub Pages phát hành.','ok');renderList();
  }
  function renderTrash(list,q){let n=0;for(const x of trash.items){const p=x.post;if(!norm(p.title+' '+p.date+' '+p.category).includes(q))continue;n++;const d=document.createElement('div');d.className='trash-entry';const name=document.createElement('strong');name.textContent=p.title;const small=document.createElement('small');small.textContent='Đã xóa '+new Date(x.deletedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});d.append(small,name);const restore=document.createElement('button');restore.type='button';restore.className='secondary';restore.textContent='Khôi phục';restore.onclick=()=>trashAction('restore',p);d.append(restore);if(googleRole==='admin'){const purge=document.createElement('button');purge.type='button';purge.className='secondary danger';purge.textContent='Bỏ khỏi thùng rác';purge.onclick=()=>trashAction('purge',p);d.append(purge)}list.append(d)}$('list-info').textContent=n+' / '+trash.items.length+' bài trong thùng rác';}
  async function trashAction(action,p){if(!googleToken||busy||!p)return;if(dirty&&editing?.path!==p.path){display('trash-status','Hãy lưu hoặc bỏ bản nháp trước khi thao tác thùng rác.','error');return;}if(dirty&&!confirm('Bỏ nội dung đang soạn chưa lưu?'))return;const prompts={trash:'Chuyển bài vào thùng rác? Bài sẽ không còn công khai sau khi triển khai.',restore:'Khôi phục bài lên website công khai?',purge:'Bỏ bài khỏi thùng rác? Không thể khôi phục bằng module này; lịch sử GitHub vẫn còn.'};if(!confirm(prompts[action]+'\n'+p.title))return;
    setBusy(true);try{const r=await cms('/cms/'+action,{expectedHead:head,path:p.path});posts=verifyPosts(r.posts);trash=r.trash;head=r.head;dirty=false;resetPending();if(editing?.path===p.path){updateEditLocation(null);editing=null;for(const k of ['title','shortTitle','summary'])els[k].value='';ed.replaceChildren();els.date.value=today();els.category.value='Đào tạo';setRoute();extraRoutes.replaceChildren();setSchedule();savedRange=null;$('edit-status').textContent='';$('editor-title').textContent='Bài viết mới';$('publish').textContent='Đăng bài viết';$('sync-lock-panel').hidden=true;}display('trash-status',action==='trash'?'Đã chuyển vào thùng rác.':action==='restore'?'Đã khôi phục.':'Đã bỏ khỏi thùng rác.','ok');renderList();}catch(e){display('trash-status',e.message,'error')}finally{setBusy(false)}
  }
  // Tables: logical grid includes the cells covered by colspan/rowspan.
  let activeCell=null,activeAlbum=null;
  const cellAt=(r,c)=>{const cell=document.createElement(r?'th':'td');cell.append(document.createElement('br'));return cell};
  function tableGrid(table){
    const rows=[...table.rows],grid=rows.map(()=>[]),positions=new Map();
    for(let r=0;r<rows.length;r++)for(const cell of rows[r].cells){
      let c=0;while(grid[r][c])c++;
      const rs=Math.min(cell.rowSpan||1,rows.length-r),cs=cell.colSpan||1;
      positions.set(cell,{r,c,rs,cs});
      for(let y=r;y<r+rs;y++)for(let x=c;x<c+cs;x++){if(grid[y][x])throw Error('Bảng có cấu trúc ô không hợp lệ.');grid[y][x]=cell}
    }
    return {rows,grid,positions,width:Math.max(0,...grid.map(r=>r.length))};
  }
  function focusCell(cell){activeCell=cell;activeAlbum=null;refreshContext();if(cell?.isConnected){const r=document.createRange();r.selectNodeContents(cell);r.collapse(true);ed.focus();const sel=window.getSelection();sel.removeAllRanges();sel.addRange(r);storeSelection()}}
  function refreshContext(){
    if(!ed.contains(activeCell))activeCell=null;if(!ed.contains(activeAlbum))activeAlbum=null;
    $('table-tools').hidden=!activeCell;$('album-tools').hidden=!activeAlbum;
    if(activeCell){$('cell-align').value=[...activeCell.classList].find(x=>x.startsWith('cms-align-'))?.slice(10)||'left';$('cell-width').value=([...activeCell.classList].find(x=>x.startsWith('cms-w-'))?.slice(6)||'')+([...activeCell.classList].some(x=>x.startsWith('cms-w-'))?'%':'')}
  }
  function insertBlock(block){
    if(block.tagName==='TABLE'){const wrap=document.createElement('div');wrap.className='cms-table-wrap';wrap.append(block);block=wrap}
    restoreSelection();let n=window.getSelection()?.anchorNode;
    if(n&&ed.contains(n)){while(n.parentNode&&n.parentNode!==ed&&n!==ed)n=n.parentNode;if(n!==ed&&n.parentNode===ed)n.after(block);else if(n===ed){const i=window.getSelection().anchorOffset;ed.insertBefore(block,ed.childNodes[i]||null)}else ed.append(block)}
    else ed.append(block);
    const p=document.createElement('p');p.append(document.createElement('br'));block.after(p);
    savedRange=document.createRange();savedRange.setStart(p,0);savedRange.collapse(true);markDirty();renderFiles();
  }
  function makeTable(rows,cols,header,values=[]){const t=document.createElement('table');t.className='cms-table';const body=t.createTBody();for(let r=0;r<rows;r++){const tr=body.insertRow();for(let c=0;c<cols;c++){const cell=cellAt(header&&r===0,c);if(values[r]?.[c]!=null)cell.textContent=values[r][c];tr.append(cell)}}return t}
  function tablePreview(){const rows=Math.max(1,Math.min(50,Number($('table-rows').value)||1)),cols=Math.max(1,Math.min(12,Number($('table-cols').value)||1));const t=makeTable(Math.min(rows,8),cols,$('table-header').checked);$('table-preview').replaceChildren(t)}
  $('insert-table').onmousedown=e=>e.preventDefault();$('insert-table').onclick=()=>{storeSelection();tablePreview();$('table-dialog').showModal()};
  for(const id of ['table-rows','table-cols','table-header'])$(id).oninput=tablePreview;
  $('cancel-table').onclick=()=>$('table-dialog').close();
  $('apply-table').onclick=()=>{const r=Number($('table-rows').value),c=Number($('table-cols').value);if(!Number.isInteger(r)||!Number.isInteger(c)||r<1||r>50||c<1||c>12)return;const t=makeTable(r,c,$('table-header').checked);$('table-dialog').close();insertBlock(t);focusCell(t.rows[0].cells[0])};
  function atColumn(row,c,g,newCell){const next=[...row.cells].find(x=>g.positions.get(x)?.c>=c);row.insertBefore(newCell,next||null)}
  function tableAction(action){
    if(!activeCell||!ed.contains(activeCell))return;
    const table=activeCell.closest('table');table.classList.add('cms-table');const g=tableGrid(table),p=g.positions.get(activeCell);let target=activeCell;
    if(action==='delete'){if(!confirm('Xóa toàn bộ bảng?'))return;(table.parentElement.classList.contains('cms-table-wrap')?table.parentElement:table).remove();activeCell=null;savedRange=null;markDirty();refreshContext();return}
    if(action==='merge'){$('merge-rows').value=1;$('merge-cols').value=2;display('merge-status','');$('merge-dialog').showModal();return}
    if(action==='split'){
      if(p.rs===1&&p.cs===1)return;
      activeCell.rowSpan=1;activeCell.colSpan=1;
      for(let r=p.r;r<p.r+p.rs;r++)for(let c=p.c;c<p.c+p.cs;c++)if(r!==p.r||c!==p.c)atColumn(g.rows[r],c,g,cellAt(activeCell.tagName==='TH',c));
    }else if(action==='row-add'){
      if(g.rows.length>=50)throw Error('Tối đa 50 hàng.');
      const i=p.r+p.rs,covered=new Set(),tr=table.insertRow(i);
      for(const [c,x] of g.positions)if(x.r<i&&x.r+x.rs>i){c.rowSpan=x.rs+1;for(let k=x.c;k<x.c+x.cs;k++)covered.add(k)}
      for(let c=0;c<g.width;c++)if(!covered.has(c))tr.append(cellAt(false,c));
    }else if(action==='row-del'){
      if(g.rows.length===1){if(confirm('Xóa toàn bộ bảng?')){(table.parentElement.classList.contains('cms-table-wrap')?table.parentElement:table).remove();activeCell=null;markDirty();refreshContext()}return}
      const i=p.r;
      for(const [c,x] of g.positions)if(x.r<i&&x.r+x.rs>i)c.rowSpan=x.rs-1;
      for(const c of [...g.rows[i].cells]){const x=g.positions.get(c);if(x.rs>1&&g.rows[i+1]){c.rowSpan=x.rs-1;atColumn(g.rows[i+1],x.c,g,c)}}
      g.rows[i].remove();target=table.rows[Math.min(i,table.rows.length-1)]?.cells[0]||table.querySelector('td,th')
    }else if(action==='col-add'){
      if(g.width>=12)throw Error('Tối đa 12 cột.');
      const i=p.c+p.cs,expanded=new Set();
      for(let r=0;r<g.rows.length;r++){const left=g.grid[r][i-1],right=g.grid[r][i];if(left&&left===right){if(!expanded.has(left)){left.colSpan=g.positions.get(left).cs+1;expanded.add(left)}}else atColumn(g.rows[r],i,g,cellAt([...g.rows[r].cells].every(x=>x.tagName==='TH'),i))}
    }else if(action==='col-del'){
      if(g.width===1){if(confirm('Xóa toàn bộ bảng?')){(table.parentElement.classList.contains('cms-table-wrap')?table.parentElement:table).remove();activeCell=null;markDirty();refreshContext()}return}
      const i=p.c,affected=new Set(g.grid.map(r=>r[i]).filter(Boolean));
      for(const c of affected){const x=g.positions.get(c);if(x.cs>1)c.colSpan=x.cs-1;else c.remove()}
      target=table.querySelector('td,th')
    }else if(action==='header'){
      const row=g.rows[p.r],tag=[...row.cells].every(x=>x.tagName==='TH')?'td':'th';
      for(const c of [...row.cells]){const d=document.createElement(tag);for(const a of c.attributes)d.setAttribute(a.name,a.value);d.append(...c.childNodes);c.replaceWith(d);if(c===target)target=d}
    }
    markDirty();focusCell(target);
  }
  document.querySelectorAll('[data-table]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{try{tableAction(b.dataset.table)}catch(e){display('publish-status',e.message,'error')}}});
  $('cancel-merge').onclick=()=>$('merge-dialog').close();
  $('apply-merge').onclick=()=>{
    try{if(!activeCell||!ed.contains(activeCell))throw Error('Chọn lại ô.');const t=activeCell.closest('table'),g=tableGrid(t),p=g.positions.get(activeCell),nr=Number($('merge-rows').value),nc=Number($('merge-cols').value);
      if(!Number.isInteger(nr)||!Number.isInteger(nc)||nr<1||nc<1||p.r+nr>g.rows.length||p.c+nc>g.width)throw Error('Vùng gộp vượt quá bảng.');
      const cells=new Set();for(let r=p.r;r<p.r+nr;r++)for(let c=p.c;c<p.c+nc;c++){const cell=g.grid[r][c];if(!cell)throw Error('Vùng gộp thiếu ô.');const x=g.positions.get(cell);if(x.r<p.r||x.c<p.c||x.r+x.rs>p.r+nr||x.c+x.cs>p.c+nc)throw Error('Vùng chọn cắt qua ô đã gộp.');cells.add(cell)}
      for(const c of cells)if(c!==activeCell){if(c.textContent.trim()||c.querySelector('img,a')){activeCell.append(document.createElement('br'),...c.childNodes)}c.remove()}
      activeCell.rowSpan=nr;activeCell.colSpan=nc;$('merge-dialog').close();markDirty();focusCell(activeCell)
    }catch(e){display('merge-status',e.message,'error')}
  };
  $('cell-align').onchange=()=>{if(!activeCell)return;activeCell.closest('table').classList.add('cms-table');for(const c of [...activeCell.classList])if(c.startsWith('cms-align-'))activeCell.classList.remove(c);activeCell.classList.add('cms-align-'+$('cell-align').value);markDirty()};
  $('cell-width').onchange=()=>{if(!activeCell)return;activeCell.closest('table').classList.add('cms-table');const g=tableGrid(activeCell.closest('table')),x=g.positions.get(activeCell),v=$('cell-width').value.replace('%','');for(const c of new Set(g.grid.map(r=>r[x.c]).filter(Boolean))){for(const k of [...c.classList])if(k.startsWith('cms-w-'))c.classList.remove(k);if(v)c.classList.add('cms-w-'+v)}markDirty()};
  function pasteContent(e){
    e.preventDefault();const text=e.clipboardData.getData('text/plain'),raw=e.clipboardData.getData('text/html');
    if(raw){const doc=new DOMParser().parseFromString(raw,'text/html'),table=doc.querySelector('table');if(table){const g=tableGrid(table);if(g.rows.length<=50&&g.width<=12&&table.textContent.length<150000){const sanitized=new DOMParser().parseFromString(safeBody(table.outerHTML),'text/html').querySelector('table');if(sanitized){sanitized.classList.add('cms-table');insertBlock(document.importNode(sanitized,true));return}}}}
    if(text.includes('\t')){const rows=text.replace(/\r/g,'').replace(/\n$/,'').split('\n').map(r=>r.split('\t')),cols=Math.max(...rows.map(r=>r.length));if(rows.length<=50&&cols<=12){insertBlock(makeTable(rows.length,cols,false,rows));return}}
    restoreSelection();document.execCommand('insertText',false,text);markDirty();
  }
  // Album editor: local staged images are committed only when the album is applied.
  let albumItems=[],albumTarget=null,albumStage=new Map(),replaceIndex=-1,albumBusy=false,dragIndex=-1;
  function prunePending(){for(const [id,item] of pending)if(!ed.querySelector('[data-pending="'+id+'"]')){URL.revokeObjectURL(item.preview);pending.delete(id)}renderFiles()}
  function resetAlbumStage(){for(const a of albumStage.values())URL.revokeObjectURL(a.preview);albumStage.clear();albumItems=[];albumTarget=null}
  function stageImage(file){const id=newID(),preview=URL.createObjectURL(file),path='assets/uploads/'+id+'-'+safeFilename(file.name);albumStage.set(id,{file,preview,path});return {id,url:preview}}
  async function compressImage(file){
    if(!/^image\/(jpeg|png|webp|gif)$/.test(file.type)||file.size>40*1024*1024)throw Error('Ảnh không hỗ trợ hoặc vượt 40 MB: '+file.name);
    const bmp=await createImageBitmap(file);try{
      async function resize(max,suffix){const scale=Math.min(1,max/Math.max(bmp.width,bmp.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Không nén được ảnh.')),'image/webp',.85));if(blob.type!=='image/webp')throw Error('Trình duyệt không hỗ trợ WebP.');return new File([blob],slug(file.name.replace(/\.[^.]*$/,''))+suffix+'.webp',{type:'image/webp'})}
      const full=await resize(1920,''),thumb=await resize(900,'-thumb');if(full.size>10*1024*1024||thumb.size>10*1024*1024)throw Error('Ảnh nén vẫn vượt giới hạn.');return {full:stageImage(full),thumb:stageImage(thumb),caption:'',credit:''}
    }finally{bmp.close()}
  }
  function fromAlbum(el){return [...el.querySelectorAll(':scope > figure')].map(f=>{const a=f.querySelector('a'),im=f.querySelector('img');if(!im)return null;return {full:{id:a?.dataset.pending||im.dataset.pending||'',url:a?.href||im.src},thumb:{id:im.dataset.pending||'',url:im.src},caption:f.querySelector('.cms-caption')?.textContent||'',credit:f.querySelector('.cms-credit')?.textContent||''}}).filter(Boolean)}
  function albumRender(){
    const list=$('album-items');list.replaceChildren();albumItems.forEach((item,i)=>{
      const row=document.createElement('div');row.className='album-item';row.draggable=true;row.ondragstart=e=>{dragIndex=i;e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move'};row.ondragover=e=>e.preventDefault();row.ondrop=e=>{e.preventDefault();if(dragIndex>=0&&dragIndex!==i){const [a]=albumItems.splice(dragIndex,1);albumItems.splice(i,0,a);albumRender()}dragIndex=-1};row.ondragend=()=>dragIndex=-1;
      const img=document.createElement('img');img.src=item.thumb.url;img.alt='Ảnh '+(i+1);row.append(img);const fields=document.createElement('div');for(const [key,label] of [['caption','Chú thích'],['credit','Nguồn ảnh']]){const l=document.createElement('label');l.textContent=label;const inp=document.createElement('input');inp.maxLength=500;inp.value=item[key];inp.oninput=()=>item[key]=inp.value;l.append(inp);fields.append(l)}row.append(fields);
      const actions=document.createElement('div');actions.className='album-item-actions';for(const [name,fn,disabled] of [['↑',()=>{[albumItems[i-1],albumItems[i]]=[albumItems[i],albumItems[i-1]];albumRender()},i===0],['↓',()=>{[albumItems[i+1],albumItems[i]]=[albumItems[i],albumItems[i+1]];albumRender()},i===albumItems.length-1],['Thay',()=>{replaceIndex=i;$('album-replace').click()},false],['Xóa',()=>{albumItems.splice(i,1);albumRender()},false]]){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=name;b.disabled=disabled;b.onclick=fn;actions.append(b)}row.append(actions);list.append(row)
    });$('apply-album').disabled=albumBusy||!albumItems.length;$('album-add').disabled=albumBusy;
  }
  function openAlbum(target=null){if(!connected()||busy)return;resetAlbumStage();albumTarget=target;albumItems=target?fromAlbum(target):[];$('album-title').textContent=target?'Chỉnh sửa album':'Tạo album ảnh';$('apply-album').textContent=target?'Lưu album':'Chèn album';$('album-layout').value=target?.classList.contains('cms-feature')?'feature':target?.classList.contains('cms-slide')?'slide':'grid';$('album-cols').value=[...target?.classList||[]].find(x=>x.startsWith('cms-cols-'))?.slice(-1)||'3';display('album-status','');albumRender();$('album-dialog').showModal()}
  async function addAlbumFiles(files,replace=-1){if(albumBusy)return;albumBusy=true;albumRender();try{const errors=[];for(const file of files){if(!$('album-dialog').open)break;if(albumItems.length>=25&&replace<0){errors.push('Tối đa 25 ảnh mỗi album.');break}try{display('album-status','Đang nén '+file.name+'…');const item=await compressImage(file);if(!$('album-dialog').open){resetAlbumStage();break}if(replace>=0){item.caption=albumItems[replace].caption;item.credit=albumItems[replace].credit;albumItems[replace]=item;break}else albumItems.push(item)}catch(e){errors.push(e.message)}}display('album-status',errors.join('\n'),errors.length?'error':'')}finally{albumBusy=false;albumRender()}}
  $('insert-album').onmousedown=e=>e.preventDefault();$('insert-album').onclick=()=>{storeSelection();openAlbum()};$('edit-album').onclick=()=>{if(activeAlbum&&ed.contains(activeAlbum))openAlbum(activeAlbum)};
  $('delete-album').onclick=()=>{if(activeAlbum&&ed.contains(activeAlbum)&&confirm('Xóa album trong bài viết?')){activeAlbum.remove();activeAlbum=null;savedRange=null;prunePending();refreshContext();markDirty()}};
  $('album-add').onclick=()=>$('album-input').click();$('album-input').onchange=()=>{addAlbumFiles([...$('album-input').files]);$('album-input').value=''};
  $('album-replace').onchange=()=>{if($('album-replace').files[0])addAlbumFiles([$('album-replace').files[0]],replaceIndex);$('album-replace').value=''};
  $('cancel-album').onclick=()=>{if(!albumBusy)$('album-dialog').close()};$('album-dialog').addEventListener('cancel',e=>{if(albumBusy)e.preventDefault()});$('album-dialog').addEventListener('close',()=>{if(!albumBusy)resetAlbumStage()});
  $('apply-album').onclick=()=>{
    if(!connected()||albumBusy||!albumItems.length)return;
    const selected=new Set(albumItems.flatMap(i=>[i.full.id,i.thumb.id]).filter(Boolean));const retained=new Set([...ed.querySelectorAll('[data-pending]')].filter(n=>!albumTarget?.contains(n)).map(n=>n.dataset.pending));for(const x of selected)retained.add(x);
    let total=0;for(const id of retained){const x=pending.get(id)||albumStage.get(id);if(x)total+=x.file.size}
    if(retained.size>25||total>25*1024*1024){display('album-status','Vượt giới hạn 25 tệp hoặc 25 MB mỗi lần đăng. Giảm số ảnh; ảnh mới có 2 tệp (ảnh lớn + thumbnail).','error');return}
    const div=document.createElement('div');div.className='cms-album cms-'+$('album-layout').value+' cms-cols-'+$('album-cols').value;div.contentEditable='false';
    for(const item of albumItems){const f=document.createElement('figure'),a=document.createElement('a'),img=document.createElement('img');a.href=item.full.url;a.target='_blank';a.rel='noopener noreferrer';img.src=item.thumb.url;img.alt=(item.caption||'Ảnh album').slice(0,500);img.loading='lazy';if(item.full.id)a.dataset.pending=item.full.id;if(item.thumb.id)img.dataset.pending=item.thumb.id;a.append(img);f.append(a);
      if(item.caption||item.credit){const cap=document.createElement('figcaption');if(item.caption){const sp=document.createElement('span');sp.className='cms-caption';sp.textContent=item.caption;cap.append(sp)}if(item.credit){const small=document.createElement('small');small.className='cms-credit';small.textContent=item.credit;cap.append(small)}f.append(cap)}div.append(f)
    }
    for(const id of selected)if(albumStage.has(id)){pending.set(id,albumStage.get(id));albumStage.delete(id)}
    if(albumTarget&&ed.contains(albumTarget))albumTarget.replaceWith(div);else insertBlock(div);
    activeAlbum=div;activeCell=null;prunePending();markDirty();refreshContext();$('album-dialog').close();
  };
  ed.addEventListener('click',e=>{const el=e.target.closest?.('td,th,.cms-album');if(el&&ed.contains(el)){if(el.matches('.cms-album')){e.preventDefault();activeAlbum=el;activeCell=null}else{activeCell=el;activeAlbum=null}}else{activeCell=null;activeAlbum=null}refreshContext()});
  ed.addEventListener('keydown',e=>{if(e.key==='Tab'&&activeCell&&ed.contains(activeCell)){const cells=[...activeCell.closest('table').querySelectorAll('td,th')],i=cells.indexOf(activeCell)+(e.shiftKey?-1:1);if(cells[i]){e.preventDefault();focusCell(cells[i])}}});
  ed.addEventListener('keyup',()=>{let n=window.getSelection()?.anchorNode;if(n?.nodeType===3)n=n.parentElement;const cell=n?.closest?.('td,th');if(cell&&ed.contains(cell)){activeCell=cell;activeAlbum=null;refreshContext()}});
  $('trash-post').onclick=()=>trashAction('trash',editing);
  $('show-trash').onclick=async()=>{if(!googleToken||busy)return;setBusy(true);try{const h=await getHead();if(h!==head&&(dirty||editing))throw Error('Website đã thay đổi. Lưu bản nháp và tải lại.');posts=await currentPosts(h);trash=await currentTrash(h);head=h;trashView=true;setAdminView('trash');renderList()}catch(e){display('trash-status',e.message,'error')}finally{setBusy(false)}};
  $('show-posts').onclick=()=>{trashView=false;setAdminView('posts');renderList()};
  $('sync-toggle').onclick=toggleSync;$('fb-sync-toggle').onclick=toggleFbSync;$('sync-lock').onchange=markDirty;$('fb-publish').onchange=markDirty;
  document.querySelector('.login-fallback').hidden=!GITHUB_FALLBACK;
  $('connect').addEventListener('click',connect);$('disconnect').addEventListener('click',disconnect);$('new-post').addEventListener('click',()=>newPost());$('post-search').addEventListener('input',renderList);$('post-form').addEventListener('submit',publish);
  for(const e of Object.values(els))e.addEventListener('input',()=>markDirty());ed.addEventListener('input',()=>{markDirty();storeSelection();renderFiles();refreshContext()});ed.addEventListener('keyup',storeSelection);ed.addEventListener('mouseup',storeSelection);ed.addEventListener('blur',storeSelection);
  ed.addEventListener('paste',e=>{try{pasteContent(e)}catch(err){display('publish-status',err.message,'error')}});ed.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length)addFiles(e.dataTransfer.files);else insertNode(document.createTextNode(e.dataTransfer.getData('text/plain')))});
  document.querySelectorAll('[data-command]').forEach(b=>{b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>{restoreSelection();document.execCommand(b.dataset.command,false,b.dataset.value||null);storeSelection();markDirty()})});
  function setParagraph(tag){
    restoreSelection();
    for(let n=0;n<8;n++){
      const sel=window.getSelection();let anchor=sel?.anchorNode;if(anchor?.nodeType===3)anchor=anchor.parentElement;
      const li=anchor?.closest?.('li'),list=li?.parentElement;
      if(!li||!ed.contains(li)||!['UL','OL'].includes(list?.tagName))break;
      const command=list.tagName==='UL'?'insertUnorderedList':'insertOrderedList';
      if(!document.execCommand(command,false,null))break;
      const next=window.getSelection()?.anchorNode;const nextEl=next?.nodeType===3?next.parentElement:next;
      if(nextEl?.closest?.('li')===li)break;
    }
    document.execCommand('formatBlock',false,tag);storeSelection();markDirty();refreshContext();
  }
  $('paragraph-style').onchange=()=>{
    const tag=$('paragraph-style').value;$('paragraph-style').value='';if(['p','h2','h3','h4'].includes(tag))setParagraph(tag);
  };
  $('list-style').onchange=()=>{
    const action=$('list-style').value;$('list-style').value='';
    if(action==='remove'){setParagraph('p');return}
    if(!['insertUnorderedList','insertOrderedList'].includes(action))return;
    restoreSelection();document.execCommand(action,false,null);storeSelection();markDirty();refreshContext();
  };
  document.querySelectorAll('[data-text-align]').forEach(b=>{
    b.onmousedown=e=>e.preventDefault();
    b.onclick=()=>{if(!connected()||busy)return;restoreSelection();const count=window.alignEditorSelection(ed,window.getSelection(),b.dataset.textAlign);if(count){storeSelection();markDirty();refreshContext();document.querySelectorAll('[data-text-align]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))}};
  });
  $('text-color').onchange=()=>{const color=$('text-color').value;$('text-color').value='';if(!TEXT_COLORS[color])return;restoreSelection();document.execCommand('styleWithCSS',false,false);document.execCommand('foreColor',false,color);storeSelection();markDirty()};
  $('insert-link').addEventListener('mousedown',e=>e.preventDefault());$('insert-link').addEventListener('click',()=>{storeSelection();$('link-text').value=window.getSelection()?.toString()||'';$('link-url').value='';display('link-status','');$('link-dialog').showModal()});$('cancel-link').onclick=()=>$('link-dialog').close();$('apply-link').onclick=()=>{const raw=$('link-url').value.trim();if(!/^(https:\/\/|mailto:)/i.test(raw)||!validLink(raw,SITE.href)){display('link-status','Nhập địa chỉ HTTPS hoặc mailto hợp lệ.','error');return}const a=document.createElement('a');a.href=raw;a.target='_blank';a.rel='noopener noreferrer';a.textContent=$('link-text').value.trim()||raw;$('link-dialog').close();insertNode(a)};
  $('insert-youtube').onmousedown=e=>e.preventDefault();
  $('insert-youtube').onclick=()=>{storeSelection();$('youtube-url').value='';$('youtube-title').value='';display('youtube-status','');$('youtube-dialog').showModal();$('youtube-url').focus()};
  $('cancel-youtube').onclick=()=>$('youtube-dialog').close();
  $('apply-youtube').onclick=()=>{const v=window.LTLSKTYoutube?.parse($('youtube-url').value);if(!v){display('youtube-status','Hãy nhập liên kết HTTPS của một video YouTube (watch, youtu.be, Shorts hoặc live).','error');return}const a=document.createElement('a');a.href=v.marked;a.target='_blank';a.rel='noopener noreferrer';a.textContent=$('youtube-title').value.trim()||'Video YouTube';$('youtube-dialog').close();insertNode(a)};
  $('preview-dialog').addEventListener('close',()=>$('preview-content').replaceChildren());
  $('attach').onmousedown=e=>e.preventDefault();$('attach').onclick=()=>{storeSelection();$('file-input').click()};$('file-input').onchange=()=>{addFiles([...$('file-input').files]);$('file-input').value=''};
  $('preview').onclick=preview;$('close-preview').onclick=()=>$('preview-dialog').close();$('save-draft').onclick=saveDraft;$('load-draft').onclick=()=>$('draft-input').click();$('draft-input').onchange=()=>{loadDraft($('draft-input').files[0]);$('draft-input').value=''};
  const structureManager=window.initStructureManager({cms,getHead,allowed:()=>connected()&&!busy&&(sectionSupported&&['admin','editor'].includes(googleRole)||googleRole==='admin'&&structureSupported),canStructure:()=>googleRole==='admin'&&structureSupported,canArrange:()=>structureArrange,taxonomy,site:SITE,editContent:(...args)=>{if(!sectionSupported){alert('Worker chưa hỗ trợ biên tập nội dung. Đăng nhập lại sau khi triển khai.');return}sectionManager.open(...args)},setBusy,setHead:()=>{},canSave:()=>{if(dirty||bannerManager.dirty()||facultyManager.dirty()||sectionManager.dirty()){alert('Hãy lưu hoặc bỏ bản nháp bài viết, banner và hồ sơ trước.');return false}return true},onSaved:async(groups,newHead)=>{const route=currentRoute(),rr=selectedRoutes();taxonomy.groups.splice(0,taxonomy.groups.length,...groups);taxonomy.courses.splice(0,taxonomy.courses.length,...window.LTLSKTStructure.courseList(groups));setRoute(route);setExtraRoutes({...route,routes:rr});try{const nextPosts=await currentPosts(newHead),nextTrash=await currentTrash(newHead);posts=nextPosts;trash=nextTrash;head=newHead;renderList();renderDashboard()}catch{} }});
  const sectionManager=window.initSectionManager({cms,getHead,site:SITE,allowed:()=>connected()&&sectionSupported&&['admin','editor'].includes(googleRole)&&!busy,setBusy,canSave:()=>{if(dirty||bannerManager.dirty()||facultyManager.dirty()||structureManager.dirty()){alert('Hãy lưu hoặc bỏ các bản nháp khác trước khi công bố trang.');return false}return true},onSaved:async h=>{try{const pp=await currentPosts(h),tt=await currentTrash(h);posts=pp;trash=tt;head=h;renderList();renderDashboard()}catch{}},onClose:()=>{if(adminView==='structure')structureManager.open()}});
  const bannerManager=window.initBannerManager({cms,site:SITE,allowed:()=>connected()&&googleRole==='admin'&&bannerSupported&&!busy,getHead:()=>head,setHead:v=>{head=v},setBusy,encodeFile});
  const facultyManager=window.initFacultyManager({cms,allowed:()=>connected()&&['admin','editor'].includes(googleRole)&&!busy,supported:()=>facultySupported,getHead:()=>head,setHead:v=>{head=v},setBusy,getPosts:()=>posts});
  window.addEventListener('beforeunload',e=>{if(dirty||bannerManager.dirty()||facultyManager.dirty()||structureManager.dirty()||sectionManager.dirty()){e.preventDefault();e.returnValue=''}});newPost(true);setBusy(false);
})();







