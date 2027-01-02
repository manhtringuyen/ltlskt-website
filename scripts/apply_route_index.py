"""Compile classification and learning metadata from article links into deployed indexes.

The authenticated CMS already supports ordinary HTTPS links, so metadata is saved in
the same atomic article write (and restored with the article). Source files are not
modified here; this script runs against the staged public site.
"""
import base64
from datetime import date
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, parse_qs

root=Path(sys.argv[1])
site='https://manhtringuyen.github.io/ltlskt-website/'
groups=json.loads((root/'data/taxonomy.json').read_text(encoding='utf-8'))
by_path={urlsplit(site+g['slug']+'/').path:g for g in groups}
aliases={'sinh-vien':[0,1,2,3,7],'hoat-dong':[0,4,5,6]}
def follow(section,topic,t):
    # Deleted items keep their id/index and forward to the chosen destination (see assets/structure-model.js).
    for _ in range(50):
        item=next((i for g in groups if g['key']==section for i in g['items'] if i[0]==topic),None)
        meta=item[4] if item and len(item)>4 else {}
        to=meta.get('deleted') or meta.get('deletedTabs',{}).get(str(t))
        if not to: break
        section,topic,t=to['section'],to['topic'],to['subtopic']
    return section,topic,t

def canonical(section,topic,t):
    if section=='training' and topic in aliases:
        t=aliases[topic][t] if 0<=t<len(aliases[topic]) else 0
        topic='thong-tin-hoc-tap'
    if section=='research' and topic=='huong-nghien-cuu': t=0
    section,topic,t=follow(section,topic,t)
    return {'section':section,'topic':topic,'subtopic':t}

def valid_date(s):
    try:
        return isinstance(s,str) and bool(re.fullmatch(r'20\d{2}-\d{2}-\d{2}',s)) and date.fromisoformat(s).isoformat()==s
    except ValueError:
        return False

def valid_time(s):
    return isinstance(s,str) and bool(re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',s))

def string(s,n):
    if not isinstance(s,str) or len(s)>n: raise ValueError('Invalid schedule text')
    return s.strip()

def validate_schedule(n):
    if not isinstance(n,dict): raise ValueError('Invalid schedule')
    out={}
    has_scopes='pinHome' in n or 'pinCategory' in n
    for key in ('pinHome','pinCategory'):
        if key in n and not isinstance(n[key],bool): raise ValueError('Invalid pin scope')
        if n.get(key) is True or (not has_scopes and n.get('pinnedUntil')): out[key]=True
    if n.get('pinnedUntil'):
        if not valid_date(n['pinnedUntil']): raise ValueError('Invalid pin date')
        if out.get('pinHome') or out.get('pinCategory'): out['pinnedUntil']=n['pinnedUntil']
    if n.get('period'):
        p=n['period']
        if not isinstance(p,dict) or not valid_date(p.get('start')) or not valid_date(p.get('end')) or p['end']<=p['start']: raise ValueError('Invalid period')
        title=string(p.get('title',''),100)
        if not title: raise ValueError('Missing period title')
        out['period']={'title':title,'group':string(p.get('group',''),80),'start':p['start'],'end':p['end']}
    if 'deadlines' in n:
        ds=n['deadlines']
        if not isinstance(ds,list) or len(ds)>8: raise ValueError('Invalid deadlines')
        out['deadlines']=[]
        for d in ds:
            if not isinstance(d,dict) or not valid_date(d.get('date')): raise ValueError('Invalid deadline')
            x={'date':d['date'],'title':string(d.get('title',''),130)}
            if not x['title']: raise ValueError('Missing deadline title')
            for k in ['group','place','note']:
                if d.get(k): x[k]=string(d[k],180 if k=='note' else 100)
            for k in ['startTime','endTime']:
                if d.get(k):
                    if not valid_time(d[k]): raise ValueError('Invalid time')
                    x[k]=d[k]
            if x.get('startTime') and x.get('endTime') and x['startTime']>x['endTime']: raise ValueError('Invalid time range')
            out['deadlines'].append(x)
    if 'facts' in n:
        fs=n['facts']
        if not isinstance(fs,list) or len(fs)>12: raise ValueError('Invalid facts')
        out['facts']=[]
        for f in fs:
            if not isinstance(f,list) or len(f)!=2: raise ValueError('Invalid fact')
            a,b=string(f[0],80),string(f[1],200)
            if a and b: out['facts'].append([a,b])
    return out

class Classifier(HTMLParser):
    def __init__(self,base):
        super().__init__(convert_charrefs=True)
        self.base=base
        self.routes=[]
        self.schedule=None
    def handle_starttag(self,tag,attrs):
        if tag!='a': return
        try:
            href=dict(attrs).get('href') or ''
            u=urlsplit(urljoin(self.base,href))
            if u.scheme!='https' or u.netloc!='manhtringuyen.github.io': return
            g=by_path.get(u.path)
            if not g: return
            q=parse_qs(u.query)
            if u.fragment=='ltlskt-schedule' and g['key']=='training':
                raw=q.get('schedule',[''])[0]
                if not re.fullmatch(r'[A-Za-z0-9_-]{1,3700}',raw): raise ValueError('Invalid schedule payload')
                self.schedule=validate_schedule(json.loads(base64.urlsafe_b64decode(raw+'='*(-len(raw)%4))))
            elif u.fragment=='ltlskt-routing':
                r=canonical(g['key'],q.get('muc',[''])[0],int(q.get('tab',['0'])[0]))
                g=next(x for x in groups if x['key']==r['section'])
                item=next((i for i in g['items'] if i[0]==r['topic'] and i[0]!='tong-quan'),None)
                if item and 0<=r['subtopic']<len(item[3]) and r not in self.routes: self.routes.append(r)
        except (ValueError,TypeError,UnicodeError,KeyError):
            print('Ignored invalid metadata:',self.base)

path=root/'data/posts.json'
posts=json.loads(path.read_text(encoding='utf-8'))
schedule_path=root/'data/student-info.json'
notices={}
count=0
for post in posts:
    rel=post.get('path','')
    if not re.fullmatch(r'20\d{2}/\d{2}/\d{2}/[a-z0-9][a-z0-9-]*/index\.html',rel): continue
    if post.get('section') and post.get('topic'):
        post.update(canonical(post['section'],post['topic'],int(post.get('subtopic') or 0)))
    file=root/rel
    if not file.is_file(): continue
    html=file.read_text(encoding='utf-8')
    if '#ltlskt-routing' not in html and '#ltlskt-schedule' not in html:
        continue
    parser=Classifier(site+rel)
    parser.feed(html)
    if parser.routes:
        post.update(parser.routes[0]);post["routes"]=parser.routes;count+=1
    if parser.schedule is not None:
        if any(parser.schedule.values()): notices[rel]=parser.schedule
path.write_text(json.dumps(posts,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
schedule_path.write_text(json.dumps({'version':1,'notices':notices},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'Applied explicit classification to {count} articles; compiled {len(notices)} learning records.')

