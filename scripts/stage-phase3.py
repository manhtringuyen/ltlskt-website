"""Stage only concrete existing upload references; never delete source assets."""
import json, pathlib, re, sys
root=pathlib.Path(sys.argv[1])
upload=root/'assets/uploads'
media={'.jpg','.jpeg','.png','.gif','.webp'}
docs={'.pdf','.doc','.ppt'}
mapping={p.relative_to(root).as_posix(): 'https://manhtringuyen.github.io/'+('ltlskt-media-01' if p.suffix.lower() in media else 'ltlskt-documents')+'/'+p.relative_to(root).as_posix() for p in upload.rglob('*') if p.is_file() and p.suffix.lower() in media|docs}
assert len(mapping)==2410
# All existing upload paths are ASCII and contain no spaces; preserve query and fragment.
pattern=re.compile(r'(?<![\w/.-])(?:(?:https?://manhtringuyen\.github\.io/ltlskt-website/)|(?:/ltlskt-website/)|(?:\.{1,2}/)*)(assets/uploads/[A-Za-z0-9_./%+~-]+)')
candidates=[p for p in root.rglob('*.html') if '.git' not in p.parts and p.relative_to(root).parts[0] != 'admin']
candidates += [root/'data'/n for n in ['courses.json','faculty.json','section-content.json']]+[root/'assets/taxonomy.js']
report={'changed_files':0,'references':0,'unmatched':[],'files':[]}
for f in sorted(candidates):
    s=f.read_text(); n=0
    def change(m):
        global n
        if m[1] not in mapping:
            report['unmatched'].append({'file':str(f.relative_to(root)),'path':m[1]})
            return m[0]
        n+=1
        return mapping[m[1]]
    new=pattern.sub(change,s)
    if n:
        if f.suffix=='.json': json.loads(new)
        f.write_text(new)
        report['changed_files']+=1;report['references']+=n;report['files'].append({'path':f.relative_to(root).as_posix(),'references':n})
(root/'phase3-url-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k!='files'},ensure_ascii=False))
