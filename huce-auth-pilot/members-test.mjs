import test from 'node:test';
import assert from 'node:assert/strict';
import {MemberRegistry,memberCall} from './members.mjs';
const owner={email:'owner@huce.edu.vn',sub:'root'},editor={email:'editor@huce.edu.vn',sub:'editor'},fresh={email:'new@huce.edu.vn',sub:'new'};
const make=()=>{
  let registry;const env={AUTHORIZED_USERS_JSON:JSON.stringify({[owner.email]:{sub:owner.sub,role:'admin'},[editor.email]:{sub:editor.sub,role:'editor'}})};
  const ctx={storage:{transaction:async f=>{let staged=structuredClone(registry);const result=await f({get:async()=>structuredClone(staged),put:async(k,v)=>{staged=structuredClone(v)}});registry=staged;return result}}};
  const obj=new MemberRegistry(ctx,env);env.MEMBERS={idFromName:x=>x,get:()=>({fetch:(url,opts)=>obj.fetch(new Request(url,opts))})};
  return (op,actor,data)=>memberCall(env,op,actor,data);
};
test('seed protected Admin; editor cannot list or modify; no subject exposed',async()=>{
  const call=make(),r=await call('list',owner);
  assert.equal(r.members.find(x=>x.email===owner.email).protected,true);assert(!JSON.stringify(r).includes('"sub"'));
  await assert.rejects(call('list',editor),{status:403});
  await assert.rejects(call('invite',editor,{email:fresh.email,role:'admin'}),{status:403});
  await assert.rejects(call('remove',owner,{email:owner.email,revision:r.members.find(x=>x.email===owner.email).revision}),{status:403});
});
test('invite, independent Google verification, explicit activation, role change and revoke',async()=>{
  const call=make();let r=await call('invite',owner,{email:fresh.email,role:'editor'});let x=r.members.find(x=>x.email===fresh.email);
  assert.equal(x.status,'pending');assert.equal((await call('lookup',fresh)).sub,null);
  await assert.rejects(call('approve',owner,{email:fresh.email,role:x.role,revision:x.revision}),{status:409});
  await call('enroll',fresh);await assert.rejects(call('enroll',{...fresh,sub:'other'}),{status:403});
  x=(await call('list',owner)).members.find(x=>x.email===fresh.email);assert.equal(x.status,'verified');
  r=await call('approve',owner,{email:fresh.email,role:x.role,revision:x.revision});x=r.members.find(x=>x.email===fresh.email);
  assert.equal(x.status,'active');assert.equal((await call('lookup',fresh)).sub,fresh.sub);
  await assert.rejects(call('role',owner,{email:fresh.email,role:'admin',revision:'stale'}),{status:409});
  r=await call('role',owner,{email:fresh.email,role:'admin',revision:x.revision});x=r.members.find(x=>x.email===fresh.email);
  assert.equal((await call('lookup',fresh)).role,'admin');assert.equal((await call('list',fresh)).members.length,3);
  await call('remove',owner,{email:fresh.email,revision:x.revision});assert.equal(await call('lookup',fresh),null);
  await assert.rejects(call('list',fresh),{status:403});
});
test('reject external email, duplicate, invalid role and unknown invitation',async()=>{
  const call=make();
  await assert.rejects(call('invite',owner,{email:'someone@gmail.com',role:'editor'}),{status:400});
  await assert.rejects(call('invite',owner,{email:fresh.email,role:'root'}),{status:400});
  await assert.rejects(call('invite',owner,{email:editor.email,role:'editor'}),{status:409});
  await assert.rejects(call('enroll',fresh),{status:403});
});
