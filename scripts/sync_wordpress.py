#!/usr/bin/env python3
"""Mirror public LTLSKT WordPress posts. No WordPress credentials or writes."""
import argparse
import datetime as dt
import hashlib
import html as stdhtml
import json
import os
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote, urlencode
from zoneinfo import ZoneInfo

import requests
from lxml import html, etree

API = "https://public-api.wordpress.com/wp/v2/sites/5854052/posts"
SOURCE_HOSTS = {"ltlskt-dhxd.com", "ltlskt.wordpress.com"}
MEDIA_HOSTS = SOURCE_HOSTS | {"ltlskt.files.wordpress.com", "i0.wp.com", "i1.wp.com", "i2.wp.com"}
EXTENSIONS = {"pdf","jpg","jpeg","png","gif","webp","doc","docx","xls","xlsx","ppt","pptx","dwg","zip","csv","txt","odt","ods","odp"}
IMAGE_EXT = {"jpg","jpeg","png","gif","webp"}
ALLOWED = set("p div span br hr h1 h2 h3 h4 h5 h6 strong b em i u s del ins mark small sub sup blockquote pre code ul ol li dl dt dd figure figcaption table thead tbody tfoot tr th td caption a img".split())
DROP = set("script style object embed iframe form input button textarea select option link meta base svg math template noscript audio video source".split())
PATH_RE = re.compile(r"\d{4}/\d{2}/\d{2}/[a-z0-9][a-z0-9-]*/index\.html")
TZ = ZoneInfo("Asia/Ho_Chi_Minh")
SESSION = requests.Session()
SESSION.headers["User-Agent"] = "LTLSKT-public-mirror/1.0"
MAX_FILE = 90 * 1024 * 1024
FIELDS = "id,date,modified_gmt,slug,status,link,title,content,excerpt,categories"

def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))

def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")

def norm(s):
    return "".join(c for c in unicodedata.normalize("NFD", s.lower().replace("đ","d")) if not unicodedata.combining(c))

def slug(s):
    return re.sub(r"[^a-z0-9]+","-", norm(s)).strip("-")[:85].rstrip("-") or "bai-viet"

def plain(s):
    return " ".join(html.fragment_fromstring(s or "",create_parent=True).text_content().split())

def blobsha(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()

def source_path(w):
    p = unquote(urlsplit(w["link"]).path).strip("/")+"/index.html"
    return p if PATH_RE.fullmatch(p) else None

def category(w):
    t = norm(plain(w["title"]["rendered"]))
    if "cham" in t and ("lich" in t or "tien do" in t or "so khao" in t or "cuoi ky" in t): return "Lịch chấm"
    if "ve ghi" in t: return "Vẽ ghi"
    if "tot nghiep" in t or "ttcbkt" in t or "datn" in t: return "Tốt nghiệp"
    if "chuyen de" in t: return "Chuyên đề"
    if "do an" in t or "design studio" in t: return "Đồ án"
    if "nghien cuu" in t or "hoi thao" in t: return "Nghiên cứu"
    if "lich hoc" in t or "dao tao" in t or "giang vien" in t: return "Đào tạo"
    return "Thông báo"

def load_public(cutoff):
    result=[]; page=1
    while True:
        res=SESSION.get(API,params={"per_page":100,"page":page,"after":(dt.date.fromisoformat(cutoff)-dt.timedelta(days=1)).isoformat()+"T23:59:59","status":"publish","orderby":"date","order":"desc","_fields":FIELDS},timeout=45)
        res.raise_for_status()
        batch=res.json()
        if not isinstance(batch,list): raise ValueError("Unexpected WordPress response")
        result.extend(batch)
        if page>=int(res.headers.get("X-WP-TotalPages","1")): break
        page+=1
        if page>20: raise ValueError("Too many pages; review sync scope")
    if len({w["id"] for w in result})!=len(result): raise ValueError("WordPress returned duplicate IDs; retry")
    return result

def url_safe(raw, base):
    if not raw: return None
    u=urljoin(base,raw)
    p=urlsplit(u)
    if p.scheme not in ("https","http","mailto") or p.username or p.password: return None
    return u

def media_url(u):
    p=urlsplit(u); host=p.hostname
    if host in {"i0.wp.com","i1.wp.com","i2.wp.com"}:
        actual=p.path.lstrip("/")
        if actual.startswith(("ltlskt.wordpress.com/","ltlskt.files.wordpress.com/","ltlskt-dhxd.com/")):
            u="https://"+actual
            p=urlsplit(u);host=p.hostname
        else:
            return None  # third-party image proxied by WordPress; preserve external URL
    if host not in MEDIA_HOSTS: return None
    if not ("/wp-content/uploads/" in p.path or host=="ltlskt.files.wordpress.com"): return None
    return "https://"+p.netloc+p.path

def download(u,root,staged):
    p=urlsplit(u)
    if p.hostname not in MEDIA_HOSTS or p.port not in (None,443): raise ValueError("Invalid media host")
    ext=Path(unquote(p.path)).suffix.lower().lstrip(".")
    if ext not in EXTENSIONS: raise ValueError("Unsupported WordPress attachment: "+p.path.rsplit("/",1)[-1])
    for _ in range(5):
        with SESSION.get(u,stream=True,timeout=(15,60),allow_redirects=False) as r:
            if r.is_redirect:
                u=urljoin(u,r.headers["Location"])
                if urlsplit(u).scheme!="https" or urlsplit(u).hostname not in MEDIA_HOSTS or urlsplit(u).port not in (None,443): raise ValueError("Unexpected attachment redirect")
                continue
            r.raise_for_status()
            ct=r.headers.get("Content-Type","").lower()
            if "text/html" in ct or "application/xhtml" in ct: raise ValueError("Attachment returned HTML")
            data=bytearray()
            for chunk in r.iter_content(131072):
                data.extend(chunk)
                if len(data)>MAX_FILE: raise ValueError("Attachment exceeds 90 MB")
            if not data: raise ValueError("Empty attachment")
            if ext=="pdf" and not data.startswith(b"%PDF"): raise ValueError("Invalid PDF")
            if ext in IMAGE_EXT:
                valid=(data.startswith(b"\xff\xd8\xff") or data.startswith(b"\x89PNG\r\n\x1a\n") or data.startswith((b"GIF87a",b"GIF89a")) or (data.startswith(b"RIFF") and data[8:12]==b"WEBP"))
                if not valid: raise ValueError("Invalid image")
            name=slug(Path(unquote(p.path)).stem)[:65]
            target="assets/uploads/wp-"+hashlib.sha256(data).hexdigest()[:20]+"-"+name+"."+ext
            if not (root/target).is_file(): staged[target]=bytes(data)
            return target
    raise ValueError("Too many media redirects")

def sanitize(w, path, root, source_map, staged, fetch=download):
    body=html.fragment_fromstring(w["content"]["rendered"],create_parent="div")
    base=w["link"]; rel="../"*4; cache={}
    def localize(u):
        media=media_url(u)
        if not media: return None
        if media not in cache:
            try:
                cache[media]=fetch(media,root,staged)
            except requests.HTTPError as exc:
                # A verified legacy WordPress image URL returns 404. Try the canonical
                # media hostname, and mark the image unavailable only if it is gone there too.
                legacy_missing=(w.get("id")==1124 and bool(re.fullmatch(r"https://ltlskt\.wordpress\.com/wp-content/uploads/2013/09/[^/]+\.(?:jpe?g|png|gif|webp)",media,re.I)))
                if not legacy_missing or exc.response is None or exc.response.status_code not in (404,410):
                    raise
                try:
                    cache[media]=fetch("https://ltlskt.files.wordpress.com/"+urlsplit(media).path.removeprefix("/wp-content/uploads/"),root,staged)
                except requests.HTTPError as fallback:
                    if fallback.response is None or fallback.response.status_code not in (404,410):
                        raise
                    cache[media]=None
                    print("ID 1124: legacy image unavailable at both WordPress URLs; preserving article.",file=sys.stderr)
        return rel+cache[media] if cache[media] else None
    for e in list(body.iterdescendants()):
        if body not in e.iterancestors(): continue
        if not isinstance(e.tag,str): e.drop_tree(); continue
        tag=e.tag.lower()
        if tag in DROP:
            # Preserve supported external embedded documents as links, not scripts.
            if tag=="iframe":
                u=url_safe(e.get("src"),base)
                if u and urlsplit(u).hostname in {"drive.google.com","docs.google.com","www.dropbox.com","dropbox.com"}:
                    link=html.Element("a",href=u);link.text=e.get("title") or "Mở tài liệu";e.addprevious(link)
            e.drop_tree();continue
        if tag not in ALLOWED: e.drop_tag();continue
        attrs=dict(e.attrib);e.attrib.clear()
        if tag in {"div","figure","p","span","table","ul","ol","li","mark"} and attrs.get("class"):
            cls=" ".join(c for c in attrs["class"].split() if re.fullmatch(r"(wp-block-[a-z0-9_-]+|has-[a-z0-9_-]+|align[a-z]+)",c))
            if cls:e.set("class",cls)
        if tag=="mark" and "has-bright-red-color" in attrs.get("class",""): e.set("style","color:#b52025;background:transparent")
        if tag=="a":
            u=url_safe(attrs.get("href"),base)
            if not u: e.drop_tag();continue
            local=localize(u)
            if local:e.set("href",local)
            elif urlsplit(u).hostname in SOURCE_HOSTS:
                target=unquote(urlsplit(u).path).strip("/")+"/index.html"
                dest=source_map.get(target)
                if not dest:
                    static={"gioithieu/index.html":"gioithieu/index.html","giao-trinh/index.html":"giao-trinh/index.html","đội-ngu-can-bộ/index.html":"doi-ngu/index.html","/index.html":"index.html"}
                    dest=static.get(target)
                if not dest:e.drop_tag();continue
                e.set("href",rel+dest+("#"+urlsplit(u).fragment if urlsplit(u).fragment else ""))
            else:e.set("href",u);e.set("rel","noopener noreferrer");e.set("target","_blank")
            if "download" in attrs and local:e.set("download","")
        elif tag=="img":
            u=url_safe(attrs.get("src"),base)
            if not u:e.drop_tree();continue
            local=localize(u)
            if not local and w.get("id")==1124 and media_url(u) in cache and cache[media_url(u)] is None:
                e.tag="span"
                e.text="[Ảnh gốc không còn truy cập được từ WordPress"+(": "+attrs["alt"] if attrs.get("alt") else "")+"]"
                continue
            if not local and urlsplit(u).hostname in SOURCE_HOSTS: raise ValueError("Unrecognized WordPress image")
            if not local and urlsplit(u).scheme!="https":e.drop_tree();continue
            e.set("src",local or u);e.set("alt",attrs.get("alt",""));e.set("loading","lazy")
            for key in ("width","height"):
                if re.fullmatch(r"\d{1,5}",attrs.get(key,"")):e.set(key,attrs[key])
        elif tag in ("td","th"):
            for key in ("rowspan","colspan"):
                if re.fullmatch(r"[1-9]\d{0,2}",attrs.get(key,"")):e.set(key,attrs[key])
    for b in body.xpath('.//div[contains(concat(" ",normalize-space(@class)," ")," wp-block-file ")]'):
        a=next((a for a in b.xpath("./a[@href]") if a.get("href").startswith(rel+"assets/uploads/") and a.get("href").lower().endswith(".pdf")),None)
        if a is not None:
            f=html.Element("iframe",src=a.get("href")+"#view=FitH",title=a.text_content().strip() or "Tài liệu PDF",loading="lazy",attrib={"class":"pdf-preview"})
            b.insert(0,f)
    return body

def render_article(template, p, body):
    d=html.fromstring(template)
    d.xpath("//title")[0].text=p["title"]+" | Lý thuyết và Lịch sử Kiến trúc – HUCE"
    d.xpath("//h1")[0].text=p["title"]
    d.xpath('//div[@class="type"]')[0].text=p["category"]
    t=d.xpath("//time")[0];t.set("datetime",p["date"]);t.text="/".join(p["date"].split("-")[::-1])
    a=d.xpath('//article[@class="body"]')[0]
    for child in list(a):a.remove(child)
    a.text=body.text
    for child in list(body):a.append(child)
    return ("<!doctype html>\n"+html.tostring(d,encoding="unicode",method="html")).encode()

def sorted_posts(posts):
    return sorted(posts,key=lambda p:(p["date"],p.get("updated",""),p["path"]),reverse=True)

def render_lists(root, posts):
    esc=stdhtml.escape; home=html.fromstring((root/"index.html").read_bytes()); archive=html.fromstring((root/"tin-tuc/index.html").read_bytes())
    notices=home.xpath('//*[@id="notices"]')[0]; listing=archive.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," listing ")]')[0]
    for parent in (notices,listing):
        for c in list(parent):parent.remove(c)
        parent.text=None
    for i,p in enumerate(posts):
        y,m,d=p["date"].split("-"); date=d+"/"+m+"/"+y; href=esc(p["path"].removesuffix("index.html"),quote=True);cat=esc(p["category"]);title=esc(p["title"])
        if i<4:
            notices.append(html.fragment_fromstring(f'<article class="notice"><time datetime="{p["date"]}">{d}<small>TH{m} · {y}</small></time><div><small>{esc(p["category"].upper())}</small><h3><a href="{href}">{esc(p.get("shortTitle") or p["title"])}</a></h3><p>{esc(p.get("summary") or "Xem bài viết")}</p></div></article>'))
        listing.append(html.fragment_fromstring(f'<article class="item" data-category="{cat}"><time datetime="{p["date"]}">{date}</time><div><span class="type">{cat}</span><a href="../{href}">{title}</a></div></article>'))
    home.xpath('//*[@id="thong-bao"]//*[contains(concat(" ",normalize-space(@class)," ")," section-head ")]//a')[0].text=f"Tất cả {len(posts)} bài ↗"
    archive.xpath('//*[@id="count"]')[0].text=f"{len(posts)} thông báo"
    ranges=archive.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," heading ")]//*[contains(concat(" ",normalize-space(@class)," ")," muted ")]')
    if ranges and not posts:ranges[0].text="0 bài viết"
    if ranges and posts:
        ranges[0].text="/".join(posts[-1]["date"].split("-")[::-1])+" – "+"/".join(posts[0]["date"].split("-")[::-1])+f" · {len(posts)} bài viết"
    opts=archive.xpath('//*[@id="category"]')[0]
    for c in list(opts):opts.remove(c)
    o=html.Element("option",value="");o.text="Tất cả chủ đề";opts.append(o)
    for c in sorted({p["category"] for p in posts}):
        o=html.Element("option");o.text=c;opts.append(o)
    return {k:("<!doctype html>\n"+html.tostring(doc,encoding="unicode",method="html")).encode() for k,doc in [("index.html",home),("tin-tuc/index.html",archive)]}

def sync(root, wp, now, fetch=download):
    settings=read_json(root/"data/wp-sync-config.json");state=read_json(root/"data/wp-sync-state.json")
    posts=read_json(root/"data/posts.json"); by_id={p["wpId"]:p for p in posts if isinstance(p.get("wpId"),int)}
    if len({p["path"] for p in posts})!=len(posts) or any(not PATH_RE.fullmatch(p["path"]) for p in posts): raise ValueError("Invalid posts manifest")
    if len(by_id)!=sum(isinstance(p.get("wpId"),int) for p in posts):raise ValueError("Duplicate WordPress ID")
    staged={};counts={"new":0,"updated":0,"locked":0,"missing":0,"errors":0,"remaining":0}; warnings=[]
    max_new=int(settings.get("batchSize",25)); byte_budget=100*1024*1024; used=0
    repo_size=sum(p.stat().st_size for p in (root/"assets").rglob("*") if p.is_file())
    public={w["id"]:w for w in wp if w.get("status")=="publish" and not w.get("content",{}).get("protected")}
    known_paths={p["path"]:p["path"] for p in posts}; reserved=set(known_paths)
    trash_path=root/"data/trash.json"
    trash=read_json(trash_path) if trash_path.exists() else {"items":[],"purged":[]}
    removed=[x["post"] for x in trash["items"]]+trash["purged"]
    removed_ids={x["wpId"] for x in removed if isinstance(x.get("wpId"),int)}
    reserved.update(x["path"] for x in removed)
    targets={}
    for id,w in public.items():
        if id in removed_ids:continue
        p=by_id.get(id); key=str(id); original=source_path(w)
        if p: target=p["path"]
        elif key in state["posts"]: continue # manually removed local entry: never resurrect
        elif w["date"][:10]<settings["cutoff"]:continue
        elif original in known_paths:
            warnings.append(f"ID {id}: existing path without matching ID; not overwritten");counts["errors"]+=1;continue
        else:
            target=original or w["date"][:10].replace("-","/")+"/"+slug(w["slug"])+"/index.html"
            if target in reserved or (root/target).exists():target=target.removesuffix("/index.html")+f"-wp-{id}/index.html"
            if target in reserved or (root/target).exists():warnings.append(f"ID {id}: conflicting path");counts["errors"]+=1;continue
            reserved.add(target)
        targets[id]=target
        if original and p:known_paths[original]=target
    template=(root/"scripts/article-template.html").read_bytes()
    for id,w in public.items():
        if id not in targets:continue
        key=str(id); prev=state["posts"].get(key);p=by_id.get(id);path=targets[id]
        if p and (p.get("syncLocked") or not prev or not (root/path).is_file() or blobsha((root/path).read_bytes())!=prev.get("localBlob")):
            counts["locked"]+=1;continue
        if prev and w["modified_gmt"]==prev["modified"]:continue
        if not p and (counts["new"]>=max_new or used>=byte_budget):continue
        # Only commit a new or changed post once every WordPress-owned attachment was downloaded.
        files={}
        try:
            body=sanitize(w,path,root,{**known_paths,source_path(w):path},files,fetch)
            date=w["date"][:10];dt.date.fromisoformat(date)
            updated={**(p or {}),"path":path,"wpId":id,"source":"wordpress","syncLocked":False,"title":plain(w["title"]["rendered"]),"date":date,"category":(p or {}).get("category") or category(w),"shortTitle":(p or {}).get("shortTitle",""),"summary":(p or {}).get("summary",""),"updated":w["modified_gmt"]+"Z"}
            if not updated["title"]:raise ValueError("Empty title")
            page=render_article(template,updated,body)
            files[path]=page
            size=sum(len(v) for k,v in files.items() if k.startswith("assets/") and k not in staged)
            if repo_size+used+size>800*1024*1024:raise ValueError("Repository media storage safety limit (800 MB); review before continuing")
            if used+size>byte_budget and used:continue
            used+=size
            staged.update(files)
            if source_path(w):known_paths[source_path(w)]=path
            state["posts"][key]={"modified":w["modified_gmt"],"localBlob":blobsha(page)}
            if p:posts[posts.index(p)]=updated;counts["updated"]+=1
            else:posts.append(updated);counts["new"]+=1
        except Exception as exc:
            counts["errors"]+=1;warnings.append(f"ID {id}: {str(exc)[:250]}")
    counts["remaining"]=sum(1 for id,w in public.items() if w["date"][:10]>=settings["cutoff"] and str(id) not in state["posts"] and id not in removed_ids)
    absent=[id for id in by_id if id not in public]
    counts["missing"]=len(absent)
    if absent:warnings.append("No longer visible in public listing (local copies retained): "+", ".join(map(str,absent)))
    if counts["new"] or counts["updated"]:
        posts=sorted_posts(posts);staged.update(render_lists(root,posts))
        staged["data/posts.json"]=(json.dumps(posts,ensure_ascii=False,indent=2)+"\n").encode()
    month=now.strftime("%Y-%m")
    previous_status=state.get("lastResult",{})
    changed=bool(counts["new"] or counts["updated"])
    # Persist only content changes, changed error/lock status, or first check of the month.
    report={"at":now.isoformat(timespec="seconds"),**counts,"warnings":warnings}
    print(json.dumps(report,ensure_ascii=False))
    if changed or state.get("heartbeatMonth")!=month or any(previous_status.get(k,0)!=counts[k] for k in ("locked","missing","errors","remaining")) or previous_status.get("warnings",[])!=warnings:
        state["heartbeatMonth"]=month;state["lastResult"]=report
        staged["data/wp-sync-state.json"]=(json.dumps(state,ensure_ascii=False,indent=2)+"\n").encode()
    return staged,report

def main():
    parser=argparse.ArgumentParser();parser.add_argument("--root",type=Path,default=Path("."));parser.add_argument("--fixture",type=Path);parser.add_argument("--dry-run",action="store_true");args=parser.parse_args()
    root=args.root.resolve();settings=read_json(root/"data/wp-sync-config.json")
    if not settings["enabled"]:print("WordPress sync disabled");return
    wp=read_json(args.fixture) if args.fixture else load_public(settings["cutoff"])
    staged,report=sync(root,wp,dt.datetime.now(TZ))
    if not args.dry_run:
        for path,data in staged.items():
            out=root/path;out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(data)
    print("Files prepared:",len(staged))
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"],"a",encoding="utf-8") as f:
            f.write("## WordPress sync\n\n"+f'New: {report["new"]} · Updated: {report["updated"]} · Locked: {report["locked"]} · Missing/private: {report["missing"]} · Errors: {report["errors"]} · Remaining: {report["remaining"]}\n')
            for warning in report["warnings"]: f.write("- "+warning.replace("<","&lt;").replace(">","&gt;")+"\n")
    if report["errors"] and not (report["new"] or report["updated"]):
        print("One or more posts could not be synchronized; will retry on the next run.",file=sys.stderr)

if __name__=="__main__":main()

