'use strict';
(() => {
  const REPO='manhtringuyen/ltlskt-website', BRANCH='main', API='https://api.github.com';
  const SITE=new URL('../',location.href), $=id=>document.getElementById(id);
  const ed=$('editor'), els={title:$('title'),date:$('date'),category:$('category'),shortTitle:$('short-title'),summary:$('summary')};
  let googleToken='',googleRole='',trash={items:[],purged:[]},trashView=false;
  const WORKER='https://ltlskt-huce-auth-pilot.trinm-26a.workers.dev', CLIENT='48331430087-ulnapltam1jp8k7s39tjcnje18pib0v1.apps.googleusercontent.com';
  let sessionReady=false,sessionIdentity='',sessionTimer=null;
  const connected=()=>sessionReady, admin=()=>sessionReady&&(!!token||googleRole==='admin');
  let token='', head='', posts=[], editing=null, dirty=false, busy=false, savedRange=null, syncConfig=null;
  const pending=new Map();
  const CATS=['Đào tạo','Đồ án','Tốt nghiệp','Chuyên đề','Lịch chấm','Vẽ ghi','Thông báo','Nghiên cứu','Hoạt động'];
  const validPath=p=>typeof p==='string'&&/^\d{4}\/\d{2}\/\d{2}\/[a-z0-9][a-z0-9-]*\/index\.html$/.test(p);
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
  const setBusy=v=>{busy=v;$('post-form').classList.toggle('busy',v);$('post-form').inert=v||!connected();$('publish').disabled=v||!connected();$('new-post').disabled=v||!connected();$('connect').disabled=v;$('disconnect').disabled=v;$('sync-toggle').disabled=v||!connected()||!admin()||!syncConfig;$('trash-post').disabled=v||!googleToken||!editing;$('show-trash').disabled=v||!googleToken};
  function verifyPosts(data){if(!Array.isArray(data)||data.some(p=>!validPath(p.path)||!validDate(p.date)||typeof p.title!=='string'||typeof p.category!=='string')||new Set(data.map(p=>p.path)).size!==data.length)throw Error('Danh mục bài viết không hợp lệ. Không xuất bản để tránh ghi đè dữ liệu.');return sortPosts(data)}
  async function api(route,method='GET',data){if(!token)throw Error('Chưa kết nối GitHub.');if(!route.startsWith('/')||route.startsWith('//'))throw Error('Địa chỉ API không hợp lệ.');const res=await fetch(API+route,{method,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28',...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,cache:'no-store',credentials:'omit',redirect:'error'});let j;try{j=await res.json()}catch{j={}}if(!res.ok){let e=new Error(res.status===401?'Mã truy cập không hợp lệ hoặc đã hết hạn.':res.status===403?'GitHub từ chối quyền truy cập. Kiểm tra quyền Contents: Read and write.':res.status===409||res.status===422?'GitHub phát hiện xung đột hoặc dữ liệu chưa hợp lệ. Tải lại trước khi đăng.':'GitHub trả về lỗi '+res.status+'.');e.status=res.status;throw e}return j}
  async function cms(route,data={}){if(!googleToken)throw Error('Hãy đăng nhập Google HUCE.');const r=await fetch(WORKER+route,{method:'POST',headers:{Authorization:'Bearer '+googleToken,'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'omit',cache:'no-store',redirect:'error'});let j;try{j=await r.json()}catch{throw Error('Worker trả phản hồi không hợp lệ.')}if(!r.ok){const e=Error(j.error||'Worker trả lỗi '+r.status);e.status=r.status;throw e}return j}
  async function getHead(){if(googleToken)return (await cms('/cms/head')).head;const r=await api(apiPath('git/ref/heads/'+BRANCH));return r.object.sha}
  async function readFile(path,ref){if(googleToken)return (await cms('/cms/read',{path,expectedHead:ref})).text;const r=await api(fileRoute(path,ref));if(r.encoding!=='base64'||typeof r.content!=='string')throw Error('Không đọc được '+path);return new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
  async function maybeExists(path,ref){try{await api(fileRoute(path,ref));return true}catch(e){if(e.status===404)return false;throw e}}
  async function currentPosts(ref){return verifyPosts(JSON.parse(await readFile('data/posts.json',ref)))}
  async function currentTrash(ref){try{return JSON.parse(await readFile('data/trash.json',ref))}catch(e){if(e.status===404)return {items:[],purged:[]};throw e}}
  function renderList(){const q=norm($('post-search').value),list=$('post-list');list.replaceChildren();if(trashView){renderTrash(list,q);return}let n=0;for(const p of posts){if(!norm(p.title+' '+p.category+' '+p.date).includes(q))continue;n++;const b=document.createElement('button');b.type='button';b.className='post-row'+(editing?.path===p.path?' selected':'');const small=document.createElement('small');small.textContent=dateText(p.date)+' · '+p.category+(p.wpId?(p.syncLocked?' · WP (khóa)':' · WordPress'):' · GitHub');b.append(small,document.createTextNode(p.shortTitle||p.title));b.onclick=()=>openPost(p);list.append(b)}$('list-info').textContent=n+' / '+posts.length+' bài viết'}
  function resetPending(){for(const a of pending.values())URL.revokeObjectURL(a.preview);pending.clear();renderFiles()}
  function renderFiles(){const l=$('file-list');l.replaceChildren();for(const [id,a] of pending){if(!ed.querySelector('[data-pending="'+id+'"]'))continue;const p=document.createElement('p');p.textContent=a.file.name+' · '+Math.ceil(a.file.size/1024)+' KB (chưa đăng)';l.append(p)}}
  function newPost(force=false){if(busy||(!force&&dirty&&!confirm('Bỏ nội dung chưa lưu để tạo bài mới?')))return;resetPending();editing=null;trashView=false;$('trash-post').disabled=true;$('sync-lock-panel').hidden=true;$('sync-lock').checked=true;for(const k of ['title','shortTitle','summary'])els[k].value='';els.date.value=today();els.category.value='Đào tạo';ed.replaceChildren();savedRange=null;dirty=false;$('editor-title').textContent='Bài viết mới';$('edit-status').textContent='Bản soạn';$('publish').textContent='Đăng bài viết';display('publish-status','');renderList()}
  function storeSelection(){const s=window.getSelection();if(s&&s.rangeCount&&ed.contains(s.getRangeAt(0).startContainer))savedRange=s.getRangeAt(0).cloneRange()}
  function restoreSelection(){ed.focus();const s=window.getSelection();if(!s)return;try{if(savedRange&&ed.contains(savedRange.startContainer)){s.removeAllRanges();s.addRange(savedRange)}else{const r=document.createRange();r.selectNodeContents(ed);r.collapse(false);s.removeAllRanges();s.addRange(r)}}catch{}}
  function insertNode(node){restoreSelection();const s=window.getSelection();if(!s?.rangeCount){ed.append(node);return}const r=s.getRangeAt(0);r.deleteContents();r.insertNode(node);r.setStartAfter(node);r.collapse(true);s.removeAllRanges();s.addRange(r);storeSelection();markDirty()}
  function localRelative(url,path){const base=SITE.pathname;const u=new URL(url);if(u.origin!==SITE.origin||!u.pathname.startsWith(base))return u.href;const r=u.pathname.slice(base.length);const depth=path.split('/').length-1;return '../'.repeat(depth)+r+u.search+u.hash}
  function validLink(s,base){try{const u=new URL(s,base);if(u.protocol==='https:'||u.protocol==='mailto:'||(u.protocol==='http:'&&u.origin===SITE.origin))return u.href}catch{}return null}
  const ALLOW=new Set('p div span br h1 h2 h3 h4 ul ol li b strong i em u s strike blockquote hr figure figcaption img a table thead tbody tfoot tr td th mark iframe'.split(' '));
  const DROP=new Set('script style object embed form input button textarea select video audio svg math link meta base'.split(' '));
  function safeBody(source,{base=SITE.href,mode='edit',path=null}={}){
    const doc=new DOMParser().parseFromString('<body>'+source+'</body>','text/html');
    const out=document.createElement('div');
    function copy(node,dst){
      if(node.nodeType===Node.TEXT_NODE){dst.append(document.createTextNode(node.nodeValue));return}
      if(node.nodeType!==Node.ELEMENT_NODE)return;
      let tag=node.tagName.toLowerCase();
      if(DROP.has(tag))return;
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
          try{const u=new URL(url);if(u.origin!==SITE.origin||!u.pathname.startsWith(SITE.pathname+'assets/uploads/')||!u.pathname.toLowerCase().endsWith('.pdf'))return}catch{return}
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
      if(['td','th'].includes(tag))for(const a of ['colspan','rowspan']){const n=Number(node.getAttribute(a));if(Number.isInteger(n)&&n>0&&n<100)e.setAttribute(a,String(n))}
      for(const ch of node.childNodes)copy(ch,e);
      dst.append(e);
    }
    for(const n of doc.body.childNodes)copy(n,out);
    return out.innerHTML
  }
  async function openPost(p){if(busy)return;if(!connected()){display('auth-status','Đăng nhập để mở và sửa bài viết cũ.','error');return}if(dirty&&!confirm('Bỏ nội dung chưa lưu để mở bài khác?'))return;setBusy(true);try{const currentHead=await getHead();if(currentHead!==head){posts=await currentPosts(currentHead);trash=await currentTrash(currentHead);head=currentHead;p=posts.find(x=>x.path===p.path);if(!p)throw Error('Bài đã được thay đổi hoặc xóa.')}const text=await readFile(p.path,head),doc=new DOMParser().parseFromString(text,'text/html'),article=doc.querySelector('article.body');if(!article)throw Error('Không tìm thấy nội dung bài viết.');resetPending();editing={...p};$('sync-lock-panel').hidden=!p.wpId;$('sync-lock').checked=true;$('sync-lock').disabled=googleRole==='editor';for(const k of Object.keys(els))els[k].value=p[k]||'';if(!CATS.includes(p.category)){const o=document.createElement('option');o.text=p.category;els.category.add(o);els.category.value=p.category}ed.innerHTML=safeBody(article.innerHTML,{base:fileURL(p.path)});savedRange=null;dirty=false;$('editor-title').textContent='Chỉnh sửa bài viết';$('edit-status').textContent='Đã tải';$('publish').textContent='Cập nhật bài viết';display('publish-status','');renderList()}catch(e){display('publish-status',e.message,'error')}finally{setBusy(false)}}
  async function connect(){if(busy||googleToken)return;const value=$('token').value.trim();$('token').value='';if(!/^github_pat_[A-Za-z0-9_]+$/.test(value)){display('auth-status','Dùng fine-grained token bắt đầu bằng github_pat_…','error');return}token=value;setBusy(true);display('auth-status','Đang kiểm tra quyền truy cập…');try{const who=await api('/user'),repo=await api('/repos/'+REPO);if(!repo.permissions?.push)throw Error('Tài khoản này chưa có quyền ghi vào repository.');checkSessionIdentity('github:'+who.login);const h=await getHead();if(editing&&dirty&&head&&h!==head)throw Error('Bài cũ có thể đã thay đổi. Tải bản nháp và mở lại bài từ GitHub trước khi sửa tiếp.');posts=await currentPosts(h);trash=await currentTrash(h);head=h;renderList();await loadSync(true);showSession('github:'+who.login,who.login+' · GitHub');}catch(e){token='';display('auth-status',e.message,'error')}finally{setBusy(false)}}
  function checkSessionIdentity(identity){
    if(sessionIdentity&&sessionIdentity!==identity)throw Error('Phiên trước thuộc tài khoản khác. Tải lại trang để đổi tài khoản.');
  }
  function showSession(identity,label,expires=0){
    sessionIdentity=identity;sessionReady=true;
    $('auth-chip').textContent=label;$('sync-admin-controls').hidden=!admin();
    $('login-screen').hidden=true;$('login-screen').inert=true;
    $('management-area').hidden=false;$('management-area').inert=false;
    clearTimeout(sessionTimer);
    if(Number.isFinite(expires)&&expires>0)sessionTimer=setTimeout(expireSession,Math.max(0,expires*1000-Date.now()));
  }
  function expireSession(){
    if(busy){sessionTimer=setTimeout(expireSession,1000);return}
    sessionReady=false;googleToken='';googleRole='';token='';syncConfig=null;
    for(const id of ['preview-dialog','link-dialog'])if($(id).open)$(id).close();
    $('management-area').hidden=true;$('management-area').inert=true;
    $('login-screen').hidden=false;$('login-screen').inert=false;$('google-help').hidden=true;
    display('auth-status','Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng cùng tài khoản để tiếp tục.');
    setBusy(false);
  }
  function disconnect(){
    if(busy)return;
    if(dirty&&!confirm('Bạn có nội dung chưa lưu. Đăng xuất và bỏ bản soạn?'))return;
    dirty=false;sessionReady=false;clearTimeout(sessionTimer);token='';googleToken='';googleRole='';
    window.google?.accounts?.id?.disableAutoSelect();location.reload();
  }
  function getData(){const d=Object.fromEntries(Object.entries(els).map(([k,e])=>[k,e.value.trim()]));if(!d.title||!validDate(d.date)||!d.category)throw Error('Hãy nhập tiêu đề, ngày đăng và chuyên mục.');if(!ed.textContent.trim()&&!ed.querySelector('img,a,iframe'))throw Error('Bài viết chưa có nội dung.');return d}
  function safeFilename(name){const i=name.lastIndexOf('.'),ext=i>=0?name.slice(i+1).toLowerCase():'',base=slug(i>=0?name.slice(0,i):name).slice(0,60);if(!/^(pdf|jpe?g|png|webp|gif|docx?|xlsx?|pptx?|dwg|zip|csv)$/.test(ext))return null;return base+'.'+ext}
  function newID(){return crypto.randomUUID().replace(/-/g,'').slice(0,16)}
  function addFiles(files){let size=[...pending.values()].reduce((n,a)=>n+a.file.size,0),errors=[];for(const file of files){const name=safeFilename(file.name);if(!name||file.size>10*1024*1024||!file.size||size+file.size>25*1024*1024){errors.push(file.name);continue}size+=file.size;const id=newID(),preview=URL.createObjectURL(file),path='assets/uploads/'+id+'-'+name;pending.set(id,{file,preview,path});const div=document.createElement('div');if(/\.(jpe?g|png|webp|gif)$/i.test(name)){const img=document.createElement('img');img.src=preview;img.alt=file.name;img.dataset.pending=id;div.append(img)}else{if(name.endsWith('.pdf'))div.className='wp-block-file';const a=document.createElement('a');a.href=preview;a.dataset.pending=id;a.textContent=file.name;div.append(a)}insertNode(div);insertNode(document.createElement('br'))}renderFiles();if(errors.length)display('publish-status','Tệp không hợp lệ hoặc vượt giới hạn: '+errors.join(', '),'error')}
  async function encodeFile(file){return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)})}
  async function uploadFile(item){const content=await encodeFile(item.file);const r=await api(apiPath('git/blobs'),'POST',{content,encoding:'base64'});if(!r.sha)throw Error('Không tải được tệp '+item.file.name);return {path:item.path,mode:'100644',type:'blob',sha:r.sha}}
  function pageTemplate(p,body){const root='../'.repeat(p.path.split('/').length-1);return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(p.title)+' | Lý thuyết và Lịch sử Kiến trúc – HUCE</title><link rel="stylesheet" href="'+root+'assets/articles.css"><link rel="icon" type="image/jpeg" sizes="180x180" href="'+root+'assets/department-logo.jpg"></head><body><div class="utility"><div class="wrap">TRƯỜNG ĐẠI HỌC XÂY DỰNG HÀ NỘI · KHOA KIẾN TRÚC VÀ QUY HOẠCH</div></div><header class="brand"><div class="wrap"><a href="'+root+'" class="wordmark" aria-label="Trang chủ"><img class="department-logo" src="'+root+'assets/department-logo.jpg" width="180" height="180" alt="Logo Bộ môn Lý thuyết và Lịch sử Kiến trúc"></a><div class="brandname">LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>THEORY &amp; HISTORY OF ARCHITECTURE</small></div></div></header><nav class="nav" aria-label="Điều hướng chính"><div class="wrap"><a href="'+root+'">Trang chủ</a><a href="'+root+'gioithieu/index.html">Giới thiệu</a><a href="'+root+'doi-ngu/index.html">Đội ngũ</a><a href="'+root+'#dao-tao">Đào tạo</a><a href="'+root+'#nghien-cuu">Nghiên cứu</a><a href="'+root+'giao-trinh/index.html">Thư viện</a><a aria-current="page" href="'+root+'tin-tuc/index.html">Thông báo</a><span class="nav-tools"><a href="'+root+'#noi-bo">Tài nguyên nội bộ ↗</a><a href="'+root+'admin/">Quản lý website</a></span></div></nav><main class="wrap"><a class="back" href="'+root+'tin-tuc/">← Tất cả thông báo</a><div class="heading"><div class="type">'+esc(p.category)+'</div><h1>'+esc(p.title)+'</h1><div class="meta"><time datetime="'+p.date+'">'+dateText(p.date)+'</time> · Nhóm chuyên môn LTLSKT</div></div><div class="layout"><article class="body">'+body+'</article><aside class="source"><h2>Thông báo</h2><p>Tra cứu các thông báo khác của Nhóm chuyên môn.</p><a href="'+root+'tin-tuc/">Xem tất cả thông báo →</a></aside></div></main><footer><div class="wrap">Nhóm chuyên môn Lý thuyết và Lịch sử Kiến trúc · HUCE<p class="department-contact">Mọi câu hỏi, thắc mắc, vui lòng liên hệ email <a href="mailto:bm.ltlskt@huce.edu.vn">bm.ltlskt@huce.edu.vn</a></p></div></footer></body></html>'}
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
  async function publish(event){event.preventDefault();if(!connected()||busy)return;let data;try{data=getData()}catch(e){display('publish-status',e.message,'error');return}setBusy(true);display('publish-status','Đang kiểm tra phiên bản mới nhất…');try{
    if(googleToken){await publishGoogle(data);return;}
    const h=await getHead();if(h!==head)throw Error('Repository đã có cập nhật khác trong lúc anh/chị soạn bài. Tải bản nháp, làm mới trang rồi mở lại để tránh ghi đè.');
    const latest=await currentPosts(h),removed=await currentTrash(h);let path=editing?.path;
    if(editing&&!latest.some(x=>x.path===path))throw Error('Bài đã thay đổi hoặc không còn tồn tại.');
    if(!path){const base=data.date.replace(/-/g,'/')+'/'+slug(data.title);path=base+'/index.html';let n=2;while(latest.some(x=>x.path===path)||removed.items.some(x=>x.post.path===path)||removed.purged.some(x=>x.path===path)||await maybeExists(path,h))path=base+'-'+n+++'/index.html'}
    if(!validPath(path))throw Error('Đường dẫn bài viết không hợp lệ.');
    const p={...(editing||{}),...data,path,updated:new Date().toISOString(),...(editing?.wpId?{syncLocked:$('sync-lock').checked}:{source:'github'})},next=sortPosts([...latest.filter(x=>x.path!==path),p]);
    const [home,archive,base]=await Promise.all([readFile('index.html',h),readFile('tin-tuc/index.html',h),api(apiPath('git/commits/'+h))]);
    const linked=updateLists(home,archive,next),body=safeBody(ed.innerHTML,{mode:'publish',path,base:SITE.href});
    const bodyDoc=new DOMParser().parseFromString('<body>'+body+'</body>','text/html');
    // New local PDFs get an in-page viewer, just like imported WordPress attachments.
    for(const b of bodyDoc.querySelectorAll('.wp-block-file')){if(b.querySelector('iframe'))continue;const a=b.querySelector('a[href]');if(!a)continue;try{const u=new URL(a.getAttribute('href'),fileURL(path));if(u.origin===SITE.origin&&u.pathname.startsWith(SITE.pathname+'assets/uploads/')&&u.pathname.toLowerCase().endsWith('.pdf')){const f=bodyDoc.createElement('iframe');f.className='pdf-preview';f.src=a.getAttribute('href')+'#view=FitH';f.title=a.textContent||'Tài liệu PDF';f.loading='lazy';b.prepend(f)}}catch{}}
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
    posts=next;head=c.sha;editing=p;ed.innerHTML=safeBody(bodyDoc.body.innerHTML,{base:fileURL(path)});resetPending();dirty=false;savedRange=null;$('editor-title').textContent='Chỉnh sửa bài viết';$('edit-status').textContent='Đã lưu';$('publish').textContent='Cập nhật bài viết';display('publish-status','Đã lưu thành công trên GitHub. GitHub Pages đang phát hành; bài sẽ xuất hiện sau khi triển khai.','ok');const link=document.createElement('a');link.href=fileURL(path);link.target='_blank';link.rel='noopener noreferrer';link.textContent=' Mở bài viết ↗';$('publish-status').append(link);renderList();
  }catch(e){display('publish-status',e.message+' Nội dung đang soạn vẫn được giữ trong trang.','error')}finally{setBusy(false)}}
  function preview(){try{const p=getData(),target=$('preview-content');target.replaceChildren();const h=document.createElement('h1');h.textContent=p.title;const m=document.createElement('p');m.className='meta';m.textContent=dateText(p.date)+' · '+p.category;const b=document.createElement('div');b.innerHTML=safeBody(ed.innerHTML,{mode:'edit'});target.append(h,m,b);$('preview-dialog').showModal()}catch(e){display('publish-status',e.message,'error')}}
  function saveDraft(){const draft={version:1,...Object.fromEntries(Object.entries(els).map(([k,e])=>[k,e.value])),body:safeBody(ed.innerHTML,{mode:'edit'}),path:editing?.path||null,baseHead:editing?head:null};const d=new DOMParser().parseFromString('<body>'+draft.body+'</body>','text/html');for(const e of d.querySelectorAll('[data-pending]')){const a=pending.get(e.dataset.pending);e.replaceWith(d.createTextNode('[Đính kèm lại: '+(a?.file.name||'tệp')+']'))}draft.body=d.body.innerHTML;const u=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=u;link.download='ban-nhap-'+slug(draft.title||'bai-moi')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(u),3000);display('publish-status','Bản nháp đã được tải xuống. Tệp đính kèm chưa đăng cần chọn lại khi mở bản nháp.','ok')}
  async function loadDraft(file){if(!file)return;if(dirty&&!confirm('Mở bản nháp và thay nội dung đang soạn?'))return;try{const d=JSON.parse(await file.text());if(d.version!==1||typeof d.body!=='string')throw Error('Không phải bản nháp của trang quản trị.');const target=validPath(d.path)&&posts.find(x=>x.path===d.path)||null;if(target&&!connected())throw Error('Kết nối GitHub trước khi mở bản nháp của bài cũ.');if(target&&d.baseHead!==head)throw Error('Repository đã thay đổi kể từ khi lưu bản nháp bài cũ. Mở bài hiện tại rồi sao chép nội dung cần sửa thủ công để tránh ghi đè.');resetPending();editing=target;$('sync-lock-panel').hidden=!editing?.wpId;$('sync-lock').checked=true;$('sync-lock').disabled=googleRole==='editor';for(const k of Object.keys(els))els[k].value=String(d[k]||'');ed.innerHTML=safeBody(d.body);$('editor-title').textContent=editing?'Chỉnh sửa bài viết':'Bài viết mới';$('publish').textContent=editing?'Cập nhật bài viết':'Đăng bài viết';markDirty();renderList()}catch(e){display('publish-status',e.message,'error')}}
  async function loadSync(authenticated=false){
    if(!authenticated)return;
    try{const get=async path=>JSON.parse(await readFile(path,head));
      const [cfg,state]=await Promise.all([get('data/wp-sync-config.json'),get('data/wp-sync-state.json')]);if(typeof cfg.enabled!=='boolean')throw Error();syncConfig=cfg; $('sync-info').textContent=cfg.enabled?'Đồng bộ tự động: BẬT':'Đồng bộ tự động: TẮT';$('sync-toggle').textContent=cfg.enabled?'Tắt đồng bộ':'Bật đồng bộ';const r=state.lastResult;$('sync-result').textContent=r?'Nhật ký đã lưu: '+new Date(r.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · Mới '+r.new+' · Sửa '+r.updated+' · Khóa '+r.locked+' · Không còn công khai '+r.missing+' · Lỗi '+r.errors+(r.remaining!=null?' · Còn '+r.remaining+' bài':'')+'. Xem Actions để biết lần kiểm tra mới nhất.':'';if(!busy)$('sync-toggle').disabled=!connected()||!admin();
    }catch{$('sync-info').textContent='Không tải được trạng thái đồng bộ.';}
  }
  async function toggleSync(){
    if(!connected()||!admin()||busy||!syncConfig)return;
    const enabled=!syncConfig.enabled;if(!confirm(enabled?'Bật đồng bộ tự động từ WordPress?':'Tạm dừng lấy bài từ WordPress?'))return;
    setBusy(true);try{if(googleToken){const r=await cms('/cms/sync',{expectedHead:head,enabled});head=r.head;await loadSync(true);display('sync-action-status','Đã lưu cấu hình.','ok');return;}const h=await getHead();if(h!==head)throw Error('Repository đã thay đổi. Tải bản nháp và làm mới trước khi đổi cài đặt.');const cfg=JSON.parse(await readFile('data/wp-sync-config.json',h)),r=await api(fileRoute('data/wp-sync-config.json',h));cfg.enabled=enabled;const bytes=new TextEncoder().encode(JSON.stringify(cfg,null,2)+'\n');const updated=await api(apiPath('contents/data/wp-sync-config.json'),'PUT',{message:enabled?'Bật đồng bộ WordPress':'Tắt đồng bộ WordPress',sha:r.sha,branch:BRANCH,content:btoa(String.fromCharCode(...bytes))});head=updated.commit.sha;await loadSync(true);display('sync-action-status','Đã lưu cấu hình.','ok')}catch(e){display('sync-action-status',e.message,'error')}finally{setBusy(false)}
  }
  async function connectGoogle(result){
    if(busy||token||sessionReady)return;$('google-help').hidden=true;googleToken=result.credential;setBusy(true);display('auth-status','Đang xác minh tài khoản…');
    try{const info=await cms('/session');if(info.enrollmentOnly){$('google-help').hidden=false;throw Error('Tài khoản chưa được kích hoạt. Vui lòng xác minh tài khoản.');}if(!info.publishingAvailable||!['admin','editor'].includes(info.role))throw Error('Chức năng xuất bản Google chưa triển khai xong.');
      checkSessionIdentity(info.email);googleRole=info.role;const h=await getHead(),stale=!!(editing&&head&&head!==h);posts=await currentPosts(h);trash=await currentTrash(h);if(!stale)head=h;trashView=false;
      renderList();await loadSync(true);showSession(info.email,info.email+' · '+(googleRole==='admin'?'Admin':'Editor'),info.expires);if(stale)display('publish-status','Website đã thay đổi trong thời gian đăng xuất. Tải bản nháp nếu cần và mở lại bài trước khi lưu.','error');
    }catch(e){googleToken='';googleRole='';display('auth-status',e.message,'error')}finally{setBusy(false)}
  }
  window.addEventListener('load',()=>{if(window.google?.accounts?.id){google.accounts.id.initialize({client_id:CLIENT,hd:'huce.edu.vn',auto_select:false,callback:connectGoogle});google.accounts.id.renderButton($('google-button'),{theme:'outline',size:'large',text:'signin_with',locale:'vi'});}else display('auth-status','Không tải được Google Identity. Có thể dùng GitHub dự phòng.','error')});
  function serializeBody(html){const doc=new DOMParser().parseFromString('<body>'+html+'</body>','text/html');for(const div of doc.querySelectorAll('.wp-block-file')){if(div.querySelector('iframe'))continue;const a=div.querySelector('a[href]');if(!a)continue;try{const u=new URL(a.href);if(u.origin===SITE.origin&&u.pathname.startsWith(SITE.pathname+'assets/uploads/')&&u.pathname.endsWith('.pdf')){const f=doc.createElement('iframe');f.src=u.href+'#view=FitH';f.title=a.textContent;div.prepend(f)}}catch{}}
    function node(n){if(n.nodeType===Node.TEXT_NODE)return n.nodeValue;if(n.nodeType!==Node.ELEMENT_NODE)return null;const attrs={};for(const k of ['href','src','alt','title','class','colspan','rowspan'])if(n.hasAttribute(k))attrs[k]=n.getAttribute(k);return {tag:n.tagName.toLowerCase(),attrs,children:[...n.childNodes].map(node).filter(x=>x!==null)}}return [...doc.body.childNodes].map(node).filter(x=>x!==null);}
  async function publishGoogle(data){const body=safeBody(ed.innerHTML,{mode:'publish',base:SITE.href});const attachments=[];for(const id of new Set([...ed.querySelectorAll('[data-pending]')].map(x=>x.dataset.pending))){const item=pending.get(id);if(!item)continue;display('publish-status','Đang chuẩn bị '+item.file.name+'…');attachments.push({path:item.path,content:await encodeFile(item.file)})}
    const result=await cms('/cms/publish',{expectedHead:head,path:editing?.path||null,post:{...data,syncLocked:$('sync-lock').checked},nodes:serializeBody(body),attachments});
    posts=verifyPosts(result.posts);trash=result.trash;head=result.head;editing=result.post;ed.innerHTML=body;resetPending();dirty=false;savedRange=null;$('editor-title').textContent='Chỉnh sửa bài viết';$('edit-status').textContent='Đã lưu';$('publish').textContent='Cập nhật bài viết';$('sync-lock-panel').hidden=!editing.wpId;display('publish-status','Đã lưu trên GitHub. Đợi GitHub Pages phát hành.','ok');renderList();
  }
  function renderTrash(list,q){let n=0;for(const x of trash.items){const p=x.post;if(!norm(p.title+' '+p.date+' '+p.category).includes(q))continue;n++;const d=document.createElement('div');d.className='trash-entry';const name=document.createElement('strong');name.textContent=p.title;const small=document.createElement('small');small.textContent='Đã xóa '+new Date(x.deletedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});d.append(small,name);const restore=document.createElement('button');restore.type='button';restore.className='secondary';restore.textContent='Khôi phục';restore.onclick=()=>trashAction('restore',p);d.append(restore);if(googleRole==='admin'){const purge=document.createElement('button');purge.type='button';purge.className='secondary danger';purge.textContent='Bỏ khỏi thùng rác';purge.onclick=()=>trashAction('purge',p);d.append(purge)}list.append(d)}$('list-info').textContent=n+' / '+trash.items.length+' bài trong thùng rác';}
  async function trashAction(action,p){if(!googleToken||busy||!p)return;if(dirty&&editing?.path!==p.path){display('trash-status','Hãy lưu hoặc bỏ bản nháp trước khi thao tác thùng rác.','error');return;}if(dirty&&!confirm('Bỏ nội dung đang soạn chưa lưu?'))return;const prompts={trash:'Chuyển bài vào thùng rác? Bài sẽ không còn công khai sau khi triển khai.',restore:'Khôi phục bài lên website công khai?',purge:'Bỏ bài khỏi thùng rác? Không thể khôi phục bằng module này; lịch sử GitHub vẫn còn.'};if(!confirm(prompts[action]+'\n'+p.title))return;
    setBusy(true);try{const r=await cms('/cms/'+action,{expectedHead:head,path:p.path});posts=verifyPosts(r.posts);trash=r.trash;head=r.head;dirty=false;resetPending();if(editing?.path===p.path){editing=null;for(const k of ['title','shortTitle','summary'])els[k].value='';ed.replaceChildren();els.date.value=today();els.category.value='Đào tạo';savedRange=null;$('edit-status').textContent='';$('editor-title').textContent='Bài viết mới';$('publish').textContent='Đăng bài viết';$('sync-lock-panel').hidden=true;}display('trash-status',action==='trash'?'Đã chuyển vào thùng rác.':action==='restore'?'Đã khôi phục.':'Đã bỏ khỏi thùng rác.','ok');renderList();}catch(e){display('trash-status',e.message,'error')}finally{setBusy(false)}
  }
  $('trash-post').onclick=()=>trashAction('trash',editing);
  $('show-trash').onclick=async()=>{if(!googleToken||busy)return;setBusy(true);try{const h=await getHead();if(h!==head&&(dirty||editing))throw Error('Website đã thay đổi. Lưu bản nháp và tải lại.');posts=await currentPosts(h);trash=await currentTrash(h);head=h;trashView=true;renderList()}catch(e){display('trash-status',e.message,'error')}finally{setBusy(false)}};
  $('show-posts').onclick=()=>{trashView=false;renderList()};
  $('sync-toggle').onclick=toggleSync;$('sync-lock').onchange=markDirty;
  $('connect').addEventListener('click',connect);$('disconnect').addEventListener('click',disconnect);$('new-post').addEventListener('click',()=>newPost());$('post-search').addEventListener('input',renderList);$('post-form').addEventListener('submit',publish);
  for(const e of Object.values(els))e.addEventListener('input',markDirty);ed.addEventListener('input',()=>{markDirty();storeSelection();renderFiles()});ed.addEventListener('keyup',storeSelection);ed.addEventListener('mouseup',storeSelection);ed.addEventListener('blur',storeSelection);
  ed.addEventListener('paste',e=>{e.preventDefault();const text=e.clipboardData.getData('text/plain');restoreSelection();document.execCommand('insertText',false,text);markDirty()});ed.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length)addFiles(e.dataTransfer.files);else insertNode(document.createTextNode(e.dataTransfer.getData('text/plain')))});
  document.querySelectorAll('[data-command]').forEach(b=>{b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>{restoreSelection();document.execCommand(b.dataset.command,false,b.dataset.value||null);storeSelection();markDirty()})});
  $('insert-link').addEventListener('mousedown',e=>e.preventDefault());$('insert-link').addEventListener('click',()=>{storeSelection();$('link-text').value=window.getSelection()?.toString()||'';$('link-url').value='';display('link-status','');$('link-dialog').showModal()});$('cancel-link').onclick=()=>$('link-dialog').close();$('apply-link').onclick=()=>{const raw=$('link-url').value.trim();if(!/^(https:\/\/|mailto:)/i.test(raw)||!validLink(raw,SITE.href)){display('link-status','Nhập địa chỉ HTTPS hoặc mailto hợp lệ.','error');return}const a=document.createElement('a');a.href=raw;a.target='_blank';a.rel='noopener noreferrer';a.textContent=$('link-text').value.trim()||raw;$('link-dialog').close();insertNode(a)};
  $('attach').onmousedown=e=>e.preventDefault();$('attach').onclick=()=>{storeSelection();$('file-input').click()};$('file-input').onchange=()=>{addFiles([...$('file-input').files]);$('file-input').value=''};
  $('preview').onclick=preview;$('close-preview').onclick=()=>$('preview-dialog').close();$('save-draft').onclick=saveDraft;$('load-draft').onclick=()=>$('draft-input').click();$('draft-input').onchange=()=>{loadDraft($('draft-input').files[0]);$('draft-input').value=''};
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});newPost(true);setBusy(false);
})();


