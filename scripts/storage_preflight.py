"""Verify trusted Actions workflow can access each required storage repository.
No branch changes or public test files: create a Git blob and verify its SHA.
"""
import base64
from storage_router import Repository,token_for,sha
for name in ('ltlskt-media-01','ltlskt-media-02','ltlskt-documents'):
    token=token_for(name)
    if not token:raise SystemExit('Missing storage authorization: '+name)
    r=Repository(name,token)
    data=('LTLSKT storage permission preflight: '+name).encode()
    got=r.api('git/blobs','POST',{'content':base64.b64encode(data).decode(),'encoding':'base64'})
    if got['sha']!=sha(data):raise SystemExit('Unexpected blob SHA at '+name)
    print(name, 'READ/WRITE OK', r.size, 'bytes', len(r.files), 'files')
