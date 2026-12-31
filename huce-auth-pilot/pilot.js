'use strict';
// Public configuration only. OAuth client configured; set Worker endpoint after deployment.
const CLIENT_ID = '48331430087-ulnapltam1jp8k7s39tjcnje18pib0v1.apps.googleusercontent.com';
const WORKER_ENDPOINT = '';
window.addEventListener('load', () => {
  const status=document.getElementById('status');
  if(!/^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(CLIENT_ID)||
     !/^https:\/\/[a-z0-9.-]+\/session$/.test(WORKER_ENDPOINT)) {
    status.textContent='Chưa cấu hình Google OAuth và Worker. Đăng nhập chưa được kích hoạt.';
    return;
  }
  if(!window.google?.accounts?.id){status.textContent='Chưa tải được Google Identity Services.';return;}
  google.accounts.id.initialize({client_id:CLIENT_ID,hd:'huce.edu.vn',auto_select:false,callback:async result=>{
    status.textContent='Đang xác minh danh tính…';
    try{
      const response=await fetch(WORKER_ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+result.credential},credentials:'omit',cache:'no-store',redirect:'error'});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Không thể đăng nhập.');
      status.textContent='Đã xác minh: '+data.email+' · '+(data.role==='admin'?'Quản trị viên':'Biên tập viên')+'\nChưa bật chức năng xuất bản.';
    }catch(e){status.textContent=e.message;}
  }});
  google.accounts.id.renderButton(document.getElementById('google-button'),{theme:'outline',size:'large',text:'signin_with'});
  status.textContent='Chọn tài khoản Google HUCE đã được cấp quyền.';
});
