import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash,createHmac,generateKeyPairSync,sign} from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../editor-worker.mjs';
const db=new DatabaseSync(':memory:');
for(const f of ['0000_initial.sql','0001_sessions.sql','0002_mfa.sql','0003_security_notifications.sql','0004_editor_sessions.sql','0007_work_publications.sql','0010_editor_security.sql'])db.exec(fs.readFileSync(new URL('../'+f,import.meta.url),'utf8'));
function prepare(sql){let args=[];return {bind(...v){args=v;return this},async first(){return db.prepare(sql).get(...args)},async run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}},async all(){return {results:db.prepare(sql).all(...args)}}}}
const activation=randomBytes(32).toString('hex'),env={BOOTSTRAP_PASSWORD:randomBytes(32).toString('hex'),EDITOR_ORIGIN:'https://editor.example.test',EDITOR_ADMIN_EMAIL:'admin@example.test',PORTFOLIO_EDITOR_ENABLED:'1',PASSWORD_PEPPER:'fixture-pepper',SESSION_SECRET:'fixture-key',MFA_ENCRYPTION_KEY:randomBytes(32).toString('base64url'),MFA_BOOTSTRAP_CODE:activation,PASSKEY_ENABLED:'1',DB:{prepare,batch:async ss=>Promise.all(ss.map(s=>s.all()))},BUCKET:{}};
const adminPassword='fixture-admin-password-32',viewerPassword='fixture-viewer-password-32',origin='https://editor.example.test',rp='editor.example.test';
const b64=b=>Buffer.from(b).toString('base64url'),hash=b=>createHash('sha256').update(b).digest();
async function call(path,token,data,status=200,method='POST',grant){const headers={Origin:origin};if(grant)headers['X-Editor-Action-Grant']=grant;if(token)headers.Authorization='Bearer '+token;if(data!==undefined)headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api/'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),env);const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));console.log('PASS '+path+' '+status);return j}
function resetLimit(){db.prepare('DELETE FROM login_attempts').run()}
function codeFor(s){let val=0,bits=0,out=[];for(const x of s){val=(val<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x);bits+=5;if(bits>=8){out.push((val>>>(bits-8))&255);bits-=8}}const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',Buffer.from(out)).update(b).digest(),i=h.at(-1)&15;return String((h.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,'0')}
// Test-only encoder for a synthetic ES256 authenticator; production verification uses SimpleWebAuthn.
function head(major,n){if(n<24)return Buffer.from([major*32+n]);if(n<256)return Buffer.from([major*32+24,n]);if(n<65536){const b=Buffer.alloc(3);b[0]=major*32+25;b.writeUInt16BE(n,1);return b}throw Error('test fixture too large')}
function cbor(x){if(Number.isInteger(x))return x>=0?head(0,x):head(1,-1-x);if(Buffer.isBuffer(x))return Buffer.concat([head(2,x.length),x]);if(typeof x==='string'){const b=Buffer.from(x);return Buffer.concat([head(3,b.length),b])}if(x instanceof Map)return Buffer.concat([head(5,x.size),...[...x].flatMap(([k,v])=>[cbor(k),cbor(v)])]);throw Error('test CBOR type')}
const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=pair.publicKey.export({format:'jwk'}),id=randomBytes(32);
const cose=cbor(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]));
function client(type,challenge,orig=origin){return Buffer.from(JSON.stringify({type,challenge,origin:orig,crossOrigin:false}))}
function dataHead(flags,count){const c=Buffer.alloc(4);c.writeUInt32BE(count);return Buffer.concat([hash(rp),Buffer.from([flags]),c])}
function registration(options,flags=0x45){const size=Buffer.alloc(2);size.writeUInt16BE(id.length);const auth=Buffer.concat([dataHead(flags,0),Buffer.alloc(16),size,id,cose]);return {id:b64(id),rawId:b64(id),type:'public-key',response:{clientDataJSON:b64(client('webauthn.create',options.challenge)),attestationObject:b64(cbor(new Map([['fmt','none'],['attStmt',new Map()],['authData',auth]]))),transports:['internal']},clientExtensionResults:{}}}
function assertion(options,{flags=5,count=1,orig=origin,badSig=false,wrongChallenge=false}={}){const ad=dataHead(flags,count),cd=client('webauthn.get',wrongChallenge?'wrong':options.challenge,orig),sig=sign('sha256',Buffer.concat([ad,hash(cd)]),pair.privateKey);if(badSig)sig[sig.length-1]^=1;return {id:b64(id),rawId:b64(id),type:'public-key',response:{clientDataJSON:b64(cd),authenticatorData:b64(ad),signature:b64(sig)},clientExtensionResults:{}}}
let fixtureNow=Date.now();Date.now=()=>fixtureNow;
const p=await call('editor/setup',null,{email:env.EDITOR_ADMIN_EMAIL,password:adminPassword,activationCode:env.BOOTSTRAP_PASSWORD}),e=await call('mfa/enroll/start',p.pending,{challenge:p.challenge,mode:'enroll',activationCode:activation}),m=await call('mfa/enroll/finish',p.pending,{challenge:e.challenge,code:codeFor(e.setupKey)});
const a=m.token;
async function freshGrant(action,current=a){resetLimit();fixtureNow+=30000;const p=await call('editor/login',null,{email:env.EDITOR_ADMIN_EMAIL,password:adminPassword});const m=await call('mfa/verify',p.pending,{challenge:p.challenge,code:codeFor(e.setupKey)});return (await call('editor/reauth',current,{action,freshToken:m.token})).grant;}
await call('passkey/register/options',a,{},403);
const grant1=await freshGrant('passkey-register');let opt=await call('passkey/register/options',a,{},200,'POST',grant1);await call('passkey/register/verify',a,{challenge:opt.challenge,credential:registration(opt.options,0x41)},401);
await call('passkey/register/options',a,{},403,'POST',grant1);
const grant2=await freshGrant('passkey-register');opt=await call('passkey/register/options',a,{},200,'POST',grant2);const rr=await call('passkey/register/verify',a,{challenge:opt.challenge,credential:registration(opt.options)});assert.equal(rr.verified,true);
await call('passkey/register/verify',a,{challenge:opt.challenge,credential:registration(opt.options)},401);
resetLimit();
for(const opts of [{orig:'https://example.invalid'},{flags:1},{badSig:true},{wrongChallenge:true}]){opt=await call('editor/passkey/start',null,{});await call('passkey/login/verify',opt.pending,{challenge:opt.challenge,credential:assertion(opt.options,opts)},401)}
opt=await call('editor/passkey/start',null,{});await call('catalog',opt.pending,undefined,401,'GET');
await call('mfa/verify',opt.pending,{challenge:opt.challenge,code:'123456'},401);
const login=await call('passkey/login/verify',opt.pending,{challenge:opt.challenge,credential:assertion(opt.options,{count:1})});assert.equal(login.role,'admin');await call('catalog',login.token,undefined,200,'GET');
await call('passkey/login/verify',opt.pending,{challenge:opt.challenge,credential:assertion(opt.options,{count:1})},401);
opt=await call('editor/passkey/start',null,{});await call('passkey/login/verify',opt.pending,{challenge:opt.challenge,credential:assertion(opt.options,{count:1})},401);
resetLimit();await call('passkey/remove',login.token,{id:b64(id)},403);opt=await call('editor/passkey/start',null,{});const fresh=await call('passkey/login/verify',opt.pending,{challenge:opt.challenge,credential:assertion(opt.options,{count:2})});const removeGrant=(await call('editor/reauth',login.token,{action:'passkey-remove',freshToken:fresh.token})).grant;await call('passkey/remove',login.token,{id:b64(id)},200,'POST',removeGrant);await call('catalog',login.token,undefined,401,'GET');await call('editor/passkey/start',null,{},404);
console.log('PASS actual SimpleWebAuthn signature, origin, UV, nonce, counter, removal, direct admin login tests.');
