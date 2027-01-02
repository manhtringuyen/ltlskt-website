"""Resolve known migrated file paths when generating public pages (including restored old articles)."""
import json,re
from pathlib import Path

def rewrite(text, mapping):
    pattern=re.compile(r'(?<![\w/.-])(?:(?:https://manhtringuyen\.github\.io/ltlskt-website/)|(?:/ltlskt-website/)|(?:\.{1,2}/)*)(assets/uploads/([A-Za-z0-9._+~-]+))')
    return pattern.sub(lambda m:'https://manhtringuyen.github.io/'+mapping[m[2]]+'/'+m[1] if m[2] in mapping else m[0],text)

def apply(root):
    root=Path(root)
    mapping=json.loads((root/'data/legacy-upload-map.json').read_text())
    assert set(mapping.values())<={'ltlskt-media-01','ltlskt-documents'}
    count=0
    paths=list(root.rglob('*.html'))+list((root/'data').glob('*.json'))
    for p in paths:
        if p.name=='legacy-upload-map.json':continue
        old=p.read_text(encoding='utf-8');new=rewrite(old,mapping)
        if new==old:continue
        if p.suffix=='.json':json.loads(new)
        p.write_text(new,encoding='utf-8');count+=1
    print(f'Legacy migrated asset links normalized in {count} published files.')
