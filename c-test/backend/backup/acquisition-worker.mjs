// Opt-in, temporary read-only acquisition wrapper. Never add to the public entry by default.
import {timingSafeEqual} from 'node:crypto';
const PATH='/__works_backup/v1/read',MAX_BODY=4096,MAX_OBJECT=8*1024*1024,MAX_JSON=8*1024*1024;
const TABLES=Object.freeze({credentials:'id',catalog:'id',login_attempts:'subject',assets:'id',sessions:'token_hash',mfa_challenges:'token_hash',passkeys:'credential_id',security_events:'id',security_notification_outbox:'event_id,recipient_slot',security_auth_failures:'event,minute_bucket'});
const txt=new TextEncoder(),dec=new TextDecoder(),clock=()=>Math.floor(Date.now()/1000);
const headers={'Cache-Control':'no-store, private, max-age=0','Pragma':'no-cache','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox"};
const response=(status)=>new Response(null,{status,headers});
const b64key=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='),x=>x.charCodeAt(0));
const hexBytes=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async b=>crypto.subtle.digest('SHA-256',b);
function available(env,now){
 const start=Number(env.BACKUP_FREEZE_AT),end=Number(env.BACKUP_EXPIRES_AT);
 return env.BACKUP_MODE==='1'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(env.BACKUP_RUN_ID||'')&&/^[0-9a-f]{64}$/.test(env.BACKUP_ACCESS_TOKEN_HASH||'')&&/^[A-Za-z0-9_-]{43}$/.test(env.BACKUP_TRANSPORT_KEY||'')&&Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&end>start&&end-start<=3600&&now>=start+60&&now<end;
}
async function permitted(req,env){
 if(req.method!=='POST'||req.headers.has('Origin')||req.headers.get('X-WORKS-Backup-Run')!==env.BACKUP_RUN_ID||req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return false;
 const auth=req.headers.get('Authorization')||'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))return false;
 return timingSafeEqual(new Uint8Array(await sha(txt.encode(auth.slice(7)))),hexBytes(env.BACKUP_ACCESS_TOKEN_HASH));
}
function json(x){const data=txt.encode(JSON.stringify(x));if(data.length>MAX_JSON)throw Error('response too large');return data}
function exact(o,fields){return Object.keys(o).sort().join(',')===[...fields].sort().join(',')}
const q=(db,sql,...args)=>db.prepare(sql).bind(...args).all();
async function read(env,p){
 switch(p.op){
 case 'inventory':if(!exact(p,['id','op']))break;return json(await q(env.DB,"SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"));
 case 'sequence':if(!exact(p,['id','op']))break;return json(await q(env.DB,"SELECT seq FROM sqlite_sequence WHERE name='security_events'"));
 case 'rows':{
  if(!exact(p,['id','op','table','offset'])||typeof p.table!=='string'||!Object.hasOwn(TABLES,p.table)||!Number.isSafeInteger(p.offset)||p.offset<0||p.offset>10000000||p.offset%100!==0)break;
  return json(await q(env.DB,'SELECT * FROM '+p.table+' ORDER BY '+TABLES[p.table]+' LIMIT 100 OFFSET ?',p.offset));
 }
 case 'list':{
  if(!exact(p,['id','op','cursor'])||!(p.cursor===null||typeof p.cursor==='string'&&p.cursor.length<=2048))break;
  const page=await env.BUCKET.list({limit:100,...(p.cursor?{cursor:p.cursor}:{})});
  return json({objects:page.objects.map(x=>({key:x.key,size:x.size,etag:x.etag})),truncated:page.truncated,cursor:page.cursor||null});
 }
 case 'object':{
  if(!exact(p,['id','op','key'])||typeof p.key!=='string'||!p.key.length||txt.encode(p.key).length>1024)break;
  const obj=await env.BUCKET.get(p.key);if(!obj)return new Uint8Array(4);
  if(!Number.isSafeInteger(obj.size)||obj.size<0||obj.size>MAX_OBJECT)throw Error('object too large');
  const data=new Uint8Array(await obj.arrayBuffer());if(data.length!==obj.size)throw Error('object size mismatch');
  const meta=json({size:obj.size,etag:obj.etag,httpMetadata:obj.httpMetadata||{},customMetadata:obj.customMetadata||{}});if(meta.byteLength>64*1024)throw Error('metadata too large');
  const packed=new Uint8Array(4+meta.length+data.length);new DataView(packed.buffer).setUint32(0,meta.length);packed.set(meta,4);packed.set(data,4+meta.length);return packed;
 }
 }
 throw Object.assign(Error('Unsupported backup operation'),{bad:true});
}
async function handle(req,env){
 const now=clock();if(!available(env,now)||!await permitted(req,env))return response(404);
 if(Number(req.headers.get('Content-Length')||0)>MAX_BODY)return response(413);
 // Stream with a hard cap instead of buffering arbitrary attacker-controlled input.
 const reader=req.body?.getReader();if(!reader)return response(400);let bufs=[],total=0;
 while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY){await reader.cancel();return response(413)}bufs.push(value)}
 const raw=new Uint8Array(total);let offset=0;for(const b of bufs){raw.set(b,offset);offset+=b.length}let p;
 try{p=JSON.parse(dec.decode(raw));if(!p||typeof p!=='object'||Array.isArray(p)||!/^[A-Za-z0-9_-]{22}$/.test(p.id||''))return response(400)}catch{return response(400)}
 try{
  const body=await read(env,p);if(!available(env,clock()))return response(404);
  const iv=crypto.getRandomValues(new Uint8Array(12)),key=await crypto.subtle.importKey('raw',b64key(env.BACKUP_TRANSPORT_KEY),'AES-GCM',false,['encrypt']);
  const aad=txt.encode('works-acquire-v1|'+env.BACKUP_RUN_ID+'|'+p.id+'|'+hex(await sha(raw)));
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,body));
  const result=new Uint8Array(12+encrypted.length);result.set(iv);result.set(encrypted,12);
  // Audit only non-sensitive run identifier, allowlisted operation, and time.
  console.info('WORKS_BACKUP_READ',env.BACKUP_RUN_ID,p.op,clock());
  return new Response(result,{status:200,headers:{...headers,'Content-Type':'application/octet-stream'}});
 }catch(e){if(e?.bad)return response(400);console.error('WORKS_BACKUP_READ_FAILED');return response(503)}
}
export function wrapMaintenance(base){
 return {
  async fetch(req,env,ctx){
   const url=new URL(req.url);
   if(url.pathname===PATH){if(env.BACKUP_MODE!=='1'||url.search)return response(404);try{return await handle(req,env)}catch{console.error('WORKS_BACKUP_REQUEST_FAILED');return response(503)}}
   if(env.BACKUP_MODE==='1')return new Response('メンテナンス中です。時間を置いて再度お試しください。',{status:503,headers:{...headers,'Content-Type':'text/plain; charset=utf-8','Retry-After':'300'}});
   return base.fetch(req,env,ctx);
  },
  async scheduled(controller,env,ctx){if(env.BACKUP_MODE==='1')return;if(typeof base.scheduled==='function')return base.scheduled(controller,env,ctx)}
 };
}
