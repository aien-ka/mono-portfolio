import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile,readFile,readdir,stat} from 'node:fs/promises';
import path from 'node:path';

const VERSION=1,MAX_IMAGE=8*1024*1024,MAX_DB=64*1024*1024,MAX_MANIFEST=16*1024*1024;
const TABLES={
 credentials:'id',catalog:'id',login_attempts:'subject',assets:'id',
 sessions:'token_hash',mfa_challenges:'token_hash',passkeys:'credential_id',
 security_events:'id',security_notification_outbox:'event_id,recipient_slot',
 security_auth_failures:'event,minute_bucket'
};
const LEGACY=Object.keys(TABLES).slice(0,4),CURRENT=Object.keys(TABLES);
const hash=b=>createHash('sha256').update(b).digest('hex'),json=x=>Buffer.from(JSON.stringify(x),'utf8');
const metadata=x=>Object.fromEntries(Object.entries(x||{}).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,v instanceof Date?v.toISOString():v]));
const assert=(ok,message)=>{if(!ok)throw Error(message)};
const keyCheck=key=>assert(Buffer.isBuffer(key)&&key.length===32,'A separate 32-byte backup key is required');
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(id);
const safeFile=file=>typeof file==='string'&&/^(database|manifest|image-[0-9]{6})\.enc$/.test(file);
const query=async(db,sql,...params)=>(await db.prepare(sql).bind(...params).all()).results||[];
const basename=(dir,file)=>{assert(safeFile(file),'Invalid archive filename');return path.join(dir,file)};
function seal(plain,key,id,file){
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
 cipher.setAAD(Buffer.from('works-backup-v1|'+id+'|'+file));
 const body=Buffer.concat([cipher.update(plain),cipher.final()]);
 return Buffer.concat([nonce,cipher.getAuthTag(),body]);
}
function open(ciphertext,key,id,file){
 assert(ciphertext.length>=28,'Truncated encrypted file');
 const decipher=createDecipheriv('aes-256-gcm',key,ciphertext.subarray(0,12));
 decipher.setAAD(Buffer.from('works-backup-v1|'+id+'|'+file));decipher.setAuthTag(ciphertext.subarray(12,28));
 return Buffer.concat([decipher.update(ciphertext.subarray(28)),decipher.final()]);
}
async function boundedRead(file,limit){const s=await stat(file);assert(s.isFile()&&s.size<=limit,'Archive file too large or invalid');return readFile(file)}
async function saveEncrypted(dir,name,plain,key,id){
 await writeFile(basename(dir,name),seal(plain,key,id,name),{flag:'wx',mode:0o600});
 return {file:name,size:plain.length,sha256:hash(plain)};
}
async function readEncrypted(dir,name,key,id,limit){return open(await boundedRead(basename(dir,name),limit+28),key,id,name)}
async function readRecord(dir,record,key,id,limit){
 assert(record&&safeFile(record.file)&&Number.isSafeInteger(record.size)&&record.size>=0&&record.size<=limit&&/^[a-f0-9]{64}$/.test(record.sha256),'Invalid manifest record');
 const b=await readEncrypted(dir,record.file,key,id,limit);assert(b.length===record.size&&hash(b)===record.sha256,'Backup checksum mismatch');return b
}
async function inventory(db){
 const rows=await query(db,"SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
 const actual=rows.map(r=>r.name).filter(n=>!n.startsWith('sqlite_')&&!n.startsWith('_cf_')).sort();
 const legacy=[...LEGACY].sort(),current=[...CURRENT].sort(),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 assert(same(actual,legacy)||same(actual,current),'Unsupported database schema; no partial backup allowed');
 return same(actual,legacy)?'legacy':'current';
}
async function snapshotDb(db){
 const profile=await inventory(db),tables={};let bytes=0;
 for(const name of profile==='legacy'?LEGACY:CURRENT){
  const rows=[];for(let offset=0;;offset+=100){const batch=await query(db,'SELECT * FROM '+name+' ORDER BY '+TABLES[name]+' LIMIT 100 OFFSET ?',offset);for(const row of batch){bytes+=json(row).length;assert(bytes<=MAX_DB,'Database snapshot too large');rows.push(row)}if(batch.length<100)break}tables[name]=rows
 }
 let highWater=0;if(profile==='current'){const seq=await query(db,"SELECT seq FROM sqlite_sequence WHERE name='security_events'");highWater=seq[0]?.seq||0}
 const image={version:VERSION,profile,tables,securityEventHighWater:highWater};assert(json(image).length<=MAX_DB,'Database snapshot too large');return image;
}
async function listAll(bucket){
 const items=[];let cursor;const used=new Set();
 for(;;){const page=await bucket.list({limit:100,...(cursor?{cursor}:{})});for(const obj of page.objects){assert(typeof obj.key==='string'&&obj.key.length>0&&!used.has(obj.key),'Invalid/duplicate bucket key');used.add(obj.key);items.push({key:obj.key,size:obj.size,etag:obj.etag});assert(items.length<=999999,'Too many bucket objects')}
 if(!page.truncated)break;assert(page.cursor&&page.cursor!==cursor,'R2 cursor did not advance');cursor=page.cursor}
 return items.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
}
function validateRelations(db,objects){
 assert(db?.version===VERSION&&['legacy','current'].includes(db.profile)&&db.tables,'Invalid database snapshot');
 const expected=db.profile==='legacy'?LEGACY:CURRENT;
 assert(JSON.stringify(Object.keys(db.tables).sort())===JSON.stringify([...expected].sort())&&expected.every(x=>Array.isArray(db.tables[x])),'Database snapshot incomplete');
 const assets=new Map(),keys=new Map(objects.map(x=>[x.key,x]));assert(keys.size===objects.length,'Duplicate object key');
 for(const asset of db.tables.assets){assert(validId(asset.id)&&!assets.has(asset.id),'Invalid asset row');assets.set(asset.id,asset);const object=keys.get(asset.id);assert(object&&object.httpMetadata?.contentType===asset.mime,'Database asset missing from bucket or content type mismatch')}
 assert(db.tables.catalog.length<=1,'Invalid catalog');
 for(const row of db.tables.catalog){assert(row.id===1&&Number.isSafeInteger(row.revision)&&row.revision>=0,'Invalid catalog revision');const works=JSON.parse(row.payload);assert(Array.isArray(works),'Invalid catalog data');for(const w of works){for(const im of [w.thumb,...(w.blocks||[]).filter(b=>b.type==='image').map(b=>b.image)])if(im?.asset)assert(assets.has(im.asset),'Catalog references missing asset metadata')}}
 return {assetRows:assets.size,orphanObjects:objects.length-assets.size,works:db.tables.catalog.length?JSON.parse(db.tables.catalog[0].payload).length:0};
}
export async function createBackup({DB,BUCKET,dir,key,quiesced=false}){
 keyCheck(key);assert(quiesced===true,'Source must be frozen: writes, auth traffic, and scheduled jobs');await mkdir(dir,{mode:0o700});
 const id=randomUUID(),db=await snapshotDb(DB),before=await listAll(BUCKET),objects=[];
 for(const [i,item] of before.entries()){
  assert(Number.isSafeInteger(item.size)&&item.size>=0&&item.size<=MAX_IMAGE,'Bucket object exceeds backup size limit');
  const obj=await BUCKET.get(item.key);assert(obj&&obj.etag===item.etag&&obj.size===item.size,'Bucket object changed during backup');const body=Buffer.from(await obj.arrayBuffer());assert(body.length===item.size,'Bucket object size mismatch');
  const httpMetadata=metadata(obj.httpMetadata);
  const record=await saveEncrypted(dir,'image-'+String(i).padStart(6,'0')+'.enc',body,key,id);objects.push({key:item.key,httpMetadata,customMetadata:metadata(obj.customMetadata),...record});
 }
 const summary=validateRelations(db,objects);
 assert(hash(json(db))===hash(json(await snapshotDb(DB)))&&JSON.stringify(before)===JSON.stringify(await listAll(BUCKET)),'Source changed during backup; discard incomplete archive');
 const database=await saveEncrypted(dir,'database.enc',json(db),key,id);
 const manifest={version:VERSION,id,createdAt:new Date().toISOString(),database,objects,summary};
 assert(json(manifest).length<=MAX_MANIFEST,'Manifest exceeds size limit');
 await saveEncrypted(dir,'manifest.enc',json(manifest),key,id);
 await writeFile(path.join(dir,'header.json'),json({version:VERSION,id}),{flag:'wx',mode:0o600});
 return {...summary,objects:objects.length,profile:db.profile};
}
export async function verifyBackup({dir,key}){
 keyCheck(key);const header=JSON.parse(await boundedRead(path.join(dir,'header.json'),1024));
 assert(header.version===VERSION&&validId(header.id),'Invalid archive header');
 const manifest=JSON.parse(await readEncrypted(dir,'manifest.enc',key,header.id,MAX_MANIFEST));
 assert(manifest.version===VERSION&&manifest.id===header.id&&manifest.database?.file==='database.enc'&&Array.isArray(manifest.objects),'Invalid manifest');
 const names=new Set(['header.json','manifest.enc','database.enc']);for(const [i,obj] of manifest.objects.entries()){assert(obj.file==='image-'+String(i).padStart(6,'0')+'.enc'&&!names.has(obj.file)&&typeof obj.key==='string'&&obj.key.length>0,'Invalid object manifest');names.add(obj.file);await readRecord(dir,obj,key,header.id,MAX_IMAGE)}
 assert(JSON.stringify([...names].sort())===JSON.stringify((await readdir(dir)).sort()),'Archive missing or unexpected files');
 const db=JSON.parse(await readRecord(dir,manifest.database,key,header.id,MAX_DB)),summary=validateRelations(db,manifest.objects);assert(JSON.stringify(summary)===JSON.stringify(manifest.summary),'Manifest summary mismatch');
 return {manifest,db,summary};
}
const INSERTS={
 assets:['id','mime','width','height','created_at'],
 catalog:['id','revision','payload'],
 security_events:['id','event','created_at'],
 security_auth_failures:['event','minute_bucket','occurrences']
};
async function insertAll(db,name,rows){const cols=INSERTS[name],sql='INSERT INTO '+name+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')';for(let i=0;i<rows.length;i+=50)await db.batch(rows.slice(i,i+50).map(r=>db.prepare(sql).bind(...cols.map(c=>r[c]))))}
export async function restoreFresh({DB,BUCKET,dir,key,isolated=false}){
 assert(isolated===true,'Restore only into a new isolated, disconnected destination');
 const {manifest,db,summary}=await verifyBackup({dir,key});
 assert(await inventory(DB)==='current','Destination must have the current empty schema');
 for(const name of CURRENT)assert((await query(DB,'SELECT COUNT(*) AS n FROM '+name))[0].n===0,'Destination is not empty; refusing restore');
 assert((await listAll(BUCKET)).length===0,'Destination bucket is not empty; refusing restore');
 for(const obj of manifest.objects){const bytes=await readRecord(dir,obj,key,manifest.id,MAX_IMAGE),httpMetadata={...obj.httpMetadata};if(httpMetadata.cacheExpiry)httpMetadata.cacheExpiry=new Date(httpMetadata.cacheExpiry);
  await BUCKET.put(obj.key,bytes,{httpMetadata,customMetadata:obj.customMetadata});
 }
 await insertAll(DB,'assets',db.tables.assets);await insertAll(DB,'catalog',db.tables.catalog);
 // Historical auth records remain encrypted in the offline archive, never reactivate them.
 // Audit history is restored in isolation; notification triggers may create rows, so discard
 // historical deliveries before scheduling/serving traffic. Reconcile old pending messages offline.
 if(db.profile==='current'){
  await insertAll(DB,'security_events',db.tables.security_events);
  await insertAll(DB,'security_auth_failures',db.tables.security_auth_failures);
  await DB.prepare('DELETE FROM security_notification_outbox').run();
  const seq=(await query(DB,"SELECT seq FROM sqlite_sequence WHERE name='security_events'"))[0]?.seq||0;
  if(db.securityEventHighWater>seq){if(seq)await DB.prepare("UPDATE sqlite_sequence SET seq=? WHERE name='security_events'").bind(db.securityEventHighWater).run();else await DB.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES('security_events',?)").bind(db.securityEventHighWater).run()}
 }
 const restored=await snapshotDb(DB),listed=await listAll(BUCKET);
 for(const name of ['catalog','assets'])assert(hash(json(db.tables[name]))===hash(json(restored.tables[name])),'Restored database differs');
 if(db.profile==='current')for(const name of ['security_events','security_auth_failures'])assert(hash(json(db.tables[name]))===hash(json(restored.tables[name])),'Restored audit differs');
 for(const name of ['credentials','sessions','mfa_challenges','passkeys','login_attempts','security_notification_outbox'])assert(restored.tables[name].length===0,'Historical authentication state unexpectedly restored');
 assert(listed.length===manifest.objects.length,'Restored bucket object count differs');
 for(const entry of manifest.objects){const obj=await BUCKET.get(entry.key);assert(obj&&hash(Buffer.from(await obj.arrayBuffer()))===entry.sha256,'Restored object bytes differ');assert(JSON.stringify(metadata(obj.httpMetadata))===JSON.stringify(metadata(entry.httpMetadata))&&JSON.stringify(metadata(obj.customMetadata))===JSON.stringify(metadata(entry.customMetadata)),'Restored object metadata differs')}
 return {...summary,objects:listed.length,ownerEnrollmentRequired:true};
}
