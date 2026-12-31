import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {viewerClient,viewerEmail,viewerTargetHash,viewerLocked,viewerRate} from '../viewer-management.mjs';
const app='11111111-1111-4111-8111-111111111111',policy='22222222-2222-4222-8222-222222222222',host='portfolio.example.test';
const env={VIEWER_MANAGEMENT_ENABLED:'1',VIEWER_CF_ACCOUNT_ID:'a'.repeat(32),VIEWER_CF_APP_ID:app,VIEWER_CF_POLICY_ID:policy,VIEWER_CF_API_TOKEN:'test-only-token-'.repeat(3),VIEWER_PUBLIC_HOST:host,EDITOR_ORIGIN:'https://editor.example.test'};
const base={id:policy,uid:policy,name:'WORKS Viewers',reusable:true,app_count:1,decision:'allow',include:[{email:{email:'one@example.test'}}],require:[],exclude:[],connection_rules:{rdp:{}},session_duration:'24h',created_at:'2026-12-31T00:00:00Z',updated_at:'2026-12-31T00:00:00Z'};
const appData={id:app,uid:app,type:'self_hosted',domain:host,self_hosted_domains:[host],destinations:[{type:'public',uri:host}],policies:[{id:policy,uid:policy,reusable:true}],session_duration:'24h'};
let p,a,u,info,puts,mode;
function reset(){p=structuredClone(base);a=structuredClone(appData);u={apps:[{id:app}],cross_account:[]};info={total_count:1};puts=0;mode='normal'}reset();
async function fetcher(url,options){
 assert.ok(url.startsWith('https://api.cloudflare.com/client/v4/accounts/'+env.VIEWER_CF_ACCOUNT_ID+'/access/'));
 assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+env.VIEWER_CF_API_TOKEN);
 if(url.includes('/usage?'))return Response.json({success:true,result:u,result_info:info});
 if(url.endsWith('/apps/'+app))return Response.json({success:true,result:a});
 assert.ok(url.endsWith('/policies/'+policy));
 if(options.method==='PUT'){
  puts++;if(mode==='error')return new Response('',{status:503});
  const b=JSON.parse(options.body);assert.equal(b.id,undefined);assert.equal(b.uid,undefined);assert.equal(b.name,base.name);assert.equal(b.decision,'allow');assert.equal(b.session_duration,'24h');assert.deepEqual(b.connection_rules,base.connection_rules);
  p={...p,...b,updated_at:String(puts)};if(mode==='ambiguous')throw new Error('timeout');if(mode==='changed')p.session_duration='12h';
 }
 return Response.json({success:true,result:p});
}
const client=()=>viewerClient(env,fetcher);
const target=(s,operation,email)=>({revision:s.revision,operation,email});
async function rejects(fn,status){await assert.rejects(fn,e=>e.status===status)}
let s=await client().read();assert.deepEqual(s.emails,['one@example.test']);assert.equal(s.sessionDuration,'24h');
const add=target(s,'add',' TWO@Example.test ');assert.equal(await viewerTargetHash(add),await viewerTargetHash(target(s,'add','two@example.test')));assert.notEqual(await viewerTargetHash(add),await viewerTargetHash(target(s,'remove','two@example.test')));
s=await client().change(add);assert.deepEqual(s.emails,['one@example.test','two@example.test']);assert.equal(puts,1);
await rejects(()=>client().change(add),409);await rejects(()=>client().change(target(s,'add','one@example.test')),409);
s=await client().change(target(s,'remove','one@example.test'));assert.deepEqual(s.emails,['two@example.test']);await rejects(()=>client().change(target(s,'remove','two@example.test')),409);
for(const value of ['*@example.test','example.test','a @example.test','a@*.test','a..b@example.test','a@example','a?@example.test'])assert.throws(()=>viewerEmail(value));
assert.throws(()=>viewerClient({...env,VIEWER_MANAGEMENT_ENABLED:'0'},fetcher),e=>e.status===503);
for(const mutate of [()=>p.include.push({everyone:{}}),()=>p.decision='bypass',()=>p.require=[{everyone:{}}],()=>p.unknown='x',()=>p.uid=app,()=>p.app_count=2,()=>u.apps.push({id:policy}),()=>u.cross_account.push({account_tag:'b',app_count:1}),()=>info.total_count=2,()=>a.domain='wrong.test',()=>a.policies.push({id:app}),()=>a.destinations[0].overrides=[{behavior:'public'}]]){
 reset();mutate();await rejects(()=>client().read(),409);assert.equal(puts,0);
}
reset();s=await client().read();p.updated_at='external';await rejects(()=>client().change(target(s,'add','two@example.test')),409);assert.equal(puts,0);
reset();s=await client().read();mode='ambiguous';s=await client().change(target(s,'add','two@example.test'));assert.equal(puts,1);assert.equal(s.emails.length,2);
reset();s=await client().read();mode='error';await rejects(()=>client().change(target(s,'add','two@example.test')),502);assert.equal(puts,1);
reset();s=await client().read();mode='changed';await rejects(()=>client().change(target(s,'add','two@example.test')),409);assert.equal(puts,1);
const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../0011_viewer_management.sql',import.meta.url),'utf8'));
const db={prepare(q){let args=[];return {bind(...x){args=x;return this},async first(){return sql.prepare(q).get(...args)},async run(){return sql.prepare(q).run(...args)}}}};
await viewerLocked(db,async check=>{await check();await rejects(()=>viewerLocked(db,async()=>{}),409)});await viewerLocked(db,async check=>check());
for(let i=0;i<10;i++)await viewerRate(db,'write');await rejects(()=>viewerRate(db,'write'),429);await viewerRate(db,'read');
console.log('PASS viewer management: scope, input, revision, verification, ambiguous writes, lock, rate limits');
