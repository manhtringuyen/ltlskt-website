"""Read CMS classification links into the deployed post index.

Works with the existing authenticated publishing API, which only accepts its legacy
category field. Source posts and WordPress state are never modified by this build step.
"""
import json, sys, re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, parse_qs
root=Path(sys.argv[1])
site='https://manhtringuyen.github.io/ltlskt-website/'
groups=json.loads((root/'data/taxonomy.json').read_text(encoding='utf-8'))
by_path={urlsplit(site+g['slug']+'/').path:g for g in groups}
class Classifier(HTMLParser):
    def __init__(self,base):
        super().__init__(convert_charrefs=True)
        self.base=base
        self.route=None
    def handle_starttag(self,tag,attrs):
        if tag!='a': return
        try:
            href=dict(attrs).get('href') or ''
            u=urlsplit(urljoin(self.base,href))
            if u.scheme!='https' or u.netloc!='manhtringuyen.github.io' or u.fragment!='ltlskt-routing': return
            g=by_path.get(u.path)
            if not g: return
            q=parse_qs(u.query)
            item=next((i for i in g['items'] if i[0]==q.get('muc',[''])[0]),None)
            t=int(q.get('tab',['0'])[0])
            if item and 0<=t<len(item[3]):
                self.route={'section':g['key'],'topic':item[0],'subtopic':t}
        except (ValueError,TypeError): pass
path=root/'data/posts.json'
posts=json.loads(path.read_text(encoding='utf-8'))
count=0
for post in posts:
    rel=post.get('path','')
    if not re.fullmatch(r'20\d{2}/\d{2}/\d{2}/[a-z0-9][a-z0-9-]*/index\.html',rel): continue
    file=root/rel
    if not file.is_file(): continue
    html=file.read_text(encoding='utf-8')
    if '#ltlskt-routing' not in html: continue
    parser=Classifier(site+rel)
    parser.feed(html)
    if parser.route:
        post.update(parser.route)
        count+=1
path.write_text(json.dumps(posts,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'Applied explicit classification to {count} articles.')
