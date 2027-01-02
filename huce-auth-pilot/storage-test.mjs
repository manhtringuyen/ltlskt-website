import test from 'node:test';import assert from 'node:assert/strict';
import {storeAttachments,storageURL,rewriteAttachmentURLs,LIMIT} from './storage.mjs';
import {renderBody} from './cms.mjs';
import {verifyActions} from './actions-auth.mjs';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
const sha=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const image={path:'assets/uploads/abcdef0123456789-test.jpg',content:'YWJj'};
const pdf={path:'assets/uploads/abcdef0123456789-test.pdf',content:'ZGVm'};
const sh='1'.repeat(40), commits=[];
function snap(env,name){return {head:sh,base:sh,bytes:name==='ltlskt-media-01'?LIMIT:0,paths:new Map(),api:async(p,m,b)=>{if(p==='git/blobs')return {sha:sha(Buffer.from(b.content,'base64'))};if(p==='git/ref/heads/main')return {object:{sha:sh}};if(p==='git/refs/heads/main')commits.push(name);return {sha:sh}}}}
test('routes images to next media repository and PDF to documents',async()=>{const u=await storeAttachments({},[image,pdf],snap);assert.match(u[image.path],/ltlskt-media-02/);assert.match(u[pdf.path],/ltlskt-documents/);assert.deepEqual(commits,['ltlskt-media-02','ltlskt-documents']);const out=rewriteAttachmentURLs('<img src="../../../../'+image.path+'"><iframe src="../../../../'+pdf.path+'#view=FitH">',u);assert.match(out,/ltlskt-media-02/);assert.match(out,/ltlskt-documents.*#view=FitH/);});
test('rejects unavailable storage without site publication',async()=>{await assert.rejects(storeAttachments({},[image],async()=>({bytes:LIMIT,paths:new Map()})),/không đủ dung lượng/);});
test('PDF allowlist distinguishes legitimate storage and unrelated repos',()=>{const u='https://manhtringuyen.github.io/ltlskt-documents/'+pdf.path;assert.equal(storageURL(u,'pdf'),true);assert.equal(storageURL(u.replace('ltlskt-documents','other-repo'),'pdf'),false);assert.match(renderBody([{tag:'iframe',attrs:{src:u},children:[]}],'2027/01/01/x/index.html'),/ltlskt-documents/);assert.throws(()=>renderBody([{tag:'iframe',attrs:{src:u.replace('ltlskt-documents','other-repo')},children:[]}],'2027/01/01/x/index.html'));});
const now=1800000000, {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}), jwk={...publicKey.export({format:'jwk'}),kid:'test'};
const claims={iss:'https://token.actions.githubusercontent.com',aud:'ltlskt-wordpress-storage',repository:'manhtringuyen/ltlskt-website',repository_id:'1516946737',ref:'refs/heads/main',workflow_ref:'manhtringuyen/ltlskt-website/.github/workflows/wordpress-sync.yml@refs/heads/main',event_name:'schedule',iat:now-10,exp:now+290};
function jwt(p){const a=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url'),b=Buffer.from(JSON.stringify(p)).toString('base64url');return a+'.'+b+'.'+sign('RSA-SHA256',Buffer.from(a+'.'+b),privateKey).toString('base64url')}
const jwks=async()=>new Response(JSON.stringify({keys:[jwk]}));
test('authenticates only signed main WordPress OIDC token',async()=>{assert.equal((await verifyActions(jwt(claims),jwks,now)).repository_id,claims.repository_id);for(const change of [{ref:'refs/heads/evil'},{repository_id:'0'},{aud:'other'},{workflow_ref:'other'},{exp:now-1},{event_name:'pull_request'}])await assert.rejects(verifyActions(jwt({...claims,...change}),jwks,now));});
