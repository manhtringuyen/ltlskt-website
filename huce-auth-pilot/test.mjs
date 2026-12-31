import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
globalThis.crypto ??= webcrypto;
import worker,{verifyIdentity,checkSession} from './worker.mjs';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey), now=Math.floor(Date.now()/1000);
const base={iss:'https://accounts.google.com',aud:'test-client',sub:'123',hd:'huce.edu.vn',email:'test@huce.edu.vn',email_verified:true,iat:now-10,exp:now+3500};
const env={GOOGLE_CLIENT_ID:'test-client',AUTHORIZED_USERS_JSON:JSON.stringify({'test@huce.edu.vn':{role:'admin',sub:'123'}}),SITE_ORIGIN:'https://example.github.io'};
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function token(claims={},header={}){const data=b64({alg:'RS256',kid:'test-key',...header})+'.'+b64({...base,...claims});return data+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(data))).toString('base64url');}
const check=async (claims={},e=env,header={})=>verifyIdentity(await token(claims,header),e,async kid=>kid==='test-key'?jwk:undefined,now);
test('verified authorized admin',async()=>assert.equal((await check()).role,'admin'));
test('verified authorized editor',async()=>assert.equal((await check({}, {...env,AUTHORIZED_USERS_JSON:JSON.stringify({'test@huce.edu.vn':{role:'editor',sub:'123'}})})).role,'editor'));
for(const [name,claims,status] of [['external domain',{hd:'gmail.com'},403],['unverified email',{email_verified:false},403],['wrong email suffix',{email:'test@gmail.com'},403],['unlisted user',{email:'other@huce.edu.vn'},403],['reassigned email',{sub:'999'},403],['wrong audience',{aud:'wrong'},401],['wrong issuer',{iss:'https://fake.example'},401],['expired',{exp:now-1},401],['future issuance',{iat:now+500},401]])test(name,async()=>assert.rejects(check(claims),{status}));
test('missing configuration',async()=>assert.rejects(check({},{}),{status:503}));
test('disallowed signing algorithm',async()=>assert.rejects(check({},env,{alg:'none'}),{status:401}));
test('forged signature',async()=>{const t=await token();const [h,p,s]=t.split('.');await assert.rejects(verifyIdentity(h+'.'+p+'.'+(s[0]==='A'?'B':'A')+s.slice(1),env,async()=>jwk,now),{status:401});});
test('wrong origin and no credentials fail closed',async()=>{assert.equal((await worker.fetch(new Request('https://worker.example/session',{method:'POST',headers:{Origin:'https://evil.example'}}),env)).status,403);assert.equal((await worker.fetch(new Request('https://worker.example/session',{method:'POST',headers:{Origin:env.SITE_ORIGIN}}),env)).status,401);});
test('no publishing route',async()=>assert.equal((await worker.fetch(new Request('https://worker.example/publish',{method:'POST',headers:{Origin:env.SITE_ORIGIN}}),env)).status,404));

const enrollmentEnv={GOOGLE_CLIENT_ID:'test-client',PILOT_ENROLL_EMAIL:'TEST@huce.edu.vn',SITE_ORIGIN:env.SITE_ORIGIN};
const getKey=async kid=>kid==='test-key'?jwk:undefined;
test('enrollment verifies identity but does not grant access',async()=>{const r=await checkSession(await token(),enrollmentEnv,getKey,now);assert.equal(r.enrollmentOnly,true);assert.equal(r.sub,'123');assert.equal(r.role,undefined);assert.equal(r.publishingAvailable,false);});
test('enrollment rejects other HUCE users',async()=>assert.rejects(checkSession(await token({email:'other@huce.edu.vn'}),enrollmentEnv,getKey,now),{status:403}));
test('enrollment rejects missing configuration',async()=>assert.rejects(checkSession(await token(),{GOOGLE_CLIENT_ID:'test-client'},getKey,now),{status:503}));
test('enrollment disabled once allowlist exists',async()=>{const r=await checkSession(await token(),{...enrollmentEnv,...env},getKey,now);assert.equal(r.role,'admin');assert.equal(r.enrollmentOnly,undefined);assert.equal(r.sub,undefined);});
test('enrollment cannot bypass pinned subject',async()=>assert.rejects(checkSession(await token({sub:'999'}),{...enrollmentEnv,...env},getKey,now),{status:403}));

test('JWKS network error is explicit and no token is returned',async()=>{const old=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('network')};try{const req=new Request('https://worker.example/session',{method:'POST',headers:{Origin:env.SITE_ORIGIN,Authorization:'Bearer '+await token()}});const r=await worker.fetch(req,enrollmentEnv);const body=await r.json();assert.equal(r.status,503);assert.equal(body.code,'JWKS_FETCH');assert.equal(body.token,undefined);}finally{globalThis.fetch=old;}});
test('bad JWKS response fails closed',async()=>{const old=globalThis.fetch;globalThis.fetch=async()=>new Response('not-json');try{const req=new Request('https://worker.example/session',{method:'POST',headers:{Origin:env.SITE_ORIGIN,Authorization:'Bearer '+await token()}});const r=await worker.fetch(req,enrollmentEnv);assert.equal((await r.json()).code,'JWKS_JSON');assert.equal(r.status,503);}finally{globalThis.fetch=old;}});
test('health identifies version without configuration values',async()=>{const r=await worker.fetch(new Request('https://worker.example/health'),env);assert.deepEqual(await r.json(),{service:'huce-auth-pilot',version:'4',publishingAvailable:false});});

test('Google key fetch uses compatible manual redirect mode and rejects redirects',async()=>{const old=globalThis.fetch;globalThis.fetch=async (url,opts)=>{assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');assert.equal(opts.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://untrusted.example'}});};try{const req=new Request('https://worker.example/session',{method:'POST',headers:{Origin:env.SITE_ORIGIN,Authorization:'Bearer '+await token()}});const r=await worker.fetch(req,enrollmentEnv);assert.equal((await r.json()).code,'JWKS_HTTP');assert.equal(r.status,503);}finally{globalThis.fetch=old;}});
test('successful official JWKS fetch verifies enrollment',async()=>{const old=globalThis.fetch;globalThis.fetch=async (url,opts)=>{assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');assert.equal(opts.redirect,'manual');return Response.json({keys:[{...jwk,kid:'test-key',alg:'RS256',use:'sig'}]},{headers:{'cache-control':'max-age=60'}});};try{const req=new Request('https://worker.example/session',{method:'POST',headers:{Origin:env.SITE_ORIGIN,Authorization:'Bearer '+await token()}});const r=await worker.fetch(req,enrollmentEnv);assert.equal(r.status,200);assert.equal((await r.json()).enrollmentOnly,true);}finally{globalThis.fetch=old;}});
