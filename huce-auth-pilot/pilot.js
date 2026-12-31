'use strict';
// Public configuration only. OAuth client configured; set Worker endpoint after deployment.
const CLIENT_ID = '48331430087-ulnapltam1jp8k7s39tjcnje18pib0v1.apps.googleusercontent.com';
const WORKER_ENDPOINT = 'https://ltlskt-huce-auth-pilot.trinm-26a.workers.dev/session';
if(new URLSearchParams(location.search).get('enroll')!=='1'){
  location.replace(new URL('../admin/',location.href));
}else window.addEventListener('load', () => {
  const status=document.getElementById('status');
  if(!/^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(CLIENT_ID)||
     !/^https:\/\/[a-z0-9.-]+\/session$/.test(WORKER_ENDPOINT)) {
    status.textContent='Chưa cấu hình Google OAuth và Worker. Đăng nhập chưa được kích hoạt.';
    return;
  }
  if(!window.google?.accounts?.id){status.textContent='Chưa tải được Google Identity Services.';return;}
  google.accounts.id.initialize({client_id:CLIENT_ID,hd:'huce.edu.vn',auto_select:false,callback:async result=>{
    document.getElementById('github-check').textContent='';
    document.getElementById('enrollment').hidden=true;
    document.getElementById('role-config').value='';
    status.textContent='Đang xác minh danh tính…';
    try{
      const response=await fetch(WORKER_ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+result.credential},credentials:'omit',cache:'no-store',redirect:'error'});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Không thể đăng nhập.');
      const enrollment=document.getElementById('enrollment');
      enrollment.hidden=true;
      if(data.enrollmentOnly){
        status.textContent='Danh tính Google HUCE đã được xác minh: '+data.email+'\nChưa cấp quyền. Quản trị viên cần ghép cấu hình bên dưới vào AUTHORIZED_USERS_JSON, giữ nguyên các tài khoản hiện có.';
        const config=JSON.stringify({[data.email]:{role:data.enrollmentRole==='editor'?'editor':'admin',sub:data.sub}});
        document.getElementById('role-config').value=config;
        enrollment.hidden=false;
        document.getElementById('copy-config').onclick=async()=>{try{await navigator.clipboard.writeText(config);document.getElementById('copy-config').textContent='Đã sao chép';}catch{document.getElementById('role-config').select();}};
        return;
      }
      status.textContent='Đã xác minh: '+data.email+' · '+(data.role==='admin'?'Quản trị viên':'Biên tập viên')+(data.publishingAvailable?'\nTài khoản đã có quyền sử dụng trang quản trị. Hãy chọn Vào trang quản trị.':'\nDịch vụ xuất bản hiện chưa khả dụng. Hãy liên hệ quản trị viên.');
      if(data.role==='admin'){
        const checker=document.getElementById('github-check');
        checker.textContent='Đang kiểm tra GitHub App…';
        try {
          const checked=await fetch(WORKER_ENDPOINT.replace(/\/session$/,'/github-check'),{method:'POST',headers:{Authorization:'Bearer '+result.credential},credentials:'omit',cache:'no-store',redirect:'error'});
          const info=await checked.json();
          if(!checked.ok)throw new Error(info.error||'Không kết nối được GitHub.');
          checker.textContent='Kết nối GitHub thành công: '+info.repository+' · nhánh '+info.branch+' · quyền Contents đã được xác nhận.';
        } catch(err){checker.textContent='Kiểm tra GitHub: '+err.message;}
      }
    }catch(e){status.textContent=e.message;}
  }});
  google.accounts.id.renderButton(document.getElementById('google-button'),{theme:'outline',size:'large',text:'signin_with'});
  status.textContent='Chọn tài khoản Google HUCE đã được cấp quyền.';
});
