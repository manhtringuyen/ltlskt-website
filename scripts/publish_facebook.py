"""Publish explicitly queued website articles as Facebook link posts.
A durable claim is pushed before POST. Ambiguous outcomes are never retried automatically.
"""
import datetime as dt
import json
import os
import re
import subprocess
from pathlib import Path

import requests

from sync_facebook import PAGE, VERSION, graph, clean_token

STATE = Path("data/fb-publish-state.json")
POSTS = Path("data/posts.json")
ROOT = "https://manhtringuyen.github.io/ltlskt-website/"
PATH = re.compile(r"\d{4}/\d{2}/\d{2}/[a-z0-9][a-z0-9-]*/index\.html")

def queued(posts, ledger):
    return [p for p in posts if p.get("facebookPublishRequested") is True
            and p.get("source") == "github" and not p.get("wpId")
            and not p.get("facebookId") and PATH.fullmatch(str(p.get("path", "")))
            and p["path"] not in ledger]

def payload(p):
    return {"message": "\n\n".join(filter(None, [p["title"], p.get("summary", "")])), "link": ROOT+p["path"]}

def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

def persist(state):
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2)+"\n")
    subprocess.run(["git", "add", str(STATE)], check=True)
    subprocess.run(["git", "-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com", "commit", "-m", "Nhật ký xuất bản Facebook"], check=True)
    subprocess.run(["git", "push", "origin", "HEAD:main"], check=True)

def send(token, p):
    try:
        response = requests.post("https://graph.facebook.com/"+VERSION+"/"+PAGE+"/feed",
            data=payload(p), headers={"Authorization":"Bearer "+token}, timeout=45, allow_redirects=False)
        if response.status_code != 200:
            return {"status":"rejected" if 400 <= response.status_code < 500 else "uncertain", "http":response.status_code}
        obj=response.json()
        if not re.fullmatch(PAGE+r"_\d+", str(obj.get("id",""))):
            return {"status":"uncertain"}
        return {"status":"published", "facebookId":obj["id"]}
    except (requests.RequestException,ValueError,AttributeError):
        return {"status":"uncertain"}

def process(state, posts, token, save, ready, publish, max_items=10):
    ledger = state["posts"]
    for p in queued(posts, ledger)[:max_items]:
        if not ready(p):
            continue
        path=p["path"]
        ledger[path]={"status":"claimed","at":now()}
        save(state) # Persist before external write; stop if branch moved.
        ledger[path].update(publish(token,p),finishedAt=now())
        save(state)

def is_live(p):
    try:
        r=requests.get(ROOT+p["path"],timeout=25,allow_redirects=False)
        return r.status_code==200
    except requests.RequestException:
        return False

def main():
    token=clean_token(os.environ.get("FACEBOOK_PAGE_ACCESS_TOKEN",""))
    state=json.loads(STATE.read_text())
    posts=json.loads(POSTS.read_text())
    if not queued(posts,state["posts"]):
        print("Facebook publish: no queued articles");return
    if not token:
        print("Facebook publish: not connected");return
    try:
        if str(graph(token,"me",{"fields":"id"}).get("id"))!=PAGE:
            print("Facebook publish: incorrect Page");return
    except Exception:
        print("Facebook publish: connection unavailable");return
    process(state,posts,token,persist,is_live,send)

if __name__=="__main__":
    main()
