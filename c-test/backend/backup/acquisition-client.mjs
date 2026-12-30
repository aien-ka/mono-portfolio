import {createDecipheriv,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {createBackup} from './backup.mjs';
const PATH='/__works_backup/v1/read',MAX_WIRE=8*1024*1024+64*1024+32;
const TABLES=Object.freeze({credentials:'id',catalog:'id',login_attempts:'subject',assets:'id',sessions:'token_hash',mfa_challenges:'token_hash',passkeys:'credential_id',security_events:'id',security_notification_outbox:'event_id,recipient_slot',security_auth_failures:'event,minute_bucket'});
const assert=(v,m)=>{if(!v)throw Error(m)};
const hash=b=>createHash('sha256').update(b).digest('hex');
export function createAcquisitionBindings({origin,runId,token,transportKey,fetchImpl=fetch}){
 const url=new URL(origin);
 assert(url.protocol==='https:'&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash,'HTTPS origin required');
 assert(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(runId),'Invalid run');
 assert(typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token),'Invalid access token');
 assert(Buffer.isBuffer(transportKey)&&transportKey.length===32,'Invalid transport key');
 async function read(op,fields={},binary=false){
  const id=randomBytes(16).toString('base64url'),raw=Buffer.from(JSON.stringify({id,op,...fields}));
  const response=await fetchImpl(url.origin+PATH,{method:'POST',headers:{Authorization:'Bearer '+token,'X-WORKS-Backup-Run':runId,'Content-Type':'application/json'},body:raw,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000)});
  assert(response.status===200&&response.headers.get('Content-Type')==='application/octet-stream'&&!response.redirected,'Backup read denied or failed');
  const reader=response.body?.getReader();assert(reader,'Missing response');
  const chunks=[];let size=0;
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>MAX_WIRE){await reader.cancel();throw Error('Response limit exceeded')}chunks.push(Buffer.from(value))}
  const wire=Buffer.concat(chunks);assert(wire.length>=28,'Truncated encrypted response');
  const decipher=createDecipheriv('aes-256-gcm',transportKey,wire.subarray(0,12));
  decipher.setAAD(Buffer.from('works-acquire-v1|'+runId+'|'+id+'|'+hash(raw)));decipher.setAuthTag(wire.subarray(-16));
  const body=Buffer.concat([decipher.update(wire.subarray(12,-16)),decipher.final()]);
  if(!binary)return JSON.parse(body.toString('utf8'));
  assert(body.length>=4,'Invalid object frame');const n=body.readUInt32BE(0);
  if(n===0){assert(body.length===4,'Invalid missing object frame');return null}
  assert(n<=65536&&body.length>=4+n,'Invalid object metadata frame');
  const meta=JSON.parse(body.subarray(4,4+n).toString('utf8')),bytes=body.subarray(4+n);
  assert(bytes.length===meta.size&&bytes.length<=8*1024*1024,'Object size mismatch');
  return {...meta,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
 }
 const DB={prepare(sql){
  let op,table;
  if(sql==="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")op='inventory';
  else if(sql==="SELECT seq FROM sqlite_sequence WHERE name='security_events'")op='sequence';
  else{table=Object.keys(TABLES).find(t=>sql==='SELECT * FROM '+t+' ORDER BY '+TABLES[t]+' LIMIT 100 OFFSET ?');assert(table,'Query not allowlisted');op='rows'}
  return {bind(...params){assert(op==='rows'?params.length===1&&Number.isSafeInteger(params[0])&&params[0]>=0&&params[0]%100===0:params.length===0,'Bad query parameters');return {all:()=>read(op,table?{table,offset:params[0]}:{})}}};
 }};
 const BUCKET={list({limit,cursor=null}){assert(limit===100,'Invalid page size');return read('list',{cursor})},get(key){return read('object',{key},true)}};
 return {DB,BUCKET};
}
export async function acquireBackup({dir,archiveKey,quiesced, ...options}){
 assert(quiesced===true,'Explicit source freeze confirmation required');
 assert(Buffer.isBuffer(archiveKey)&&archiveKey.length===32,'Invalid archive key');
 assert(Buffer.isBuffer(options.transportKey)&&options.transportKey.length===32&&!timingSafeEqual(archiveKey,options.transportKey),'Archive and transport keys must be independent');
 assert(typeof options.token==='string'&&!timingSafeEqual(archiveKey,Buffer.from(options.token,'base64url'))&&!timingSafeEqual(options.transportKey,Buffer.from(options.token,'base64url')),'Access token must be independent');
 return createBackup({...createAcquisitionBindings(options),dir,key:archiveKey,quiesced:true});
}