import {getPlatformProxy} from 'wrangler';
import {randomBytes,randomUUID,generateKeyPairSync,sign,createHmac,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createEditorWorker} from '../editor-worker.mjs';
import {createAccessVerifier} from '../access-jwt.mjs';
import publicWorker from '../public-worker.mjs';
import worker from '../worker.js';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'works-access-fixture-')),configPath=path.join(temp,'wrangler.json');
await fs.writeFile(configPath,JSON.stringify({name:'works-access-fixture',compatibility_date:'2025-09-01',d1_databases:[{binding:'DB',database_name:'fixture-db',database_id:randomUUID(),remote:false}],r2_buckets:[{binding:'BUCKET',bucket_name:'fixture-bucket',remote:false}]}));
const runtime=await getPlatformProxy({configPath,persist:false,remoteBindings:false});
const now=Math.floor(Date.now()/1000),origin='https://editor.example.invalid',publicOrigin='https://public.example.invalid',frontend='https://gallery.example.invalid',issuer='https://fixture.cloudflareaccess.com',aud='a'.repeat(64),email='editor@example.invalid';
const env={...runtime.env,EDITOR_ORIGIN:origin,ACCESS_TEAM_DOMAIN:issuer,ACCESS_AUD:aud,ACCESS_EMAILS:email,PUBLIC_API_ORIGIN:publicOrigin,PUBLIC_FRONTEND_ORIGIN:frontend,BOOTSTRAP_PASSWORD:randomBytes(24).toString('hex'),PASSWORD_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex'),MFA_ENCRYPTION_KEY:randomBytes(32).toString('base64url'),MFA_BOOTSTRAP_CODE:randomBytes(32).toString('hex'),PASSKEY_ENABLED:'1'};
const pair=generateKeyPairSync('rsa',{modulusLength:2048}),rogue=generateKeyPairSync('rsa',{modulusLength:2048}),kid='fixture-key';
const jwk={...pair.publicKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig'};
let clock=now,fetches=0,failKeys=false;
const verify=createAccessVerifier({clock:()=>clock,fetchImpl:async(url,init)=>{assert.equal(url,issuer+'/cdn-cgi/access/certs');assert.equal(init.redirect,'error');fetches++;return failKeys?new Response(null,{status:503}):Response.json({keys:[jwk]})}});
const edit=createEditorWorker({verify});
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
function jwt(overrides={},head={},key=pair.privateKey){const data=enc({alg:'RS256',typ:'JWT',kid,...head})+'.'+enc({iss:issuer,aud:[aud],email,sub:'fixture-subject',type:'app',iat:now-10,nbf:now-10,exp:now+3600,...overrides});return data+'.'+sign('RSA-SHA256',Buffer.from(data),key).toString('base64url')}
const valid=jwt(),viewerPassword='fixture-viewer-password-32',adminPassword='fixture-admin-password-32';
const call=async(e,route,method='GET',token,data,status=200,mime='application/json')=>{const headers={'Cf-Access-Jwt-Assertion':valid};if(method!=='GET')headers.Origin=origin;if(token)headers.Authorization='Bearer '+token;if(data!==undefined)headers['Content-Type']=mime;const r=await edit.fetch(new Request(origin+'/api/'+route,{method,headers,body:data===undefined?undefined:Buffer.isBuffer(data)?data:JSON.stringify(data)}),e);assert.equal(r.status,status,route+' HTTP status');return mime==='image/png'||route.startsWith('assets/')?r:await r.json()};
const otp=secret=>{let value=0,bits=0,out=[];for(const x of secret){value=(value<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x);bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8}}const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',Buffer.from(out)).update(b).digest(),i=h.at(-1)&15;return String((h.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,'0')};
async function enroll(env,viewer,admin){const setup=await call(env,'setup','POST',null,{password:env.BOOTSTRAP_PASSWORD,newPassword:viewer,adminPassword:admin});const start=await call(env,'admin','POST',setup.token,{password:admin});assert.equal(start.mode,'enroll');const init=await call(env,'mfa/enroll/start','POST',setup.token,{challenge:start.challenge,activationCode:env.MFA_BOOTSTRAP_CODE});const end=await call(env,'mfa/enroll/finish','POST',setup.token,{challenge:init.challenge,code:otp(init.setupKey)});assert.equal(end.recoveryCodes.length,8);return {admin:end.token,viewer:end.viewerToken,codes:end.recoveryCodes,key:init.setupKey}}
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0};
function chunk(name,data){const type=Buffer.from(name),n=Buffer.alloc(4),crc=Buffer.alloc(4);n.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([n,type,data,crc])}
function png(value){const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(210);ihdr.writeUInt32BE(297,4);ihdr[8]=8;ihdr[9]=2;const row=Buffer.alloc(1+210*3,value);row[0]=0;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.concat(Array.from({length:297},()=>row)))),chunk('IEND',Buffer.alloc(0))])}
const sha=b=>createHash('sha256').update(b).digest('hex');

let n=0;const pass=x=>{console.log('PASS '+x);n++};
const req=(route,assertion,opts={})=>{const h=new Headers(opts.headers);if(assertion)h.set('Cf-Access-Jwt-Assertion',assertion);return new Request((opts.host||origin)+'/api/'+route,{method:opts.method||'GET',headers:h,body:opts.body})};
const pub=(route,opts={})=>publicWorker.fetch(new Request(publicOrigin+'/api/'+route,{method:opts.method||'GET',headers:opts.headers,body:opts.body}),env);
try{
 for(const file of ['0000_initial.sql','0001_sessions.sql','0002_mfa.sql','0003_security_notifications.sql']){const sql=await fs.readFile(new URL('../'+file,import.meta.url),'utf8');for(const s of sql.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean))await env.DB.prepare(s).run()}
 assert.equal((await edit.fetch(req('health'),env)).status,403);assert.equal((await edit.fetch(req('health',valid),{...env,ACCESS_AUD:''})).status,503);pass('missing assertion or config fails closed');
 for(const t of [jwt({}, {},rogue.privateKey),jwt({aud:['b'.repeat(64)]}),jwt({iss:'https://other.cloudflareaccess.com'}),jwt({email:'other@example.invalid'}),jwt({exp:now-1}),jwt({nbf:now+20}),jwt({iat:now+90}),jwt({type:'org'}),jwt({email:null}),jwt({},{alg:'none'}),jwt({},{jku:'https://other.invalid'}),jwt({},{kid:'unknown'})])assert.equal((await edit.fetch(req('health',t),env)).status,403);
 assert.equal((await edit.fetch(req('health',valid),env)).status,200);assert.equal(fetches,1);pass('real RSA signature, claims, allowlisted email and cache');
 assert.equal((await edit.fetch(req('health',valid,{host:'https://alias.example.invalid'}),env)).status,403);assert.equal((await edit.fetch(req('health',valid,{headers:{Origin:frontend}}),env)).status,403);assert.equal((await edit.fetch(req('setup',valid,{method:'POST',body:'{}'}),env)).status,403);assert.equal((await edit.fetch(req('setup',valid,{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'cross-site'},body:'{}'}),env)).status,403);pass('direct alias and cross-site/missing-origin mutation rejected');
 clock=now+301;failKeys=true;assert.equal((await edit.fetch(req('health',valid),env)).status,403);clock=now+332;failKeys=false;assert.equal((await edit.fetch(req('health',valid),env)).status,200);pass('expired key cache never bypasses unavailable issuer');
 const auth=await enroll(env,viewerPassword,adminPassword);const data=png(40),imageIDs=[];
 for(const value of [data,png(100)]){const r=await call(env,'upload?a4=1','POST',auth.admin,value,200,'image/png');imageIDs.push((await r.json()).asset)}
 const make=(id,status,asset)=>({id,title:'Fixture '+id,client:'',tags:['graphic'],status,thumb:{asset},blocks:[]});
 const works=[make('public','published',imageIDs[0]),make('private','draft',imageIDs[1])];
 await call(env,'catalog','PUT',auth.admin,{works,revision:0});
 const all=await call(env,'catalog','GET',auth.admin),viewer=await call(env,'catalog','GET',auth.viewer);assert.equal(all.works.length,2);assert.equal(viewer.works.length,1);
 await call(env,'catalog','PUT',auth.viewer,{works,revision:1},403);
 assert.equal((await edit.fetch(req('catalog',valid),env)).status,401);
 assert.equal((await edit.fetch(req('catalog',null,{headers:{Authorization:'Bearer '+auth.admin}}),env)).status,403);
 await call(env,'assets/'+imageIDs[1],'GET',auth.viewer,undefined,404);assert.equal((await call(env,'assets/'+imageIDs[1],'GET',auth.admin)).status,200);pass('Access alone insufficient; existing MFA, viewer and admin privileges preserved');
 const r=await pub('catalog',{headers:{Origin:frontend}});assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),frontend);assert.match(r.headers.get('Cache-Control'),/no-store/);assert.equal((await r.json()).works.length,1);
 assert.equal((await pub('catalog',{headers:{Authorization:'Bearer '+auth.admin}})).status,403);assert.equal((await pub('catalog',{headers:{Origin:'https://other.invalid'}})).status,403);assert.equal((await pub('catalog',{method:'PUT',body:'{}'})).status,405);
 for(const route of ['admin','setup','login','upload','mfa/verify','passkey/list','change','health','../api/credentials'])assert.equal((await pub(route)).status,404);
 pass('public API read-only and no authentication/admin endpoints');
 assert.equal((await pub('assets/'+imageIDs[1])).status,404);assert.equal((await pub('assets/'+randomUUID())).status,404);assert.equal((await pub('assets/'+imageIDs[0])).status,200);pass('draft and unknown asset IDOR rejected');
 const changed=[{...works[0],status:'draft'},{...works[1],status:'published'}];await call(env,'catalog','PUT',auth.admin,{works:changed,revision:1});
 await call(env,'catalog','PUT',auth.admin,{works,revision:1},409);
 assert.equal((await pub('assets/'+imageIDs[0])).status,404);assert.equal((await pub('assets/'+imageIDs[1])).status,200);assert.equal((await (await pub('catalog')).json()).works[0].id,'private');pass('unpublish takes effect; stale concurrent edit denied');
 const keyOptions=await call(env,'passkey/register/options','POST',auth.admin,{});assert.equal(keyOptions.options.rp.id,'editor.example.invalid');pass('editor passkey RP uses configured host');
 console.log('Access boundary tests passed: '+n);
}finally{await runtime.dispose();await fs.rm(temp,{recursive:true,force:true})}
