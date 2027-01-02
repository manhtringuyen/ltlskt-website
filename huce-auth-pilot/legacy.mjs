import map from '../data/legacy-upload-map.json' with {type:'json'};
const root='https://manhtringuyen.github.io/';
export function legacyURL(value){
  try{
    if(typeof value!=='string')return value;
    const u=new URL(value,root+'ltlskt-website/');
    if(u.origin!==root.slice(0,-1)||u.username||u.password)return value;
    const m=u.pathname.match(/^\/ltlskt-website\/assets\/uploads\/([^/]+)$/);
    if(!m)return value;
    const name=decodeURIComponent(m[1]),repo=Object.hasOwn(map,name)?map[name]:null;
    if(!['ltlskt-media-01','ltlskt-documents'].includes(repo))return value;
    return root+repo+'/assets/uploads/'+encodeURIComponent(name)+u.search+u.hash;
  }catch{return value}
}
export function rewriteLegacyHTML(body){
  return body.replace(/\b(src|href)=(["'])(?:(?:https:\/\/manhtringuyen\.github\.io\/ltlskt-website\/)|(?:\/ltlskt-website\/)|(?:\.\.?\/)*)(assets\/uploads\/[A-Za-z0-9._+~-]+)([^"'<>\s]*)\2/g,(all,attr,q,path,tail)=>{
    const value=legacyURL(path+tail);return value===path+tail?all:attr+'='+q+value+q;
  });
}
