import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac,randomBytes} from 'node:crypto';
import {createEditorWorker} from '../editor-worker.mjs';
import legacy from '../worker.js';
import {createEditorPages} from '../pages-editor.mjs';
const db=new DatabaseSync(':memory:');
for(const f of ['0000_initial.sql','0001_sessions.sql','0002_mfa.sql','0003_security_notifications.sql','0004_editor_sessions.sql','0007_work_publications.sql'])db.exec(readFileSync(new URL('../'+f,import.meta.url),'utf8'));
function prepare(sql){let args=[];return{bind(...a){args=a;return this},async first(){return db.prepare(sql).get(...args)},async run(){return{meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},async all(){return{results:db.prepare(sql).all(...args)}}}}
const rand=()=>randomBytes(32).toString('base64url'),origin='https://editor.example.test',email='admin@example.test',password='fixture-password-only-1234';
const env={EDITOR_ORIGIN:origin,EDITOR_ADMIN_EMAIL:email,PORTFOLIO_EDITOR_ENABLED:'1',BOOTSTRAP_PASSWORD:rand(),MFA_BOOTSTRAP_CODE:rand(),MFA_ENCRYPTION_KEY:rand(),PASSWORD_PEPPER:rand(),SESSION_SECRET:rand(),DB:{prepare,batch:async a=>Promise.all(a.map(x=>x.all()))},BUCKET:{get:async()=>null},ASSETS:{fetch:async()=>new Response('login shell')}};
const worker=createEditorWorker(),pages=createEditorPages();
let n=0;
async function call(label,path,status,{method='POST',token,body={},headers={},handler=worker,requestOrigin=origin,host=origin,config=env}={}){
 const h={...headers};if(method!=='GET'&&requestOrigin)h.Origin=requestOrigin;if(token)h.Authorization='Bearer '+token;
 if(method!=='GET')h['Content-Type']='application/json';
 const r=await handler.fetch(new Request(host+path,{method,headers:h,body:method==='GET'?undefined:JSON.stringify(body)}),config);
 assert.equal(r.status,status,label+' '+await r.clone().text());n++;console.log('PASS '+label+' '+status);return r.json().catch(()=>null);
}
const post=(label,path,status,body,token)=>call(label,path,status,{body,token});
function reset(){db.exec('DELETE FROM login_attempts')}
function code(key,offset=0){let v=0,b=0,out=[];for(const c of key){v=(v<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);b+=5;if(b>=8){out.push(v>>>(b-8)&255);b-=8}}const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)+offset));const h=createHmac('sha1',Buffer.from(out)).update(buf).digest();return String((h.readUInt32BE(h.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0')}
await call('editor login shell without Access','/',200,{method:'GET',handler:pages});
await call('closed editor shell','/',503,{method:'GET',handler:pages,config:{...env,PORTFOLIO_EDITOR_ENABLED:'0'}});
await call('anonymous catalog denied','/api/catalog',401,{method:'GET'});
await call('cross origin rejected','/api/editor/login',403,{requestOrigin:'https://other.example.test'});
await call('wrong host rejected','/api/editor/login',403,{host:'https://other.example.test'});
await post('viewer login removed','/api/login',404,{password});
await post('legacy setup removed','/api/setup',404,{password});
await post('legacy password change removed','/api/change',404,{password});
await post('wrong setup code rejected','/api/editor/setup',401,{email,password,activationCode:'incorrect'});
let p=await post('admin only initial setup','/api/editor/setup',200,{email,password,activationCode:env.BOOTSTRAP_PASSWORD});
assert.equal(p.mode,'enroll');assert.ok(p.pending);assert.equal(p.token,undefined);
await call('pending cannot read catalog','/api/catalog',401,{method:'GET',token:p.pending});
await call('pending cannot write catalog','/api/catalog',401,{method:'PUT',token:p.pending,body:{revision:0,works:[]}});
await call('pending cannot read image','/api/assets/00000000-0000-0000-0000-000000000000',401,{method:'GET',token:p.pending});
await post('pending cannot rotate recovery','/api/mfa/recovery/rotate',401,{},p.pending);
await post('wrong MFA activation rejected','/api/mfa/enroll/start',401,{challenge:p.challenge,mode:'enroll',activationCode:'wrong'},p.pending);
let en=await post('owner enrollment begins','/api/mfa/enroll/start',200,{challenge:p.challenge,mode:'enroll',activationCode:env.MFA_BOOTSTRAP_CODE},p.pending);
let completed=await post('TOTP enrollment succeeds','/api/mfa/enroll/finish',200,{challenge:en.challenge,code:code(en.setupKey)},p.pending);
assert.equal(completed.viewerToken,undefined);assert.equal(completed.recoveryCodes.length,8);
await call('admin directly reads catalog','/api/catalog',200,{method:'GET',token:completed.token});
await call('admin writes draft','/api/catalog',200,{method:'PUT',token:completed.token,body:{revision:0,action:'save',work:{id:'fixture',title:'Fixture',tags:['graphic'],status:'draft',thumb:{art:'a',paper:'#ffffff'},blocks:[]}}});
await call('editor token invalid on legacy entry','/api/catalog',401,{method:'GET',token:completed.token,handler:legacy});
reset();
await post('incorrect email denied','/api/editor/login',401,{email:'other@example.test',password});
await post('incorrect password denied','/api/editor/login',401,{email,password:'wrong'});
p=await post('correct password gives pending only','/api/editor/login',200,{email,password});assert.equal(p.mode,'verify');assert.equal(p.token,undefined);
await post('TOTP replay denied','/api/mfa/verify',401,{challenge:p.challenge,code:code(en.setupKey)},p.pending);
p=await post('new password challenge','/api/editor/login',200,{email,password});
let a=await post('fresh TOTP succeeds','/api/mfa/verify',200,{challenge:p.challenge,code:code(en.setupKey,1)},p.pending);
await call('MFA admin sees draft','/api/catalog',200,{method:'GET',token:a.token});
await call('logout','/api/logout',200,{token:a.token});
await call('logout invalidates token','/api/catalog',401,{method:'GET',token:a.token});
reset();p=await post('recovery starts with password','/api/editor/login',200,{email,password});
let re=await post('valid recovery code allows re-enrollment','/api/mfa/enroll/start',200,{challenge:p.challenge,mode:'recovery',recoveryCode:completed.recoveryCodes[0]},p.pending);
let result=await post('new TOTP required to finish recovery','/api/mfa/enroll/finish',200,{challenge:re.challenge,code:code(re.setupKey)},p.pending);
assert.equal(result.recoveryCodes.length,8);assert.notEqual(result.recoveryCodes[0],completed.recoveryCodes[0]);
await call('old admin invalidated','/api/catalog',401,{method:'GET',token:completed.token});
const recurring=await post('new recovery password challenge','/api/editor/login',200,{email,password});
await post('old recovery code invalid','/api/mfa/enroll/start',401,{challenge:recurring.challenge,mode:'recovery',recoveryCode:completed.recoveryCodes[0]},recurring.pending);
await post('passkey disabled fails closed','/api/editor/passkey/start',503,{});
assert.ok(db.prepare("SELECT id FROM security_events WHERE event='mfa_recovered'").get());
assert.equal(db.prepare("SELECT count(*) n FROM sessions").get().n,0);
assert.ok(db.prepare("SELECT payload FROM catalog").get().payload.includes('Fixture'));

const enveloped=await pages.fetch(new Request(origin),env);
assert.match(enveloped.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);assert.match(enveloped.headers.get('Content-Security-Policy'),/script-src 'self'/);assert.equal(enveloped.headers.get('X-Frame-Options'),'DENY');assert.match(enveloped.headers.get('Cache-Control'),/no-store/);n++;
reset();
async function bodyCheck(label,ctype,stream,status,length){
 const headers={Origin:origin,'Content-Type':ctype};if(length!==undefined)headers['Content-Length']=length;
 const r=await worker.fetch(new Request(origin+'/api/editor/login',{method:'POST',headers,body:stream,duplex:'half'}),env);
 assert.equal(r.status,status,label+' '+await r.text());n++;console.log('PASS '+label+' '+status);
}
await bodyCheck('reject wrong media type','text/plain','{}',415);
await bodyCheck('reject non-object JSON','application/json','null',400);
await bodyCheck('reject malformed UTF8','application/json',new Uint8Array([0xff,0xfe]),400);
let cancelled=false;let stream=new ReadableStream({pull(c){c.enqueue(new Uint8Array(4097))},cancel(){cancelled=true}});
await bodyCheck('reject oversized chunked JSON','application/json',stream,413);assert(cancelled);
await bodyCheck('reject oversized length without consuming stream','application/json','{}',413,'100000');
const up=await worker.fetch(new Request(origin+'/api/upload',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+result.token,'Content-Type':'image/png'},body:new ReadableStream({pull(c){c.enqueue(new Uint8Array(1024*1024))}}),duplex:'half'}),env);
assert.equal(up.status,413);n++;console.log('PASS oversized chunked upload 413');
console.log('RESULT '+n+' checks passed; SQLite and WebCrypto; no production calls.');
