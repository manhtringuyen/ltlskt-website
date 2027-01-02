'use strict';
(async()=>{
const root=new URL('../',document.currentScript.src),T=window.LTLSKTTaxonomy;
const main=document.querySelector('main.wrap'),layout=main?.querySelector('.layout'),heading=main?.querySelector('.heading'),body=layout?.querySelector('article.body');
if(!main||!layout||!heading||!body)return;
try{
const path=decodeURI(location.pathname.slice(root.pathname.length)).replace(/\/$/,'/index.html');
if(/^\d{4}\/\d{2}\/\d{2}\/[a-z0-9][a-z0-9-]*\/index\.html$/.test(path)&&!heading.querySelector('.article-edit-link')){
  const edit=document.createElement('a'),url=new URL('admin/',root);
  url.searchParams.set('edit',path);edit.href=url.href;edit.className='article-edit-link';edit.textContent='Chỉnh sửa bài viết';
  (heading.querySelector('.meta')||heading).append(edit);
}
if(!T)return;
const posts=await fetch(new URL('data/posts.json',root),{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('archive');return r.json()});
const p=posts.find(x=>x.path===path);if(!p)return;
const {g,i,t}=T.resolve(p)||T.resolve(T.locate(p));const route=(item,tab=0)=>new URL(g.slug+'/?'+new URLSearchParams({muc:item[0],tab:String(tab)}),root);
const link=(label,url,current)=>{const a=document.createElement('a');a.textContent=label;a.href=url;if(current)a.setAttribute('aria-current','page');return a};
document.body.classList.add('article-context');main.style.setProperty('--tone','var(--'+g.key+')');
const nav=document.querySelector('.nav');if(nav)for(const a of nav.querySelectorAll('a')){if(new URL(a.href).pathname===new URL(g.slug+'/',root).pathname)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
window.LTLSKTInfo?.addSummary(body,path);
const faculty=()=>window.LTLSKTFaculty?Promise.resolve(window.LTLSKTFaculty):new Promise((ok,bad)=>{const s=document.createElement('script');s.src=new URL('assets/faculty.js?v=2',root);s.onload=()=>ok(window.LTLSKTFaculty);s.onerror=bad;document.head.append(s)});
faculty().then(f=>f.article(body,path)).catch(()=>{});
const back=main.querySelector('a.back');if(back){back.href=route(i,t);back.textContent='← Quay lại danh sách'}
const typ=heading.querySelector('.type');if(typ)typ.remove();
const band=document.createElement('div');band.className='article-section-tabs';
const tabs=document.createElement('nav');tabs.className='section-tabs';tabs.setAttribute('aria-label','Chuyên mục');for(const item of T.visibleItems(g,i[4]?.parent?'':i[0]))tabs.append(link(item[1],route(item),item===i||item[0]===i[4]?.parent));band.append(tabs);main.insertBefore(band,heading);
const old=layout.querySelector('aside.source');const topics=document.createElement('nav');topics.className='article-topics';topics.setAttribute('aria-label','Chủ đề');
if(old){const external=[...old.querySelectorAll('a[href]')].filter(a=>new URL(a.href).origin!==root.origin);if(external.length){const sources=document.createElement('div');sources.className='article-original-sources';for(const a of external)sources.append(a);body.append(sources)}old.remove()}
if(i[3].length>1){T.visibleTabs(i,t).forEach(j=>topics.append(link(i[3][j],route(i,j),t===j)));layout.append(topics)}else layout.classList.add('no-topics')
window.LTLSKTInfo?.revealCurrent();
}catch(e){console.warn('Không tải được điều hướng bài viết',e)}
})();
