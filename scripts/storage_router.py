"""Publish WordPress attachments before the website commit; no long-lived GitHub secret."""
import base64, hashlib, json, os, re
from pathlib import Path
import requests
OWNER='manhtringuyen'
MEDIA=('ltlskt-media-01','ltlskt-media-02')
DOCS=('ltlskt-documents',)
ROOT='https://manhtringuyen.github.io/'
WORKER='https://ltlskt-huce-auth-pilot.trinm-26a.workers.dev'
LIMIT=800_000_000
IMAGE={'.jpg','.jpeg','.png','.webp','.gif'}
ATTR=re.compile(rb'\b(?:src|href)="(?:\.\./)*(assets/uploads/[A-Za-z0-9._-]+)(?=[#?"&])')
def sha(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
def token_for(name):
    url=os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'];auth=os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']
    r=requests.get(url,params={'audience':'ltlskt-wordpress-storage'},headers={'Authorization':'Bearer '+auth},timeout=20);r.raise_for_status()
    r=requests.post(WORKER+'/storage/actions-token',params={'repository':name},headers={'Authorization':'Bearer '+r.json()['value']},timeout=30)
    if r.status_code==404:return None
    r.raise_for_status();return r.json()['token']
class Repository:
    def __init__(self,name,token):
        self.name=name;self.session=requests.Session();self.session.headers.update({'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'})
        self.head=self.api('git/ref/heads/main')['object']['sha'];self.base=self.api('git/commits/'+self.head)['tree']['sha']
        t=self.api('git/trees/'+self.base+'?recursive=1')
        if t.get('truncated'):raise RuntimeError('Incomplete storage inventory')
        self.files={x['path']:x for x in t['tree'] if x['type']=='blob'};self.size=sum(x['size'] for x in self.files.values())
    def api(self,path,method='GET',body=None):
        r=self.session.request(method,'https://api.github.com/repos/'+OWNER+'/'+self.name+'/'+path,json=body,timeout=120)
        r.raise_for_status();return r.json()
    def upload(self,files):
        if not files:return
        tree=[]
        for p,data in files.items():
            b=self.api('git/blobs','POST',{'content':base64.b64encode(data).decode(),'encoding':'base64'})
            if b['sha']!=sha(data):raise RuntimeError('Storage blob mismatch')
            tree.append({'path':p,'mode':'100644','type':'blob','sha':b['sha']})
        t=self.api('git/trees','POST',{'base_tree':self.base,'tree':tree})
        c=self.api('git/commits','POST',{'tree':t['sha'],'parents':[self.head],'message':'WordPress: lưu tệp công khai'})
        self.api('git/refs/heads/main','PATCH',{'sha':c['sha'],'force':False})
def repositories(names):
    for name in names:
        token=token_for(name)
        if token:yield Repository(name,token)
def route(staged,root,get_repositories=repositories):
    pages={p:b for p,b in staged.items() if p.endswith('/index.html') and p[:4].isdigit()}
    paths={m[1].decode() for b in pages.values() for m in ATTR.finditer(b)}
    paths.update(p for p in staged if p.startswith('assets/uploads/'))
    urls={}
    # The four migrated JPEGs are pixel-identical but use smaller lossless byte representations.
    # Only allow the exact old/new Git blob SHA pairs that were independently verified.
    equivalences_path=root/'scripts/legacy-optimized-shas.json'
    equivalences=json.loads(equivalences_path.read_text()) if equivalences_path.is_file() else {}
    for image,names in [(True,MEDIA),(False,DOCS)]:
        todo={p for p in paths if (Path(p).suffix.lower() in IMAGE)==image}
        if not todo:continue
        for repo in get_repositories(names):
            for p in sorted(todo & repo.files.keys()):
                if p in staged and sha(staged[p])!=repo.files[p]['sha']:
                    pair=equivalences.get(p,{})
                    if repo.name!='ltlskt-media-01' or pair.get('source')!=sha(staged[p]) or pair.get('destination')!=repo.files[p]['sha']:
                        raise RuntimeError('Storage filename collision: '+p)
                urls[p]=ROOT+repo.name+'/'+p;todo.remove(p)
            if not todo:break
            files={p:staged[p] if p in staged else (root/p).read_bytes() for p in todo}
            if repo.size+sum(map(len,files.values()))>LIMIT:continue
            repo.upload(files)
            for p in todo:urls[p]=ROOT+repo.name+'/'+p
            todo.clear();break
        if todo:raise RuntimeError('No writable storage repository with enough capacity; no posts committed')
    result={p:b for p,b in staged.items() if not p.startswith('assets/uploads/')}
    state_path='data/wp-sync-state.json'
    if pages:
        state=json.loads(result[state_path])
        changes={}
        for p,b in pages.items():
            def repl(m):
                path=m[1].decode();return m[0].split(b'"',1)[0]+b'"'+urls[path].encode()
            new=ATTR.sub(repl,b);result[p]=new;changes[sha(b)]=sha(new)
        for v in state['posts'].values():
            if v.get('localBlob') in changes:v['localBlob']=changes[v['localBlob']]
        result[state_path]=(json.dumps(state,ensure_ascii=False,indent=2)+'\n').encode()
    return result
