"""Apply the public site theme to legacy articles at build time; preserve their content and paths."""
from pathlib import Path
import re, sys, json, hashlib
root=Path(sys.argv[1])
taxonomy_version=hashlib.sha256((root/"assets/taxonomy.js").read_bytes()).hexdigest()[:12]
headers=json.loads("{\"home\":\"<div class=\\\"utility\\\"><div class=\\\"wrap\\\"><span>Trường Đại học Xây dựng Hà Nội · Khoa Kiến trúc và Quy hoạch đô thị</span><span>HUCE</span></div></div><header class=\\\"brand\\\"><div class=\\\"wrap\\\"><a class=\\\"wordmark\\\" href=\\\"__ROOT__index.html\\\" aria-label=\\\"Trang chủ\\\"><img src=\\\"__ROOT__assets/department-logo.jpg\\\" width=\\\"60\\\" height=\\\"60\\\" alt=\\\"Logo bộ môn\\\"></a><div class=\\\"brandname\\\">NHÓM CHUYÊN MÔN<br>LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>Department of Theory and History of Architecture</small></div></div></header><nav class=\\\"nav\\\" aria-label=\\\"Điều hướng chính\\\"><div class=\\\"wrap\\\"><a href=\\\"__ROOT__index.html\\\" aria-current=\\\"page\\\">Trang chủ</a><a href=\\\"__ROOT__thong-tin-chung/\\\">Thông tin chung</a><a href=\\\"__ROOT__dao-tao/\\\">Đào tạo</a><a href=\\\"__ROOT__nghien-cuu/\\\">Nghiên cứu khoa học</a><a href=\\\"__ROOT__kien-truc-muon-noi/\\\">Kiến trúc muôn nơi</a><a class=\\\"searchbtn\\\" href=\\\"__ROOT__tim-kiem/\\\"><span class=\\\"search-icon\\\" aria-hidden=\\\"true\\\"></span>Tìm kiếm</a></div></nav>\",\"general\":\"<div class=\\\"utility\\\"><div class=\\\"wrap\\\"><span>Trường Đại học Xây dựng Hà Nội · Khoa Kiến trúc và Quy hoạch đô thị</span><span>HUCE</span></div></div><header class=\\\"brand\\\"><div class=\\\"wrap\\\"><a class=\\\"wordmark\\\" href=\\\"__ROOT__index.html\\\" aria-label=\\\"Trang chủ\\\"><img src=\\\"__ROOT__assets/department-logo.jpg\\\" width=\\\"60\\\" height=\\\"60\\\" alt=\\\"Logo bộ môn\\\"></a><div class=\\\"brandname\\\">NHÓM CHUYÊN MÔN<br>LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>Department of Theory and History of Architecture</small></div></div></header><nav class=\\\"nav\\\" aria-label=\\\"Điều hướng chính\\\"><div class=\\\"wrap\\\"><a href=\\\"__ROOT__index.html\\\">Trang chủ</a><a href=\\\"__ROOT__thong-tin-chung/\\\" aria-current=\\\"page\\\">Thông tin chung</a><a href=\\\"__ROOT__dao-tao/\\\">Đào tạo</a><a href=\\\"__ROOT__nghien-cuu/\\\">Nghiên cứu khoa học</a><a href=\\\"__ROOT__kien-truc-muon-noi/\\\">Kiến trúc muôn nơi</a><a class=\\\"searchbtn\\\" href=\\\"__ROOT__tim-kiem/\\\"><span class=\\\"search-icon\\\" aria-hidden=\\\"true\\\"></span>Tìm kiếm</a></div></nav>\",\"training\":\"<div class=\\\"utility\\\"><div class=\\\"wrap\\\"><span>Trường Đại học Xây dựng Hà Nội · Khoa Kiến trúc và Quy hoạch đô thị</span><span>HUCE</span></div></div><header class=\\\"brand\\\"><div class=\\\"wrap\\\"><a class=\\\"wordmark\\\" href=\\\"__ROOT__index.html\\\" aria-label=\\\"Trang chủ\\\"><img src=\\\"__ROOT__assets/department-logo.jpg\\\" width=\\\"60\\\" height=\\\"60\\\" alt=\\\"Logo bộ môn\\\"></a><div class=\\\"brandname\\\">NHÓM CHUYÊN MÔN<br>LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>Department of Theory and History of Architecture</small></div></div></header><nav class=\\\"nav\\\" aria-label=\\\"Điều hướng chính\\\"><div class=\\\"wrap\\\"><a href=\\\"__ROOT__index.html\\\">Trang chủ</a><a href=\\\"__ROOT__thong-tin-chung/\\\">Thông tin chung</a><a href=\\\"__ROOT__dao-tao/\\\" aria-current=\\\"page\\\">Đào tạo</a><a href=\\\"__ROOT__nghien-cuu/\\\">Nghiên cứu khoa học</a><a href=\\\"__ROOT__kien-truc-muon-noi/\\\">Kiến trúc muôn nơi</a><a class=\\\"searchbtn\\\" href=\\\"__ROOT__tim-kiem/\\\"><span class=\\\"search-icon\\\" aria-hidden=\\\"true\\\"></span>Tìm kiếm</a></div></nav>\",\"research\":\"<div class=\\\"utility\\\"><div class=\\\"wrap\\\"><span>Trường Đại học Xây dựng Hà Nội · Khoa Kiến trúc và Quy hoạch đô thị</span><span>HUCE</span></div></div><header class=\\\"brand\\\"><div class=\\\"wrap\\\"><a class=\\\"wordmark\\\" href=\\\"__ROOT__index.html\\\" aria-label=\\\"Trang chủ\\\"><img src=\\\"__ROOT__assets/department-logo.jpg\\\" width=\\\"60\\\" height=\\\"60\\\" alt=\\\"Logo bộ môn\\\"></a><div class=\\\"brandname\\\">NHÓM CHUYÊN MÔN<br>LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>Department of Theory and History of Architecture</small></div></div></header><nav class=\\\"nav\\\" aria-label=\\\"Điều hướng chính\\\"><div class=\\\"wrap\\\"><a href=\\\"__ROOT__index.html\\\">Trang chủ</a><a href=\\\"__ROOT__thong-tin-chung/\\\">Thông tin chung</a><a href=\\\"__ROOT__dao-tao/\\\">Đào tạo</a><a href=\\\"__ROOT__nghien-cuu/\\\" aria-current=\\\"page\\\">Nghiên cứu khoa học</a><a href=\\\"__ROOT__kien-truc-muon-noi/\\\">Kiến trúc muôn nơi</a><a class=\\\"searchbtn\\\" href=\\\"__ROOT__tim-kiem/\\\"><span class=\\\"search-icon\\\" aria-hidden=\\\"true\\\"></span>Tìm kiếm</a></div></nav>\",\"search\":\"<div class=\\\"utility\\\"><div class=\\\"wrap\\\"><span>Trường Đại học Xây dựng Hà Nội · Khoa Kiến trúc và Quy hoạch đô thị</span><span>HUCE</span></div></div><header class=\\\"brand\\\"><div class=\\\"wrap\\\"><a class=\\\"wordmark\\\" href=\\\"__ROOT__index.html\\\" aria-label=\\\"Trang chủ\\\"><img src=\\\"__ROOT__assets/department-logo.jpg\\\" width=\\\"60\\\" height=\\\"60\\\" alt=\\\"Logo bộ môn\\\"></a><div class=\\\"brandname\\\">NHÓM CHUYÊN MÔN<br>LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>Department of Theory and History of Architecture</small></div></div></header><nav class=\\\"nav\\\" aria-label=\\\"Điều hướng chính\\\"><div class=\\\"wrap\\\"><a href=\\\"__ROOT__index.html\\\">Trang chủ</a><a href=\\\"__ROOT__thong-tin-chung/\\\">Thông tin chung</a><a href=\\\"__ROOT__dao-tao/\\\">Đào tạo</a><a href=\\\"__ROOT__nghien-cuu/\\\">Nghiên cứu khoa học</a><a href=\\\"__ROOT__kien-truc-muon-noi/\\\">Kiến trúc muôn nơi</a><a class=\\\"searchbtn\\\" href=\\\"__ROOT__tim-kiem/\\\" aria-current=\\\"page\\\"><span class=\\\"search-icon\\\" aria-hidden=\\\"true\\\"></span>Tìm kiếm</a></div></nav>\",\"archive\":\"<div class=\\\"utility\\\"><div class=\\\"wrap\\\"><span>Trường Đại học Xây dựng Hà Nội · Khoa Kiến trúc và Quy hoạch đô thị</span><span>HUCE</span></div></div><header class=\\\"brand\\\"><div class=\\\"wrap\\\"><a class=\\\"wordmark\\\" href=\\\"__ROOT__index.html\\\" aria-label=\\\"Trang chủ\\\"><img src=\\\"__ROOT__assets/department-logo.jpg\\\" width=\\\"60\\\" height=\\\"60\\\" alt=\\\"Logo bộ môn\\\"></a><div class=\\\"brandname\\\">NHÓM CHUYÊN MÔN<br>LÝ THUYẾT VÀ LỊCH SỬ KIẾN TRÚC<small>Department of Theory and History of Architecture</small></div></div></header><nav class=\\\"nav\\\" aria-label=\\\"Điều hướng chính\\\"><div class=\\\"wrap\\\"><a href=\\\"__ROOT__index.html\\\">Trang chủ</a><a href=\\\"__ROOT__thong-tin-chung/\\\">Thông tin chung</a><a href=\\\"__ROOT__dao-tao/\\\">Đào tạo</a><a href=\\\"__ROOT__nghien-cuu/\\\">Nghiên cứu khoa học</a><a href=\\\"__ROOT__kien-truc-muon-noi/\\\">Kiến trúc muôn nơi</a><a class=\\\"searchbtn\\\" href=\\\"__ROOT__tim-kiem/\\\"><span class=\\\"search-icon\\\" aria-hidden=\\\"true\\\"></span>Tìm kiếm</a></div></nav>\"}")
footer="<footer class=\"footer\"><div class=\"wrap\"><div><strong>Nhóm chuyên môn Lý thuyết và Lịch sử Kiến trúc</strong><p>Khoa Kiến trúc và Quy hoạch đô thị · Trường Đại học Xây dựng Hà Nội</p><p>Liên hệ: <a href=\"mailto:bm.ltlskt@huce.edu.vn\">bm.ltlskt@huce.edu.vn</a></p></div><nav aria-label=\"Liên kết cuối trang\"><a href=\"__ROOT__thong-tin-chung/\">Thông tin chung</a><a href=\"__ROOT__dao-tao/\">Đào tạo</a><a href=\"__ROOT__nghien-cuu/\">Nghiên cứu khoa học</a><a href=\"__ROOT__kien-truc-muon-noi/\">Kiến trúc muôn nơi</a><a id=\"noi-bo\" href=\"https://drive.google.com/\">Tài nguyên nội bộ (Google Drive)</a><a href=\"__ROOT__admin/\">Quản lý website</a></nav></div></footer>"
files=[p for p in root.glob('20[0-9][0-9]/**/index.html')]
count=0
for p in files:
    html=p.read_text(encoding='utf-8')
    prefix='../' * (len(p.relative_to(root).parts)-1)
    if '#ltlskt-video' in html and 'assets/youtube.js' not in html:
        html=html.replace('</head>',f'<script defer src="{prefix}assets/youtube.js?v=1"></script></head>',1)
        p.write_text(html,encoding='utf-8')
    if 'assets/site-theme.css?v=structure-20270101' in html and 'kien-truc-muon-noi/' in html:
        continue
    html,n=re.subn(r'<div class="utility">[\s\S]*?</nav>',lambda m:headers['archive'].replace('__ROOT__',prefix),html,count=1)
    if n!=1:
        print('Unchanged nonstandard header:', p.relative_to(root))
        continue
    html=re.sub(r'<footer(?:\s[^>]*)?>[\s\S]*?</footer>',lambda m:footer.replace('__ROOT__',prefix),html,count=1)
    html=re.sub(r'<link rel="stylesheet" href="[^"]*assets/site-theme\.css[^\"]*">','',html)
    html=html.replace('</head>',f'<link rel="stylesheet" href="{prefix}assets/site-theme.css?v=structure-20270101"></head>',1)
    p.write_text(html,encoding='utf-8')
    count+=1
print(f'Themed {count} legacy articles; {len(files)} total archive pages.')

# Build the public index from explicit article classification links.
import runpy
runpy.run_path(str(Path(__file__).with_name('apply_route_index.py')),run_name='__main__')

# All archive URLs retain their original content, with current section navigation.
for p in files:
    html=p.read_text(encoding='utf-8')
    if 'class="layout"' not in html or 'article class="body"' not in html:
        continue
    prefix='../' * (len(p.relative_to(root).parts)-1)
    html=re.sub(r'(assets/site-theme\.css)\?v=[\w.-]+',r'\g<1>?v=structure-20270101',html)
    html=re.sub(r'<a class="admin-login"[^>]*>[^<]*</a>','',html,count=1)
    if 'assets/article-context.js?v=structure-20270102' not in html:
        html=html.replace('</head>',f'<script defer src="{prefix}assets/taxonomy.js?v=pin-highlight-2"></script><script defer src="{prefix}assets/student-info.js?v=structure-20270101"></script><script defer src="{prefix}assets/article-context.js?v=structure-20270102"></script></head>',1)
    for asset in ('taxonomy.js','student-info.js','article-context.js'):
        html=re.sub(r'(assets/'+re.escape(asset)+r')\?v=[\w.-]+',lambda m: m.group(1)+'?v='+('structure-20270102' if asset=='article-context.js' else 'structure-20270101'),html)
    if 'assets/student-info.js' not in html:
        html=html.replace('</head>',f'<script defer src="{prefix}assets/student-info.js?v=structure-20270101"></script></head>',1)
    p.write_text(html,encoding='utf-8')


# Refresh public metadata/navigation assets without rewriting the source archive index.
for rel in ('tin-tuc/index.html','gioithieu/index.html','doi-ngu/index.html','giao-trinh/index.html'):
    file=root/rel
    if not file.is_file(): continue
    html=file.read_text(encoding='utf-8')
    for asset in ('site-theme.css','taxonomy.js','student-info.js'):
        html=re.sub(r'(assets/'+re.escape(asset)+r')\?v=[\w.-]+',r'\g<1>?v=structure-20270101',html)
    file.write_text(html,encoding='utf-8')


for rel in ('index.html','thong-tin-chung/index.html','dao-tao/index.html','nghien-cuu/index.html','kien-truc-muon-noi/index.html','tim-kiem/index.html','admin/index.html'):
    file=root/rel
    if not file.is_file(): continue
    html=file.read_text(encoding='utf-8')
    for asset in ('site-theme.css','taxonomy.js','student-info.js','portal.js'):
        version='structure-20270102' if asset in ('admin.js','admin.css','portal.js') else 'structure-20270101'
        html=re.sub(r'('+re.escape(asset)+r')\?v=[\w.-]+',lambda m: m.group(1)+'?v='+version,html)
    file.write_text(html,encoding='utf-8')

# Module order is data-driven: menus, footers and home tabs follow data/taxonomy.json.
module_order=[(g['key'],g['slug']) for g in json.loads((root/'data/taxonomy.json').read_text(encoding='utf-8'))]
slugs='|'.join(re.escape(s) for _,s in module_order)
keys='|'.join(re.escape(k) for k,_ in module_order)
menu_link=rf'<a\b[^>]*\bhref="(?:\.\./)*({slugs})/"[^>]*>[^<]*</a>'
home_tab=rf'<button\b[^>]*\bdata-filter="({keys})"[^>]*>[^<]*</button>'
def order_modules(html):
    for pattern,rank in ((menu_link,[s for _,s in module_order]),(home_tab,[k for k,_ in module_order])):
        run='(?:'+re.sub(r'\((?!\?)','(?:',pattern)+')'
        def arrange(m):
            parts=sorted(re.finditer(pattern,m.group(0)),key=lambda x:rank.index(x.group(1)))
            return ''.join(x.group(0) for x in parts)
        html=re.sub(run+'{2,}',arrange,html)
    return html

# Keep the shared footer styles fresh for every published HTML template.
# Preserve all article content and only update linked stylesheet versions.
for file in root.rglob('index.html'):
    html=file.read_text(encoding='utf-8')
    updated=re.sub(r'(assets/(?:site-theme|articles)\.css)(?:\?v=[\w.-]+)?(?=")',lambda m: m.group(1)+'?v='+('mobile-list-20270102' if m.group(1).endswith('site-theme.css') else 'footer-20270101'),html)
    updated=re.sub(r'(assets/taxonomy\.js)(?:\?v=[\w.-]+)?(?=")',lambda m:m.group(1)+'?v='+taxonomy_version,updated)
    updated=order_modules(updated)
    if updated!=html:
        file.write_text(updated,encoding='utf-8')



# Keep old content recoverable without restoring duplicate uploads into the main repository.
from legacy_uploads import apply as normalize_legacy_uploads
normalize_legacy_uploads(root)
