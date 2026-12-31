import {scrypt} from 'node:crypto';
import {EDITOR_HANDBOOK} from './editor-handbook.mjs';
import {viewerClient,viewerConfig,viewerTarget,viewerTargetHash,viewerRate,viewerLocked} from './viewer-management.mjs';
import {validateImageStructure} from './image-validation.mjs';
import {backupManifest,restoreBackup} from './backup.mjs';
import {workRecoveryList,workRecoveryRead,workRecoveryChange} from './work-recovery.mjs';
import {splitCatalogSchema,workState,workPublic,workChange} from './work-catalog.mjs';
import {historyList,mediaList,mediaChange,recoveryList,recoveryRead,recoveryChange} from './cms-operations.mjs';
import {cmsState,cmsChange} from './cms.mjs';
const samples=[
 ['w1','Field notes',['graphic','editorial'],'f','#e7e8dd','紙面設計とタイポグラフィの制作例。'],
 ['w2','Morrow — title logo',['logo','graphic'],'logo','#f3f1ed','タイトルロゴのデザイン掲載例。'],
 ['w3','Paper studies',['editorial','graphic'],'h','#eddfd2','紙の質感を活かしたブックデザインの制作例。'],
 ['w4','Blue type',['graphic'],'e','#d9dfed','文字の構成と色彩をテーマにしたグラフィックの制作例。'],
 ['w5','Objects & forms',['packaging','goods'],'d','#e2e7df','パッケージと立体物の制作例。'],
 ['w6','The quiet tree',['graphic'],'g','#dedbd3','モノクロのイメージを用いたビジュアルの制作例。'],
 ['w7','Studio / Journal',['web','graphic'],'web','#e4e5dd','スマートフォン向けWebサイトの制作例。'],
 ['w8','Visual identity',['logo','graphic'],'c','#ecd9d7','ビジュアルアイデンティティの制作例。'],
 ['w9','Art book',['editorial'],'a','#e5e2da','書籍の装丁・エディトリアル掲載例。'],
 ['w10','Still objects',['goods'],'j','#e3ded8','グッズとオブジェクトの制作例。']
].map(([id,title,tags,art,paper,desc])=>({id,title,tags,client:'自主制作・仮作品',status:'published',thumb:{art,paper},blocks:[{type:'image',image:{art,paper},alt:title,width:'full',align:'center'},{type:'p',text:desc+' 現在は操作確認用のサンプルです。'},{type:'h2',text:'Design notes'},{type:'p',text:'ここに制作意図、制作過程、使用した素材などを自由に掲載できます。'},...(art==='logo'?[{type:'image',image:{art:'c',paper:'#ecd9d7'},width:'half',align:'left',alt:'展開例'},{type:'image',image:{art:'e',paper:'#d9dfed'},width:'half',align:'left',alt:'展開例'}]:[])]}));
const FRONTEND='https://aien-ka.github.io', ENTRY=FRONTEND+'/mono-portfolio/c-test/';
const TAGS=['graphic','logo','web','editorial','goods','packaging'];
const ARTS=['a','b','c','d','e','f','g','h','i','j','logo','web'];
const txt=new TextEncoder(), dec=new TextDecoder();
const hex=a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('');
const unhex=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
const now=()=>Math.floor(Date.now()/1000);
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
const idOK=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(s);
const eq=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
function err(status,message){throw Object.assign(Error(message),{status})}
function headers(req){const h={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Origin'};if(req.headers.get('Origin')===FRONTEND){h['Access-Control-Allow-Origin']=FRONTEND;h['Access-Control-Allow-Methods']='GET, POST, PUT, OPTIONS';h['Access-Control-Allow-Headers']='Authorization, Content-Type';h['Access-Control-Max-Age']='600'}return h}
function json(req,data,status=200){return new Response(JSON.stringify(data),{status,headers:{...headers(req),'Content-Type':'application/json; charset=utf-8'}})}
async function boundedBody(req,max,message='データが大きすぎます。'){
 const declared=req.headers.get('Content-Length');if(declared!==null&&(!/^[0-9]+$/.test(declared)||Number(declared)>max))err(413,message);
 if(!req.body)return new ArrayBuffer(0);
 const reader=req.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){reader.cancel().catch(()=>{});err(413,message)}chunks.push(value)}}
 finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength}return bytes.buffer;
}
async function body(req,max=1000000){
 if(req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')err(415,'JSON形式で送信してください。');
 const data=await boundedBody(req,max);try{const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid JSON');return v}catch{err(400,'データ形式が正しくありません。')}
}
function pass(v){if(typeof v!=='string'||v.length<1||v.length>128)err(400,'パスワード形式を確認してください。');return v}
const COMMON_PASSWORDS=new Set(['password12345678','123456789012345','1234567890123456','qwertyuiopasdfgh','abcdefghijklmnop','letmeinletmein123','adminadminadmin','iloveyouiloveyou']);
function newPass(v){pass(v);if(Array.from(v).length<15)err(400,'15文字以上のパスワードを設定してください。');if(COMMON_PASSWORDS.has(v.toLowerCase())||/^(.)\1+$/u.test(v))err(400,'推測されにくいパスワードを設定してください。');return v}
async function hashPassword(p,salt,env){const key=await crypto.subtle.importKey('raw',txt.encode(p+'\0'+env.PASSWORD_PEPPER),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(salt),iterations:100000,hash:'SHA-256'},key,256))}
// Versioned admin hash. Node-compatible native scrypt avoids the Workers WebCrypto PBKDF2 iteration ceiling.
const ADMIN_KDF_PREFIX='scrypt-v1:';
async function strongAdminHash(p,salt,env){
 const bytes=await new Promise((resolve,reject)=>scrypt(txt.encode(p+'\0'+env.PASSWORD_PEPPER),unhex(salt),32,{N:32768,r:8,p:3,maxmem:64*1024*1024},(e,key)=>e?reject(e):resolve(key)));
 return ADMIN_KDF_PREFIX+hex(bytes);
}
async function newAdminCredential(p,env){const salt=hex(crypto.getRandomValues(new Uint8Array(24)));return {salt,hash:await strongAdminHash(p,salt,env)}}
async function verifyAdminPassword(p,c,env){return eq(c.admin_hash.startsWith(ADMIN_KDF_PREFIX)?await strongAdminHash(p,c.admin_salt,env):await hashPassword(p,c.admin_salt,env),c.admin_hash)}
async function newCredential(p,env){const salt=hex(crypto.getRandomValues(new Uint8Array(24)));return {salt,hash:await hashPassword(p,salt,env)}}
async function hmac(str,env){const key=await crypto.subtle.importKey('raw',txt.encode(env.SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',key,txt.encode(str)))}
async function getCred(env){return env.DB.prepare('SELECT * FROM credentials WHERE id=1').first()}
// Server-side sessions. Store only a hash of the bearer token.
const SESSION_MAX=6*3600, ADMIN_IDLE=30*60, VIEWER_IDLE=60*60;
async function tokenHash(token){return hex(await crypto.subtle.digest('SHA-256',txt.encode(token)))}
async function session(role,generation,env,mfaVerified=false){if(env.EDITOR_AUTH_MODE==='1')return editorSession(role,generation,env,mfaVerified);if(role==='admin'&&!mfaVerified)err(403,'多要素認証が必要です。');const token=b64(crypto.getRandomValues(new Uint8Array(32))),hash=await tokenHash(token),t=now();await env.DB.prepare('DELETE FROM sessions WHERE expires_at<=? OR generation<?').bind(t,generation).run();await env.DB.prepare('INSERT INTO sessions(token_hash,role,generation,expires_at,last_seen_at,mfa_verified) VALUES(?,?,?,?,?,?)').bind(hash,role,generation,t+SESSION_MAX,t,mfaVerified?1:0).run();return token}
async function authorized(req,env,needAdmin=false){if(env.EDITOR_AUTH_MODE==='1')return editorAuthorized(req,env,['admin']);const auth=req.headers.get('Authorization')||'',token=auth.startsWith('Bearer ')?auth.slice(7):'';if(!/^[A-Za-z0-9_-]{43}$/.test(token))err(401,'ログインが必要です。');const hash=await tokenHash(token),t=now(),c=await getCred(env);if(!c)err(401,'ログインが必要です。');const row=await env.DB.prepare('SELECT role,generation,expires_at,last_seen_at,mfa_verified FROM sessions WHERE token_hash=?').bind(hash).first();if(!row||row.generation!==c.generation||row.expires_at<=t||!['viewer','admin'].includes(row.role))err(401,'セッションの有効期限が切れました。再ログインしてください。');if(row.role==='admin'&&(!row.mfa_verified||!c.mfa_secret))err(401,'多要素認証が必要です。');const idle=row.role==='admin'?ADMIN_IDLE:VIEWER_IDLE;if(row.last_seen_at<=t-idle){await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(hash).run();err(401,'セッションの有効期限が切れました。再ログインしてください。')}if(needAdmin&&row.role!=='admin')err(403,'管理者権限が必要です。');const changed=await env.DB.prepare('UPDATE sessions SET last_seen_at=? WHERE token_hash=? AND generation=? AND expires_at>? AND last_seen_at>?').bind(t,hash,c.generation,t,t-idle).run();if(changed.meta.changes!==1)err(401,'セッションの有効期限が切れました。再ログインしてください。');return {data:row,c,hash}}
async function logout(req,env){const {hash}=await authorized(req,env);await env.DB.prepare(env.EDITOR_AUTH_MODE==='1'?'DELETE FROM editor_sessions WHERE token_hash=?':'DELETE FROM sessions WHERE token_hash=?').bind(hash).run();return json(req,{status:'ok'})}
async function limit(req,env){const t=now(),window=t-900,ip=req.headers.get('CF-Connecting-IP')||'unknown';const subject='ip:'+hex(await hmac(ip,env));const stmt=()=>env.DB.prepare('INSERT INTO login_attempts(subject,count,window_started) VALUES(?,1,?) ON CONFLICT(subject) DO UPDATE SET count=CASE WHEN window_started<? THEN 1 ELSE count+1 END,window_started=CASE WHEN window_started<? THEN ? ELSE window_started END RETURNING count');const one=await stmt().bind(subject,t,window,window,t).first();const all=await stmt().bind('global',t,window,window,t).first();if(one.count>20||all.count>240)err(429,'試行回数が多すぎます。15分後に再試行してください。')}
const authFail=()=>err(401,'認証情報が正しくありません。');
async function login(req,env){await limit(req,env);const v=await body(req,4096),p=pass(v.password),c=await getCred(env);if(!c){if(!eq(p,env.BOOTSTRAP_PASSWORD))authFail();return json(req,{setup:true})}if(!eq(await hashPassword(p,c.viewer_salt,env),c.viewer_hash))authFail();return json(req,{token:await session('viewer',c.generation,env),role:'viewer'})}
async function setup(req,env){await limit(req,env);if(await getCred(env))err(409,'初期設定は完了しています。現在のパスワードでログインしてください。');const v=await body(req,4096),p=pass(v.password),n=newPass(v.newPassword),a=newPass(v.adminPassword);if(!eq(p,env.BOOTSTRAP_PASSWORD))authFail();if(eq(n,p)||eq(a,p)||eq(a,n))err(400,'初期・閲覧・管理者のパスワードは別々にしてください。');const viewer=await newCredential(n,env),admin=await newCredential(a,env);const r=await env.DB.prepare('INSERT INTO credentials(id,viewer_salt,viewer_hash,admin_salt,admin_hash,generation) VALUES(1,?,?,?,?,1) ON CONFLICT(id) DO NOTHING').bind(viewer.salt,viewer.hash,admin.salt,admin.hash).run();if(r.meta.changes!==1)err(409,'初期設定は他の端末で完了しました。再ログインしてください。');return json(req,{token:await session('viewer',1,env),role:'viewer'})}
const MFA_TTL=300, MFA_ORIGIN=FRONTEND, MFA_RP='aien-ka.github.io';
// The isolated editor wrapper validates EDITOR_ORIGIN before passing requests here.
const mfaOrigin=env=>env.EDITOR_ORIGIN||MFA_ORIGIN, mfaRp=env=>env.EDITOR_ORIGIN?new URL(env.EDITOR_ORIGIN).hostname:MFA_RP;
const randomToken=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes){let out='',bits=0,val=0;for(const x of bytes){val=(val<<8)|x;bits+=8;while(bits>=5){out+=B32[(val>>>(bits-5))&31];bits-=5}}if(bits)out+=B32[(val<<(5-bits))&31];return out}
async function mfaKey(env){if(!/^[A-Za-z0-9_-]{43}$/.test(env.MFA_ENCRYPTION_KEY||''))err(503,'認証基盤の準備中です。');return crypto.subtle.importKey('raw',unb64(env.MFA_ENCRYPTION_KEY),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function sealSecret(bytes,env){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:txt.encode('works-admin-totp-v1')},await mfaKey(env),bytes);return b64(iv)+'.'+b64(cipher)}
async function openSecret(box,env){const [iv,ct]=String(box).split('.');return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:txt.encode('works-admin-totp-v1')},await mfaKey(env),unb64(ct)))}
async function totpAt(secret,step){const b=new Uint8Array(8);new DataView(b.buffer).setBigUint64(0,BigInt(step));const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-1'},false,['sign']);const h=new Uint8Array(await crypto.subtle.sign('HMAC',key,b)),off=h[h.length-1]&15;return String((new DataView(h.buffer).getUint32(off)&0x7fffffff)%1000000).padStart(6,'0')}
async function totpStep(box,code,env){if(typeof code!=='string'||!/^\d{6}$/.test(code))authFail();const secret=await openSecret(box,env),cur=Math.floor(now()/30);let matched=-1;for(const step of [cur-1,cur,cur+1])if(eq(await totpAt(secret,step),code))matched=step;if(matched<0)authFail();return matched}
async function issueMfa(auth,purpose,payload,env){const token=randomToken(),h=await tokenHash(token),t=now();await env.DB.prepare('DELETE FROM mfa_challenges WHERE expires_at<=?').bind(t).run();await env.DB.prepare('INSERT INTO mfa_challenges(token_hash,session_hash,generation,epoch,purpose,payload,expires_at) VALUES(?,?,?,?,?,?,?)').bind(h,auth.hash,auth.c.generation,auth.c.mfa_epoch,purpose,JSON.stringify(payload||{}),t+MFA_TTL).run();return token}
async function getMfa(auth,token,purpose,env){if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))authFail();const h=await tokenHash(token),row=await env.DB.prepare('SELECT * FROM mfa_challenges WHERE token_hash=?').bind(h).first();if(!row||row.session_hash!==auth.hash||row.generation!==auth.c.generation||row.epoch!==auth.c.mfa_epoch||row.purpose!==purpose||row.expires_at<=now())authFail();return {h,row,payload:JSON.parse(row.payload)}}
async function claimMfa(ch,env){const r=await env.DB.prepare('DELETE FROM mfa_challenges WHERE token_hash=? AND expires_at>?').bind(ch.h,now()).run();if(r.meta.changes!==1)authFail()}
function recoveryFormat(value){if(typeof value!=='string'||!/^([0-9a-f]{4}-){7}[0-9a-f]{4}$/i.test(value.trim()))authFail();return value.trim().replace(/-/g,'').toUpperCase()}
async function recoveryHash(value){return tokenHash('WORKS-RECOVERY-v1:'+recoveryFormat(value))}
async function recoverySet(){const codes=Array.from({length:8},()=>hex(crypto.getRandomValues(new Uint8Array(16))).toUpperCase().match(/.{4}/g).join('-'));return {codes,hashes:await Promise.all(codes.map(recoveryHash))}}
async function auditMfa(env,event){await env.DB.prepare('INSERT INTO security_events(event,created_at) VALUES(?,?)').bind(event,now()).run()}
async function mfaViewer(req,env){if(env.EDITOR_AUTH_MODE==='1'){await limit(req,env);await mfaKey(env);const passkey=new URL(req.url).pathname.startsWith('/api/passkey/login/');return editorAuthorized(req,env,[passkey?'passkey':'password']);}const a=await authorized(req,env);if(a.data.role!=='viewer')err(403,'閲覧セッションから認証してください。');await limit(req,env);await mfaKey(env);return a}
async function mfaAdmin(req,env,action){
 const a=await authorized(req,env,true);await limit(req,env);
 if(!a.c.mfa_secret)authFail();
 if(env.EDITOR_AUTH_MODE==='1'){if(action)await consumeActionGrant(req,env,a,action);return a}
 if(a.data.expires_at-SESSION_MAX<now()-MFA_TTL)err(403,'管理者として再ログインしてください。');return a;
}
const EDITOR_ACTIONS=new Set(['passkey-register','passkey-remove','recovery-rotate','logout-all']);
async function createActionGrant(req,env){
 const a=await authorized(req,env,true);await limit(req,env);const v=await body(req,4096);
 const viewer=v.action==='viewer-change';if(viewer)viewerConfig(env);
 const target=viewer?await viewerTargetHash(v.target):null;
 if(!viewer&&!EDITOR_ACTIONS.has(v.action)||typeof v.freshToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(v.freshToken))authFail();
 const fresh=await tokenHash(v.freshToken),t=now();if(fresh===a.hash)authFail();
 // A second full MFA login creates a different, recent admin session. Consume it only once.
 const used=await env.DB.prepare("DELETE FROM editor_sessions WHERE token_hash=? AND role='admin' AND mfa_verified=1 AND generation=? AND expires_at>? AND expires_at<=? AND expires_at-?>=? RETURNING token_hash").bind(fresh,a.c.generation,t,t+SESSION_MAX,SESSION_MAX,t-120).first();
 if(!used)authFail();
 const grant=randomToken();if(viewer){await env.DB.prepare('DELETE FROM viewer_action_grants WHERE expires_at<=? OR generation<>?').bind(t,a.c.generation).run();await env.DB.prepare('INSERT INTO viewer_action_grants(token_hash,session_hash,generation,target_hash,expires_at) VALUES(?,?,?,?,?)').bind(await tokenHash(grant),a.hash,a.c.generation,target,t+120).run();return json(req,{grant});}
 await env.DB.prepare('DELETE FROM editor_action_grants WHERE expires_at<=? OR generation<>?').bind(t,a.c.generation).run();
 await env.DB.prepare('INSERT INTO editor_action_grants(token_hash,session_hash,generation,action,expires_at) VALUES(?,?,?,?,?)').bind(await tokenHash(grant),a.hash,a.c.generation,v.action,t+120).run();return json(req,{grant});
}
async function consumeActionGrant(req,env,a,action){
 const grant=req.headers.get('X-Editor-Action-Grant')||'';if(!/^[A-Za-z0-9_-]{43}$/.test(grant))err(403,'この操作には再認証が必要です。');
 const row=await env.DB.prepare('DELETE FROM editor_action_grants WHERE token_hash=? AND session_hash=? AND generation=? AND action=? AND expires_at>? RETURNING token_hash').bind(await tokenHash(grant),a.hash,a.c.generation,action,now()).first();
 if(!row)err(403,'再認証が無効または期限切れです。');
}
async function editorViewers(req,env){
 const a=await authorized(req,env,true);viewerConfig(env);
 const client=viewerClient(env);
 if(req.method==='GET'){await viewerRate(env.DB,'read');return json(req,await client.read())}
 await viewerRate(env.DB,'write');
 const v=viewerTarget(await body(req,4096)),grant=req.headers.get('X-Editor-Action-Grant')||'';
 if(!/^[A-Za-z0-9_-]{43}$/.test(grant))err(403,'この操作には再認証が必要です。');
 const used=await env.DB.prepare('DELETE FROM viewer_action_grants WHERE token_hash=? AND session_hash=? AND generation=? AND target_hash=? AND expires_at>? RETURNING token_hash').bind(await tokenHash(grant),a.hash,a.c.generation,await viewerTargetHash(v),now()).first();
 if(!used)err(403,'再認証が無効、対象が異なる、または期限切れです。');
 const event='viewer_admin_1_'+v.operation;
 try{
  const result=await viewerLocked(env.DB,async check=>{
   await auditMfa(env,event+'_attempt');
   return client.change(v,async()=>{await check();await authorized(req,env,true)});
  });
  await auditMfa(env,event+'_confirmed');return json(req,result);
 }catch(e){try{await auditMfa(env,event+'_unconfirmed')}catch{}throw e}
}
async function editorSessions(req,env){
 const a=await authorized(req,env,true),t=now();
 const rows=(await env.DB.prepare("SELECT token_hash,expires_at,last_seen_at FROM editor_sessions WHERE role='admin' AND generation=? AND mfa_verified=1 AND expires_at>? AND last_seen_at>? ORDER BY last_seen_at DESC LIMIT 100").bind(a.c.generation,t,t-ADMIN_IDLE).all()).results;
 return json(req,{sessions:rows.map(x=>({current:x.token_hash===a.hash,createdAt:x.expires_at-SESSION_MAX,lastSeenAt:x.last_seen_at,expiresAt:x.expires_at}))});
}
async function editorLogoutAll(req,env){
 const a=await mfaAdmin(req,env,'logout-all');const changed=await env.DB.prepare('UPDATE credentials SET generation=generation+1 WHERE id=1 AND generation=? RETURNING id').bind(a.c.generation).first();if(!changed)authFail();await env.DB.prepare('DELETE FROM editor_sessions WHERE generation<=?').bind(a.c.generation).run();await env.DB.prepare('DELETE FROM editor_action_grants WHERE generation<=?').bind(a.c.generation).run();await auditMfa(env,'editor_logout_all');return json(req,{status:'ok'});
}
async function adminLogin(req,env){const a=await mfaViewer(req,env),v=await body(req,4096),p=pass(v.password);if(!await verifyAdminPassword(p,a.c,env))authFail();const mode=a.c.mfa_secret?'verify':'enroll';return json(req,{mode,challenge:await issueMfa(a,mode,{},env)})}
async function startMfaEnrollment(req,env){const a=await mfaViewer(req,env),v=await body(req,4096);const recovering=v.mode==='recovery';const ch=await getMfa(a,v.challenge,recovering?'verify':'enroll',env);let recovery=null;if(recovering){if(!a.c.mfa_secret)authFail();recovery=await recoveryHash(v.recoveryCode);const hashes=JSON.parse(a.c.mfa_recovery||'[]');if(!hashes.includes(recovery))authFail()}else{if(a.c.mfa_secret||typeof env.MFA_BOOTSTRAP_CODE!=='string'||env.MFA_BOOTSTRAP_CODE.length<32||!eq(v.activationCode,env.MFA_BOOTSTRAP_CODE))authFail()}await claimMfa(ch,env);const secret=crypto.getRandomValues(new Uint8Array(20)),box=await sealSecret(secret,env),setupKey=base32(secret);return json(req,{challenge:await issueMfa(a,'confirm',{box,recovery},env),setupKey,otpauth:'otpauth://totp/WORKS:Administrator?secret='+setupKey+'&issuer=WORKS&algorithm=SHA1&digits=6&period=30'})}
async function finishMfaEnrollment(req,env){const a=await mfaViewer(req,env),v=await body(req,4096),ch=await getMfa(a,v.challenge,'confirm',env);const step=await totpStep(ch.payload.box,v.code,env);if(ch.payload.recovery){if(!a.c.mfa_secret||!JSON.parse(a.c.mfa_recovery||'[]').includes(ch.payload.recovery))authFail()}else if(a.c.mfa_secret)authFail();await claimMfa(ch,env);const {codes,hashes}=await recoverySet();const r=await env.DB.prepare('UPDATE credentials SET mfa_secret=?,mfa_last_step=?,mfa_recovery=?,mfa_epoch=mfa_epoch+1,generation=generation+1 WHERE id=1 AND generation=? AND mfa_epoch=? AND COALESCE(mfa_recovery,\'\')=? RETURNING id').bind(ch.payload.box,step,JSON.stringify(hashes),a.c.generation,a.c.mfa_epoch,a.c.mfa_recovery||'').first();if(!r)authFail();const generation=a.c.generation+1;const viewerToken=env.EDITOR_AUTH_MODE==='1'?undefined:await session('viewer',generation,env),token=await session('admin',generation,env,true);return json(req,{viewerToken,token,role:'admin',recoveryCodes:codes})}
async function verifyMfa(req,env){const a=await mfaViewer(req,env),v=await body(req,4096),ch=await getMfa(a,v.challenge,'verify',env);if(!a.c.mfa_secret)authFail();const step=await totpStep(a.c.mfa_secret,v.code,env);await claimMfa(ch,env);const r=await env.DB.prepare('UPDATE credentials SET mfa_last_step=? WHERE id=1 AND generation=? AND mfa_epoch=? AND mfa_last_step<?').bind(step,a.c.generation,a.c.mfa_epoch,step).run();if(r.meta.changes!==1)authFail();await auditMfa(env,'mfa_totp_login');return json(req,{token:await session('admin',a.c.generation,env,true),role:'admin'})}
// Passkey verification is delegated to a pinned SimpleWebAuthn dependency.
// No permissive fallback: unavailable library or disabled configuration returns 503.
async function webauthn(env){if(env.PASSKEY_ENABLED!=='1')err(503,'パスキー機能は準備中です。認証アプリを使用してください。');try{return await import('@simplewebauthn/server')}catch{err(503,'パスキー認証の準備中です。')}}
async function currentKeys(a,env){const r=await env.DB.prepare('SELECT * FROM passkeys WHERE epoch=?').bind(a.c.mfa_epoch).all();return r.results||[]}
async function passkeyOptions(req,env,register){const a=register?await mfaAdmin(req,env,'passkey-register'):await mfaViewer(req,env);if(!a.c.mfa_secret)authFail();const lib=await webauthn(env),keys=await currentKeys(a,env);if(register&&keys.length>=5)err(400,'パスキーは5件まで登録できます。');if(!register&&!keys.length)err(404,'登録済みのパスキーがありません。');let options;if(register){options=await lib.generateRegistrationOptions({rpName:'WORKS',rpID:mfaRp(env),userName:'works-admin',userDisplayName:'WORKS 管理者',userID:txt.encode('works-admin-v1'),attestationType:'none',authenticatorSelection:{residentKey:'preferred',userVerification:'required'},supportedAlgorithmIDs:[-7,-257],excludeCredentials:keys.map(k=>({id:k.credential_id}))})}else{options=await lib.generateAuthenticationOptions({rpID:mfaRp(env),userVerification:'required',allowCredentials:keys.map(k=>({id:k.credential_id}))})}return json(req,{options,challenge:await issueMfa(a,register?'passkey-register':'passkey-login',{challenge:options.challenge},env)})}
async function passkeyVerify(req,env,register){const a=register?await mfaAdmin(req,env):await mfaViewer(req,env),lib=await webauthn(env),v=await body(req,32768),ch=await getMfa(a,v.challenge,register?'passkey-register':'passkey-login',env);await claimMfa(ch,env);const common={response:v.credential,expectedChallenge:ch.payload.challenge,expectedOrigin:mfaOrigin(env),expectedRPID:mfaRp(env),requireUserVerification:true};if(register){let result;try{result=await lib.verifyRegistrationResponse({...common,supportedAlgorithmIDs:[-7,-257]})}catch{authFail()}if(!result.verified||!result.registrationInfo?.credential)authFail();const k=result.registrationInfo.credential;const change=await env.DB.prepare('INSERT INTO passkeys(credential_id,public_key,counter,epoch,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM passkeys WHERE epoch=?)<5 AND EXISTS(SELECT 1 FROM credentials WHERE id=1 AND generation=? AND mfa_epoch=?) ON CONFLICT(credential_id) DO NOTHING RETURNING credential_id').bind(k.id,b64(k.publicKey),k.counter,a.c.mfa_epoch,now(),a.c.mfa_epoch,a.c.generation,a.c.mfa_epoch).first();if(!change)err(409,'パスキーを登録できませんでした。');return json(req,{verified:true})}
const k=await env.DB.prepare('SELECT * FROM passkeys WHERE credential_id=? AND epoch=?').bind(v.credential?.id||'',a.c.mfa_epoch).first();if(!k)authFail();let result;try{result=await lib.verifyAuthenticationResponse({...common,credential:{id:k.credential_id,publicKey:unb64(k.public_key),counter:k.counter}})}catch{authFail()}if(!result.verified||!result.authenticationInfo)authFail();const r=await env.DB.prepare('UPDATE passkeys SET counter=? WHERE credential_id=? AND epoch=? AND counter=? AND EXISTS(SELECT 1 FROM credentials WHERE id=1 AND generation=? AND mfa_epoch=?)').bind(result.authenticationInfo.newCounter,k.credential_id,k.epoch,k.counter,a.c.generation,a.c.mfa_epoch).run();if(r.meta.changes!==1)authFail();await auditMfa(env,'passkey_login');return json(req,{token:await session('admin',a.c.generation,env,true),role:'admin'})}


async function rotateRecovery(req,env){const a=await mfaAdmin(req,env,'recovery-rotate'),{codes,hashes}=await recoverySet();const r=await env.DB.prepare('UPDATE credentials SET mfa_recovery=? WHERE id=1 AND generation=? AND mfa_epoch=? AND mfa_recovery=? RETURNING id').bind(JSON.stringify(hashes),a.c.generation,a.c.mfa_epoch,a.c.mfa_recovery).first();if(!r)err(409,'回復コードが更新されました。再ログインしてください。');return json(req,{recoveryCodes:codes})}
async function listPasskeys(req,env){const a=await authorized(req,env,true);const keys=await currentKeys(a,env);return json(req,{keys:keys.map(k=>({id:k.credential_id,createdAt:k.created_at}))})}
async function removePasskey(req,env){const a=await mfaAdmin(req,env,'passkey-remove'),v=await body(req,4096);if(typeof v.id!=='string'||v.id.length<1||v.id.length>2048)err(400,'パスキーを確認してください。');const r=await env.DB.prepare('DELETE FROM passkeys WHERE credential_id=? AND epoch=? AND EXISTS(SELECT 1 FROM credentials WHERE id=1 AND generation=? AND mfa_epoch=?) RETURNING credential_id').bind(v.id,a.c.mfa_epoch,a.c.generation,a.c.mfa_epoch).first();if(!r)err(409,'認証情報が更新されたか、パスキーが見つかりません。再ログインしてください。');await env.DB.prepare('DELETE FROM sessions WHERE generation<?').bind(a.c.generation+1).run();return json(req,{status:'ok'})}

async function change(req,env){const {c}=await authorized(req,env,true);await limit(req,env);const v=await body(req,4096),p=pass(v.password),n=newPass(v.newPassword);if(!eq(await hashPassword(p,c.viewer_salt,env),c.viewer_hash))authFail();if(eq(n,p)||eq(n,env.BOOTSTRAP_PASSWORD)||await verifyAdminPassword(n,c,env))err(400,'初期・現在・管理者とは別のパスワードを設定してください。');const v2=await newCredential(n,env),r=await env.DB.prepare('UPDATE credentials SET viewer_salt=?,viewer_hash=?,generation=generation+1 WHERE id=1 AND generation=? RETURNING id').bind(v2.salt,v2.hash,c.generation).first();if(!r)err(409,'別の端末で変更されました。再ログインしてください。');return json(req,{token:await session('viewer',c.generation+1,env),role:'viewer'})}
async function catalog(env,publicOnly=false){if(publicOnly&&await splitCatalogSchema(env.DB))return workPublic(env.DB);const row=await env.DB.prepare('SELECT revision,payload FROM catalog WHERE id=1').first();return row?{revision:row.revision,works:JSON.parse(row.payload)}:{revision:0,works:env.EDITOR_ORIGIN?[]:samples}}
function imageIDs(w){return [w.thumb,...w.blocks.filter(b=>b.type==='image').map(b=>b.image)].map(i=>i?.asset).filter(Boolean)}
function string(v,max=1000){if(typeof v!=='string'||v.length>max)err(400,'入力内容が長すぎるか形式が異なります。');return v}
function image(v){if(!v||typeof v!=='object')err(400,'画像が未設定です。');if(uuid(v.asset))return {asset:v.asset};if(ARTS.includes(v.art)&&/^#[0-9a-f]{6}$/i.test(v.paper||''))return {art:v.art,paper:v.paper};err(400,'画像形式が正しくありません。')}
async function validateWorks(input,env){if(!Array.isArray(input)||input.length>200)err(400,'作品は200件まで登録できます。');const seen=new Set(),refs=new Map(),list=input.map(w=>{if(!w||!idOK(w.id)||seen.has(w.id))err(400,'作品IDが不正です。');seen.add(w.id);const title=string(w.title,250).trim(),client=string(w.client||'',250);if(!title)err(400,'作品名を入力してください。');if(!Array.isArray(w.tags)||!w.tags.length||w.tags.some(t=>!TAGS.includes(t)))err(400,'カテゴリーが正しくありません。');if(!['published','draft'].includes(w.status))err(400,'公開状態が正しくありません。');const thumb=image(w.thumb);if(thumb.asset)refs.set(thumb.asset,true);if(!Array.isArray(w.blocks)||w.blocks.length>100)err(400,'ブロックは100件までです。');const blocks=w.blocks.map(b=>{if(['h1','h2','h3','p'].includes(b.type))return {type:b.type,text:string(b.text||'',b.type==='p'?30000:500)};if(b.type==='image'){if(!b.image)return {type:'image',image:null,alt:string(b.alt||'',500),width:b.width==='half'?'half':'full',align:['left','center','right'].includes(b.align)?b.align:'left'};const im=image(b.image);if(im.asset&&!refs.has(im.asset))refs.set(im.asset,false);return {type:'image',image:im,alt:string(b.alt||'',500),width:b.width==='half'?'half':'full',align:['left','center','right'].includes(b.align)?b.align:'left'}}if(b.type==='link'){let url=string(b.url||'',2048);if(url&&!/^https?:\/\//i.test(url))err(400,'リンクは http または https のURLを指定してください。');return {type:'link',url,text:string(b.text||'',500)}}err(400,'ブロック形式が正しくありません。')});return {id:w.id,title,client,tags:[...new Set(w.tags)],status:w.status,thumb,blocks}});if(refs.size>1000)err(400,'画像数の上限に達しました。');const entries=[...refs];for(let i=0;i<entries.length;i+=70){const batch=entries.slice(i,i+70),values=await env.DB.batch(batch.map(([id])=>env.DB.prepare('SELECT width,height FROM assets WHERE id=?').bind(id)));for(let j=0;j<batch.length;j++){const row=values[j]?.results?.[0];if(!row)err(400,'登録されていない画像があります。');if(batch[j][1]&&Math.abs(row.width/row.height/(210/297)-1)>.01)err(400,'一覧画像はA4縦比率のみです。')}}return list}
async function saveCatalog(req,env){await authorized(req,env,true);const v=await body(req,900000);if(env.EDITOR_AUTH_MODE==='1')return json(req,await workChange(env.DB,v,items=>validateWorks(items,env)));if(await splitCatalogSchema(env.DB))err(409,'作品管理は専用編集サイトから行ってください。');if(!Number.isInteger(v.revision)||v.revision<0)err(400,'データのリビジョンが不正です。');const works=await validateWorks(v.works,env),payload=JSON.stringify(works);if(txt.encode(payload).length>800000)err(413,'作品情報が大きすぎます。');const result=v.revision===0?await env.DB.prepare('INSERT INTO catalog(id,revision,payload) VALUES(1,1,?) ON CONFLICT(id) DO NOTHING').bind(payload).run():await env.DB.prepare('UPDATE catalog SET revision=revision+1,payload=? WHERE id=1 AND revision=?').bind(payload,v.revision).run();if(result.meta.changes!==1)err(409,'他の端末で作品が更新されました。一覧を再読み込みしてください。');return json(req,{revision:v.revision+1})}
function dimensions(buf,mime){const b=new Uint8Array(buf),d=new DataView(buf),ascii=(p,n)=>String.fromCharCode(...b.slice(p,p+n));try{if(mime==='image/png'&&b.length>=24&&b[0]===137&&ascii(1,3)==='PNG'&&ascii(12,4)==='IHDR')return [d.getUint32(16),d.getUint32(20)];if(mime==='image/gif'&&/^GIF8[79]a$/.test(ascii(0,6)))return [d.getUint16(6,true),d.getUint16(8,true)];if(mime==='image/webp'&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'){const chunk=ascii(12,4);if(chunk==='VP8X')return [1+b[24]+(b[25]<<8)+(b[26]<<16),1+b[27]+(b[28]<<8)+(b[29]<<16)];if(chunk==='VP8 '&&b[23]===157&&b[24]===1&&b[25]===42)return [d.getUint16(26,true)&16383,d.getUint16(28,true)&16383];if(chunk==='VP8L'&&b[20]===47){const data=d.getUint32(21,true);return [(data&16383)+1,((data>>14)&16383)+1]}}if(mime==='image/jpeg'&&b[0]===255&&b[1]===216){let i=2;while(i+8<b.length){if(b[i++]!==255)break;while(b[i]===255)i++;const marker=b[i++];if(marker===218||marker===217)break;if(marker===1||(marker>=208&&marker<=215))continue;const size=d.getUint16(i);if(size<2||i+size>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return [d.getUint16(i+5),d.getUint16(i+3)];i+=size}}}catch{}return null}
// Reject clearly truncated containers, without pretending to fully decode image pixels.
// A real hardened decoder and decompression-bomb tests are a separate release gate.
function validContainer(buf,mime){const b=new Uint8Array(buf),d=new DataView(buf),ascii=(p,n)=>String.fromCharCode(...b.slice(p,p+n));
 if(mime==='image/png'){if(b.length<45||ascii(1,3)!=='PNG'||b[0]!==137||b[4]!==13||b[5]!==10||b[6]!==26||b[7]!==10)return false;let i=8,first=true,idat=false;while(i+12<=b.length){const len=d.getUint32(i),type=ascii(i+4,4);if(len>b.length-i-12)return false;if(first&&(type!=='IHDR'||len!==13))return false;first=false;if(type==='IDAT'&&len>0)idat=true;i+=12+len;if(type==='IEND')return len===0&&idat&&i===b.length}return false}
 if(mime==='image/webp'){if(b.length<20||ascii(0,4)!=='RIFF'||ascii(8,4)!=='WEBP'||d.getUint32(4,true)!==b.length-8)return false;let i=12,image=false;while(i+8<=b.length){const type=ascii(i,4),len=d.getUint32(i+4,true);if(len>b.length-i-8)return false;if(['VP8 ','VP8L','ANMF'].includes(type)&&len>0)image=true;i+=8+len+(len%2)}return i===b.length&&image}
 if(mime==='image/jpeg')return b.length>=20&&b[0]===255&&b[1]===216&&b[b.length-2]===255&&b[b.length-1]===217;
 if(mime==='image/gif')return b.length>=14&&/^GIF8[79]a$/.test(ascii(0,6))&&b[b.length-1]===59;
 return false;
}
async function upload(req,env,url){await authorized(req,env,true);const mime=req.headers.get('Content-Type')?.split(';')[0];if(!['image/jpeg','image/png','image/webp','image/gif'].includes(mime))err(415,'画像形式が対応していません。');const limit=8*1024*1024;const buf=await boundedBody(req,limit,'画像は8MB以下にしてください。');if(!validContainer(buf,mime))err(400,'画像データが破損しているか形式が正しくありません。');const dims=dimensions(buf,mime);if(!dims||dims.some(n=>!n||n>20000)||dims[0]*dims[1]>50000000)err(400,'画像の形式・解像度を確認してください。');if(!await validateImageStructure(buf,mime,...dims))err(400,'画像の構造、展開サイズ、フレーム数を確認してください。');if(url.searchParams.get('a4')==='1'&&Math.abs(dims[0]/dims[1]/(210/297)-1)>.01)err(400,'一覧画像はA4縦比率で登録してください。');const id=crypto.randomUUID();await env.BUCKET.put(id,buf,{httpMetadata:{contentType:mime}});try{await env.DB.prepare('INSERT INTO assets(id,mime,width,height,created_at) VALUES(?,?,?,?,?)').bind(id,mime,dims[0],dims[1],now()).run()}catch(e){await env.BUCKET.delete(id);throw e}return json(req,{asset:id})}
async function asset(req,env,id){const {data}=await authorized(req,env);if(!uuid(id))err(404,'画像が見つかりません。');if(data.role!=='admin'){const {works}=await catalog(env,true);if(!works.some(w=>w.status==='published'&&imageIDs(w).includes(id)))err(404,'画像が見つかりません。')}const obj=await env.BUCKET.get(id);if(!obj)err(404,'画像が見つかりません。');return new Response(obj.body,{headers:{...headers(req),'Content-Type':obj.httpMetadata?.contentType||'application/octet-stream','Content-Security-Policy':"default-src 'none'; sandbox"}})}


/* Dedicated editor credentials: the pending grant is never an authorized admin session.
   No viewer password/token is issued by these routes. Legacy sessions remain separate. */
async function editorSession(role,generation,env,mfaVerified=false){
 if(!['admin','password','passkey'].includes(role)||(role==='admin')!==mfaVerified)authFail();
 const token=randomToken(),hash=await tokenHash(token),t=now(),ttl=role==='admin'?SESSION_MAX:MFA_TTL;
 await env.DB.prepare('DELETE FROM editor_sessions WHERE expires_at<=? OR generation<?').bind(t,generation).run();
 await env.DB.prepare('INSERT INTO editor_sessions(token_hash,role,generation,expires_at,last_seen_at,mfa_verified) VALUES(?,?,?,?,?,?)').bind(hash,role,generation,t+ttl,t,mfaVerified?1:0).run();
 return token;
}
async function editorAuthorized(req,env,roles){
 const token=(req.headers.get('Authorization')||'').match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];if(!token)authFail();
 const hash=await tokenHash(token),t=now(),c=await getCred(env);if(!c)authFail();
 const row=await env.DB.prepare('SELECT * FROM editor_sessions WHERE token_hash=?').bind(hash).first();
 if(!row||!roles.includes(row.role)||row.generation!==c.generation||row.expires_at<=t||row.role==='admin'&&(!row.mfa_verified||!c.mfa_secret||row.last_seen_at<=t-ADMIN_IDLE))authFail();
 if(row.role==='admin'){const r=await env.DB.prepare('UPDATE editor_sessions SET last_seen_at=? WHERE token_hash=? AND generation=? AND expires_at>? AND last_seen_at>?').bind(t,hash,c.generation,t,t-ADMIN_IDLE).run();if(r.meta.changes!==1)authFail()}
 return {data:row,c,hash};
}
async function editorPassword(req,env,setupMode=false){
 await limit(req,env);await mfaKey(env);
 const v=await body(req,4096),email=String(v.email||'').trim().toLowerCase(),expected=String(env.EDITOR_ADMIN_EMAIL||'').trim().toLowerCase();
 if(!expected||!eq(email,expected))authFail();
 let c=await getCred(env);
 if(setupMode){
  if(c)err(409,'初回設定は完了しています。');
  if(typeof env.BOOTSTRAP_PASSWORD!=='string'||env.BOOTSTRAP_PASSWORD.length<32||!eq(v.activationCode,env.BOOTSTRAP_PASSWORD))authFail();
  const password=newPass(v.password);if(eq(password,env.BOOTSTRAP_PASSWORD)||eq(password,env.MFA_BOOTSTRAP_CODE))authFail();
  const admin=await newAdminCredential(password,env),unused=await newCredential(randomToken(),env);
  const r=await env.DB.prepare('INSERT INTO credentials(id,viewer_salt,viewer_hash,admin_salt,admin_hash,generation) VALUES(1,?,?,?,?,1) ON CONFLICT(id) DO NOTHING').bind(unused.salt,unused.hash,admin.salt,admin.hash).run();if(r.meta.changes!==1)err(409,'初回設定は完了しています。');
  c=await getCred(env);
 }else{
  if(!c||!await verifyAdminPassword(pass(v.password),c,env))authFail();
  if(!c.admin_hash.startsWith(ADMIN_KDF_PREFIX)){const upgraded=await newAdminCredential(v.password,env);const row=await env.DB.prepare('UPDATE credentials SET admin_salt=?,admin_hash=? WHERE id=1 AND generation=? AND admin_hash=? RETURNING id').bind(upgraded.salt,upgraded.hash,c.generation,c.admin_hash).first();if(!row)err(409,'認証情報が更新されました。再ログインしてください。');c=await getCred(env)}
 }
 const pending=await editorSession('password',c.generation,env),hash=await tokenHash(pending),mode=c.mfa_secret?'verify':'enroll';
 return json(req,{pending,mode,challenge:await issueMfa({hash,c},mode,{},env)});
}
async function editorPasskeyStart(req,env){
 await limit(req,env);await mfaKey(env);
 const c=await getCred(env);if(!c?.mfa_secret)authFail();
 const pending=await editorSession('passkey',c.generation,env);
 const headers=new Headers(req.headers);headers.set('Authorization','Bearer '+pending);
 const response=await passkeyOptions(new Request(new URL('/api/passkey/login/options',req.url),{method:'POST',headers}),env,false);
 return json(req,{...await response.json(),pending});
}

const SECURITY_NOTIFICATION_LABELS=Object.freeze({mfa_enrolled:'認証アプリの初回登録',mfa_recovered:'管理者認証の復旧',recovery_codes_rotated:'回復コードの再発行',passkey_enrolled:'パスキーの登録',passkey_removed:'パスキーの削除',viewer_password_changed:'閲覧パスワードの変更'});
const SECURITY_FAILURE_ROUTES=Object.freeze({'/api/editor/login':'admin_password','/api/editor/setup':'setup','/api/editor/passkey/start':'passkey_login_options','/api/login':'viewer_login','/api/setup':'setup','/api/admin':'admin_password','/api/mfa/enroll/start':'mfa_enroll_start','/api/mfa/enroll/finish':'mfa_enroll_finish','/api/mfa/verify':'mfa_totp','/api/passkey/register/options':'passkey_register_options','/api/passkey/register/verify':'passkey_register','/api/passkey/login/options':'passkey_login_options','/api/passkey/login/verify':'passkey_login','/api/passkey/remove':'passkey_remove','/api/mfa/recovery/rotate':'recovery_rotate','/api/change':'password_change'});
const SECURITY_NOTIFY_ROUTES=new Set(['/api/mfa/enroll/finish','/api/passkey/register/verify','/api/passkey/remove','/api/mfa/recovery/rotate','/api/change']);
async function auditAuthFailure(env,path,status){
 const name=SECURITY_FAILURE_ROUTES[path];if(!name||![401,403,429].includes(status)||!env.DB)return;
 const event=name+(status===429?'_throttled':'_denied'),bucket=Math.floor(now()/60)*60;
 try{await env.DB.prepare('INSERT INTO security_auth_failures(event,minute_bucket) VALUES(?,?) ON CONFLICT(event,minute_bucket) DO UPDATE SET occurrences=occurrences+1').bind(event,bucket).run()}catch{console.error('Security failure audit unavailable')}
}
function notificationConfig(env){
 const addr=v=>typeof v==='string'&&v.length<=254&&/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(v);
 const to=[env.SECURITY_NOTIFY_EMAIL_1,env.SECURITY_NOTIFY_EMAIL_2],from=env.SECURITY_NOTIFY_FROM;
 if(!env.SECURITY_EMAIL?.send||!addr(from)||!to.every(addr)||to[0].toLowerCase()===to[1].toLowerCase())return null;
 return {to,from};
}
async function drainSecurityNotifications(env){
 const config=notificationConfig(env);if(!config||!env.DB)return;
 const t=now(),rows=(await env.DB.prepare('SELECT n.event_id,n.recipient_slot,n.attempts,e.event,e.created_at FROM security_notification_outbox n JOIN security_events e ON e.id=n.event_id WHERE n.delivered_at IS NULL AND n.next_attempt_at<=? AND n.lease_until<=? ORDER BY n.event_id,n.recipient_slot LIMIT 12').bind(t,t).all()).results||[];
 for(const row of rows){
  const label=SECURITY_NOTIFICATION_LABELS[row.event];if(!label)continue;
  const claim=randomToken(),claimTime=now(),lease=claimTime+300;
  const updated=await env.DB.prepare('UPDATE security_notification_outbox SET claim_id=?,lease_until=?,attempts=attempts+1 WHERE event_id=? AND recipient_slot=? AND delivered_at IS NULL AND next_attempt_at<=? AND lease_until<=?').bind(claim,lease,row.event_id,row.recipient_slot,claimTime,claimTime).run();
  if(updated.meta.changes!==1)continue;
  try{
   const date=new Date(row.created_at*1000).toISOString();
   const result=await env.SECURITY_EMAIL.send({to:config.to[row.recipient_slot-1],from:config.from,subject:'[WORKS] セキュリティ通知：'+label,text:'WORKSで次のセキュリティ操作が記録されました。\n\n操作：'+label+'\n時刻 (UTC)：'+date+'\n通知番号：'+row.event_id+'\n\nこの操作に心当たりがない場合は、既知の管理手段から管理者アカウントの保護と認証情報の確認を行ってください。パスワードや回復コードをメールで返信しないでください。'});
   if(!result||typeof result.messageId!=='string'||!result.messageId)throw Error('delivery not accepted');
   await env.DB.prepare('UPDATE security_notification_outbox SET delivered_at=?,lease_until=0,claim_id=NULL WHERE event_id=? AND recipient_slot=? AND claim_id=?').bind(now(),row.event_id,row.recipient_slot,claim).run();
  }catch{
   const delay=Math.min(3600,30*2**Math.min(row.attempts,7));
   await env.DB.prepare('UPDATE security_notification_outbox SET next_attempt_at=?,lease_until=0,claim_id=NULL WHERE event_id=? AND recipient_slot=? AND claim_id=? AND delivered_at IS NULL').bind(now()+delay,row.event_id,row.recipient_slot,claim).run();
  }
 }
}
async function maintainSecurityRecords(env){
 if(!env.DB)return;
 if(env.EDITOR_AUTH_MODE==='1'&&env.VIEWER_MANAGEMENT_ENABLED==='1')await env.DB.prepare('DELETE FROM viewer_action_grants WHERE expires_at<=?').bind(now()).run();
 if(env.EDITOR_AUTH_MODE==='1'){await env.DB.prepare('DELETE FROM editor_action_grants WHERE expires_at<=?').bind(now()).run();await env.DB.prepare('DELETE FROM editor_sessions WHERE expires_at<=?').bind(now()).run()}
 const cutoff=now()-90*86400;
 await env.DB.prepare('DELETE FROM security_auth_failures WHERE minute_bucket<?').bind(cutoff).run();
 await env.DB.prepare('DELETE FROM security_notification_outbox WHERE delivered_at IS NOT NULL AND delivered_at<?').bind(cutoff).run();
 await env.DB.prepare('DELETE FROM security_events WHERE created_at<? AND NOT EXISTS(SELECT 1 FROM security_notification_outbox n WHERE n.event_id=security_events.id)').bind(cutoff).run();
}
async function safeDrain(env){try{await drainSecurityNotifications(env)}catch{console.error('Security notification processing unavailable')}}

export default {async scheduled(controller,env){await safeDrain(env);try{await maintainSecurityRecords(env)}catch{console.error('Security record maintenance unavailable')}},async fetch(req,env,ctx){try{const url=new URL(req.url);if(req.headers.get('Origin')&&req.headers.get('Origin')!==FRONTEND&&req.headers.get('Origin')!==url.origin)err(403,'許可されていないアクセス元です。');if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headers(req)});if(url.pathname==='/'&&req.method==='GET')return new Response(null,{status:302,headers:{...headers(req),Location:ENTRY}});if(!env.DB||!env.BUCKET||!env.BOOTSTRAP_PASSWORD||!env.PASSWORD_PEPPER||!env.SESSION_SECRET)err(503,'認証サーバーの準備中です。');const path=url.pathname,method=req.method;if(env.EDITOR_AUTH_MODE==='1'&&path==='/api/editor/viewers'&&['GET','POST'].includes(method))return await editorViewers(req,env);if(env.EDITOR_AUTH_MODE==='1'&&path==='/api/backup'&&['GET','PUT'].includes(method)){await authorized(req,env,true);return json(req,method==='GET'?await backupManifest(env.DB):await restoreBackup(env.DB,await body(req,3000000),items=>validateWorks(items,env)))}if(env.EDITOR_AUTH_MODE==='1'&&path==='/api/work-recovery'&&['GET','PUT'].includes(method)){await authorized(req,env,true);return json(req,method==='PUT'?await workRecoveryChange(env.DB,await body(req,900000),items=>validateWorks(items,env)):url.searchParams.has('slot')?await workRecoveryRead(env.DB,url.searchParams.get('slot')):await workRecoveryList(env.DB))}if(env.EDITOR_AUTH_MODE==='1'&&['/api/cms/history','/api/media','/api/cms/recovery'].includes(path)){await authorized(req,env,true);if(path==='/api/cms/history'&&method==='GET')return json(req,await historyList(env.DB,url));if(path==='/api/media'&&['GET','PUT'].includes(method))return json(req,method==='GET'?await mediaList(env.DB,url):await mediaChange(env.DB,await body(req,5000)));if(path==='/api/cms/recovery'&&['GET','PUT'].includes(method))return json(req,method==='PUT'?await recoveryChange(env.DB,await body(req,900000)):url.searchParams.has('slot')?await recoveryRead(env.DB,url.searchParams.get('slot')):await recoveryList(env.DB));err(404,'ページがありません。')} if(env.EDITOR_AUTH_MODE==='1'&&path==='/api/editor/handbook'&&method==='GET'){await authorized(req,env,true);return json(req,EDITOR_HANDBOOK)}if(env.EDITOR_AUTH_MODE==='1'&&path==='/api/cms'&&['GET','PUT'].includes(method)){await authorized(req,env,true);return json(req,method==='GET'?await cmsState(env.DB):await cmsChange(env.DB,await body(req,900000)))}if(env.EDITOR_AUTH_MODE==='1'&&method==='POST'){if(path==='/api/editor/login')return await editorPassword(req,env);if(path==='/api/editor/setup')return await editorPassword(req,env,true);if(path==='/api/editor/passkey/start')return await editorPasskeyStart(req,env);if(path==='/api/editor/reauth')return await createActionGrant(req,env);if(path==='/api/editor/logout-all')return await editorLogoutAll(req,env)}if(env.EDITOR_AUTH_MODE==='1'&&path==='/api/editor/sessions'&&method==='GET')return await editorSessions(req,env);if(path==='/api/health'&&method==='GET'){await env.DB.prepare('SELECT id FROM credentials WHERE id=1').first();await env.DB.prepare('SELECT revision FROM catalog WHERE id=1').first();await env.DB.prepare('SELECT token_hash FROM sessions LIMIT 1').first();await env.DB.prepare('SELECT token_hash FROM mfa_challenges LIMIT 1').first();await env.DB.prepare('SELECT event_id FROM security_notification_outbox LIMIT 1').first();return json(req,{status:'ok'})}if(path==='/api/login'&&method==='POST')return await login(req,env);if(path==='/api/setup'&&method==='POST')return await setup(req,env);if(path==='/api/logout'&&method==='POST')return await logout(req,env);if(path==='/api/admin'&&method==='POST')return await adminLogin(req,env);if(path==='/api/mfa/enroll/start'&&method==='POST')return await startMfaEnrollment(req,env);if(path==='/api/mfa/enroll/finish'&&method==='POST')return await finishMfaEnrollment(req,env);if(path==='/api/mfa/verify'&&method==='POST')return await verifyMfa(req,env);if(path==='/api/passkey/register/options'&&method==='POST')return await passkeyOptions(req,env,true);if(path==='/api/passkey/register/verify'&&method==='POST')return await passkeyVerify(req,env,true);if(path==='/api/passkey/login/options'&&method==='POST')return await passkeyOptions(req,env,false);if(path==='/api/passkey/login/verify'&&method==='POST')return await passkeyVerify(req,env,false);if(path==='/api/mfa/recovery/rotate'&&method==='POST')return await rotateRecovery(req,env);if(path==='/api/passkey/list'&&method==='GET')return await listPasskeys(req,env);if(path==='/api/passkey/remove'&&method==='POST')return await removePasskey(req,env);if(path==='/api/change'&&method==='POST')return await change(req,env);if(path==='/api/catalog'&&method==='GET'){const {data}=await authorized(req,env);if(env.EDITOR_AUTH_MODE==='1'){if(data.role!=='admin')err(403,'管理者権限が必要です。');return json(req,{...await workState(env.DB),role:'admin'})}const cat=await catalog(env,data.role!=='admin');return json(req,{revision:cat.revision,role:data.role,works:data.role==='admin'?cat.works:cat.works.filter(w=>w.status==='published')})}if(path==='/api/catalog'&&method==='PUT')return await saveCatalog(req,env);if(path==='/api/upload'&&method==='POST')return await upload(req,env,url);if(path.startsWith('/api/assets/')&&method==='GET')return await asset(req,env,path.slice('/api/assets/'.length));err(404,'見つかりません。')}catch(e){if(e.status){if(req.method==='POST')await auditAuthFailure(env,new URL(req.url).pathname,e.status);return json(req,{error:e.message},e.status)}console.error('Portfolio API failure');return json(req,{error:'サーバーエラーが発生しました。'},500)}finally{if(ctx?.waitUntil&&req.method==='POST'&&SECURITY_NOTIFY_ROUTES.has(new URL(req.url).pathname)&&notificationConfig(env))ctx.waitUntil(safeDrain(env))}}};
