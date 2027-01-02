#!/usr/bin/env python3
"""Read the authorized public Page only; no Facebook write operations or HTML scraping."""
import argparse,datetime as dt,hashlib,html as stdhtml,json,os,re
from pathlib import Path
from urllib.parse import urlsplit,parse_qs,unquote
import requests
from lxml import html,etree
from sync_wordpress import TZ,slug,blobsha,render_article,render_lists,sorted_posts
from storage_router import route
PAGE='302994306471348'
VERSION='v27.0'
CONFIG='data/fb-sync-config.json'
STATE='data/fb-sync-state.json'
FIELDS='id,message,created_time,permalink_url,from{id},is_published,is_hidden,privacy,attachments{media_type,type,url,target{id,url},media,subattachments{media_type,type,url,target{id,url},media}}'
WP=re.compile(r'(?<![a-z0-9.-])(?:[a-z0-9-]+\.)*(?:ltlskt-dhxd\.com|ltlskt\.wordpress\.com|ltlskt\.files\.wordpress\.com|manhtringuyen\.github\.io)(?![a-z0-9.-])',re.I)
SHORT=re.compile(r'(?<![a-z0-9.-])(?:bit\.ly|tinyurl\.com|t\.co|fb\.me|ow\.ly|shorturl\.at)(?![a-z0-9.-])',re.I)
PAGEPOST=re.compile(r'^'+PAGE+r'_[0-9]+$')
MAX_IMG=10*1024*1024
def read(root,path):return json.loads((root/path).read_text())
def encode(x):return (json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode()
def wordpress_link(value):
    if isinstance(value,dict):return any(wordpress_link(v) for v in value.values())
    if isinstance(value,list):return any(wordpress_link(v) for v in value)
    if not isinstance(value,str):return False
    for _ in range(4):
        if WP.search(value):return True
        nxt=stdhtml.unescape(unquote(value))
        if nxt==value:break
        value=nxt
    return False
def fb_permalink(s):
    try:
        u=urlsplit(s)
        return u.scheme=='https' and (u.hostname=='facebook.com' or u.hostname.endswith('.facebook.com')) and not u.username and not u.password and not u.port
    except (ValueError,AttributeError,TypeError):return False
def canon(s):
    if not fb_permalink(s):return ''
    u=urlsplit(s);q=parse_qs(u.query)
    if q.get('story_fbid'):return q['story_fbid'][0]
    p=u.path.rstrip('/')
    if '/posts/' in p:return p.split('/posts/',1)[1]
    return ''
def attachments(p):
    container=p.get('attachments') or {}
    if container.get('paging',{}).get('next'):raise ValueError('Attachment list incomplete')
    return container.get('data') or []
def classify(p):
    if p.get('is_published') is not True or p.get('is_hidden') is not False or p.get('privacy',{}).get('value')!='EVERYONE' or str(p.get('from',{}).get('id'))!=PAGE or not PAGEPOST.fullmatch(str(p.get('id',''))) or not fb_permalink(p.get('permalink_url')):return 'not-public'
    if wordpress_link(p):return 'wordpress'
    if SHORT.search(json.dumps(p,ensure_ascii=False)):return 'shared'
    # Only native posts: omit shared posts and ambiguous attachments rather than copying them.
    for a in attachments(p):
        typ=str(a.get('type','')).lower();media=str(a.get('media_type','')).lower()
        if typ in ('share','reshare','shared_post') or media in ('share','shared_post'):return 'shared'
        target=a.get('target',{}).get('url') or a.get('url') or ''
        if typ not in ('photo','album','video','video_inline','video_autoplay','link','status') and media not in ('photo','album','video','link'):return 'shared'
        if media=='link' or typ=='link':
            # Native external links are allowed; a link to another Facebook post is not.
            if fb_permalink(target):return 'shared'
    return 'eligible'
def clean_token(value):
    token=re.sub(r'\s+', '', value)
    return token if re.fullmatch(r'[A-Za-z0-9_.-]+', token) else ''
class GraphError(RuntimeError):pass
def graph(token,path,params):
    try:
        r=requests.get('https://graph.facebook.com/'+VERSION+'/'+path,params=params,headers={'Authorization':'Bearer '+token},timeout=45,allow_redirects=False)
    except requests.RequestException as exc:raise GraphError('transport '+type(exc).__name__) from None
    if r.status_code!=200:
        try:
            er=r.json().get('error',{});code=er.get('code');sub=er.get('error_subcode')
        except (ValueError,AttributeError):code=sub=None
        raise GraphError('HTTP '+str(r.status_code)+' / code '+str(code if type(code) is int else '-')+' / subcode '+str(sub if type(sub) is int else '-'))
    try: obj=r.json()
    except ValueError:raise RuntimeError('Meta API invalid response') from None
    if not isinstance(obj,dict) or 'error' in obj:raise RuntimeError('Meta API rejected the request')
    return obj
def load_page(token,since):
    try: identity=graph(token,'me',{'fields':'id'})
    except GraphError as exc:raise GraphError('identity '+str(exc)) from None
    if str(identity.get('id'))!=PAGE:raise GraphError('page-id-mismatch')
    p={'fields':FIELDS,'limit':50,'since':int(since.timestamp())};out=[];seen=set()
    for _ in range(40):
        obj=graph(token,PAGE+'/published_posts',p)
        if not isinstance(obj.get('data'),list):raise RuntimeError('Unexpected published posts response')
        out.extend(obj['data']);paging=obj.get('paging') or {}
        if not paging.get('next'):return out
        after=paging.get('cursors',{}).get('after')
        if not after or after in seen:raise RuntimeError('Invalid Meta paging cursor')
        seen.add(after);p['after']=after
    raise RuntimeError('Meta pagination limit reached; review sync window')
def photo_bytes(url):
    # Send no Graph credentials to image hosts; never follow redirects to arbitrary sites.
    try:
        u=urlsplit(url);h=u.hostname or ''
        if u.scheme!='https' or not (h=='fbcdn.net' or h.endswith('.fbcdn.net')) or u.username or u.password or u.port not in (None,443):raise ValueError()
        with requests.get(url,timeout=(10,45),stream=True,allow_redirects=False) as r:
            if r.status_code!=200:raise ValueError()
            data=bytearray()
            for b in r.iter_content(65536):
                data.extend(b)
                if len(data)>MAX_IMG:raise ValueError()
        b=bytes(data)
        ext='jpg' if b.startswith(b'\xff\xd8\xff') else 'png' if b.startswith(b'\x89PNG\r\n\x1a\n') else 'webp' if b[:4]==b'RIFF' and b[8:12]==b'WEBP' else 'gif' if b.startswith((b'GIF87a',b'GIF89a')) else None
        if not ext:raise ValueError()
        return b,ext
    except (ValueError,requests.RequestException,TypeError):raise RuntimeError('Native image cannot be verified') from None
def build_body(p,fetch=photo_bytes):
    body=html.Element('div');imgs={}
    for line in (p.get('message') or '').splitlines():
        if line.strip():etree.SubElement(body,'p').text=line
    def add(a):
        children=a.get('subattachments') or {}
        if children.get('paging',{}).get('next'):raise ValueError('Incomplete photo album')
        if children.get('data'):
            for x in children['data']:add(x)
            return
        typ=str(a.get('type','')).lower();media=str(a.get('media_type','')).lower()
        if media=='photo' or typ=='photo':
            if len(imgs)>=25:raise ValueError('Too many photos')
            src=a.get('media',{}).get('image',{}).get('src')
            b,ext=fetch(src);path='assets/uploads/fb-'+hashlib.sha256(b).hexdigest()[:24]+'.'+ext
            if path not in imgs:etree.SubElement(body,'img',src='../../../../'+path,alt='Ảnh từ Facebook Nhóm chuyên môn',loading='lazy')
            imgs[path]=b
        elif typ=='album' or media=='album':raise ValueError('Empty or incomplete album')
    for a in attachments(p):add(a)
    if sum(map(len,imgs.values()))>30*1024*1024:raise ValueError('Photo album size exceeds 30 MB')
    etree.SubElement(etree.SubElement(body,'p'),'a',href=p['permalink_url'],target='_blank',rel='noopener noreferrer').text='Xem bài viết gốc trên Facebook'
    return body,imgs
def duplicate(p,posts,state):
    pid=p['id'];permalink=canon(p['permalink_url']);stamp=int(dt.datetime.fromisoformat(p['created_time'].replace('Z','+00:00')).timestamp())
    if pid in state['posts']:return True
    for x in posts:
        if x.get('facebookId')==pid or (permalink and canon(x.get('facebookSource',''))==permalink) or (x.get('source')=='facebook' and x.get('facebookTimestamp')==stamp):return True
    return False
def synchronize(root,items,now,fetch=photo_bytes):
    cfg=read(root,CONFIG);state=read(root,STATE);posts=read(root,'data/posts.json');trash=read(root,'data/trash.json')
    historic=[*posts,*[x['post'] for x in trash.get('items',[])]];reserved={x['path'] for x in historic}|{x['path'] for x in trash.get('purged',[])}
    staged={};counts={'new':0,'wordpress':0,'shared':0,'not-public':0,'duplicate':0,'errors':0,'remaining':0}
    template=(root/'scripts/article-template.html').read_text()
    seen=set()
    for p in sorted(items,key=lambda p:str(p.get('created_time',''))):
        try:
            typ=classify(p)
            if typ!='eligible':counts[typ]+=1;continue
            when=dt.datetime.fromisoformat(p['created_time'].replace('Z','+00:00')).astimezone(TZ)
            if when.date()<dt.date.fromisoformat(cfg['cutoff']):continue
            pid=p['id']
            if pid in seen or duplicate(p,historic,state):counts['duplicate']+=1;continue
            seen.add(pid)
            if counts['new']>=cfg['batchSize']:counts['remaining']+=1;continue
            message=' '.join((p.get('message') or '').split())
            title=next((x.strip() for x in (p.get('message') or '').splitlines() if x.strip()),'Hoạt động Nhóm chuyên môn')[:180]
            key=hashlib.sha256(pid.encode()).hexdigest()[:12];path=when.strftime('%Y/%m/%d')+'/fb-'+slug(title)[:65]+'-'+key+'/index.html'
            if path in reserved or (root/path).exists():state['posts'][pid]={'path':path};counts['duplicate']+=1;continue
            body,imgs=build_body(p,fetch)
            if sum(len(v) for k,v in staged.items() if k.startswith('assets/uploads/'))+sum(map(len,imgs.values()))>80*1024*1024:counts['remaining']+=1;continue
            post={'title':title,'date':when.date().isoformat(),'category':'Hoạt động','shortTitle':'','summary':message[:180],'path':path,'source':'facebook','facebookId':pid,'facebookSource':p['permalink_url'],'facebookTimestamp':int(when.timestamp()),'section':'general','topic':'hoat-dong','subtopic':2}
            page=render_article(template,post,body);staged.update(imgs);staged[path]=page;posts.append(post);historic.append(post);reserved.add(path)
            state['posts'][pid]={'path':path,'localBlob':blobsha(page)};counts['new']+=1
        except (ValueError,TypeError,KeyError,RuntimeError,AttributeError):counts['errors']+=1
    state['status']='connected';state.pop('diagnostic',None);old=state.get('lastResult') or {}
    if counts['new'] or old.get('at','')[:10]!=now.date().isoformat() or any(old.get(k)!=v for k,v in counts.items()):
        state['lastResult']={'at':now.isoformat(timespec='seconds'),**counts}
        staged[STATE]=encode(state)
    if not counts['errors'] and not counts['remaining']:
        if str(state.get('lastSuccess',''))[:10]!=now.date().isoformat():
            state['lastSuccess']=now.isoformat(timespec='seconds');staged[STATE]=encode(state)
    if counts['new']:
        posts=sorted_posts(posts);staged['data/posts.json']=encode(posts);staged.update(render_lists(root,posts));staged[STATE]=encode(state)
    return staged,counts
def write_status(root,status,diagnostic=None):
    state=read(root,STATE)
    if state.get('status')!=status or state.get('diagnostic')!=diagnostic:
        state['status']=status;state['diagnostic']=diagnostic;(root/STATE).write_bytes(encode(state))
    print('Facebook sync:',status,diagnostic or '')
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--root',type=Path,default=Path('.'));args=parser.parse_args();root=args.root.resolve()
    cfg=read(root,CONFIG);state=read(root,STATE)
    if cfg.get('pageId')!=PAGE:raise SystemExit('Unauthorized Page configuration')
    if not cfg.get('enabled'):print('Facebook sync disabled');return
    raw=os.environ.get('FACEBOOK_PAGE_ACCESS_TOKEN','')
    if not raw:write_status(root,'not-connected');return
    token=clean_token(raw)
    if not token:write_status(root,'connection-error','invalid-token-format');return
    now=dt.datetime.now(TZ);cutoff=dt.datetime.combine(dt.date.fromisoformat(cfg['cutoff']),dt.time(),TZ)
    since=cutoff
    if state.get('lastSuccess'):
        since=max(cutoff,dt.datetime.fromisoformat(state['lastSuccess'])-dt.timedelta(days=30))
    try:
        stage='read-page';items=load_page(token,since)
        stage='process-posts';staged,counts=synchronize(root,items,now)
        stage='storage';
        if staged:staged=route(staged,root,state_path=STATE)
        stage='write-local'
        for path,b in staged.items():
            target=root/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(b)
        print('Facebook sync:',json.dumps(counts))
    except Exception as error:
        # Do not print exceptions, response bodies, tokens or signed media URLs.
        write_status(root,'connection-error',stage+(': '+str(error) if isinstance(error,GraphError) else ''))
        print('Facebook sync unable to complete; verify Meta permissions or storage connection.')
if __name__=='__main__':main()
