// Incomplete editor input is kept outside catalog rows and the publication API.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const bad=()=>fail(400,'復旧データの内容を確認してください。');
const conflict=()=>fail(409,'この復旧データは別の画面で更新されました。');
const checkSlot=s=>{if(typeof s!=='string'||!UUID.test(s))bad()};
const checkVersion=v=>{if(!Number.isSafeInteger(v)||v<0)bad()};
const bounded=(s,max)=>typeof s==='string'&&s.length<=max;
export async function workRecoveryList(db){
 return {items:(await db.prepare('SELECT slot,target,base_revision,base_exists,version,title,updated_at FROM work_recovery ORDER BY updated_at DESC,slot DESC LIMIT 30').all()).results};
}
export async function workRecoveryRead(db,slot){
 checkSlot(slot);const r=await db.prepare('SELECT slot,target,base_revision,base_exists,version,payload,title,updated_at FROM work_recovery WHERE slot=?').bind(slot).first();
 if(!r)fail(404,'復旧データがありません。');return {...r,payload:JSON.parse(r.payload)};
}
export async function workRecoveryChange(db,v,validate){
 if(!v)bad();checkSlot(v.slot);checkVersion(v.version);
 if(v.action==='clear'){
  if(v.version<1)bad();
  const row=await db.prepare('DELETE FROM work_recovery WHERE slot=? AND version=? RETURNING version').bind(v.slot,v.version).first();
  if(!row&&await db.prepare('SELECT slot FROM work_recovery WHERE slot=?').bind(v.slot).first())conflict();
  return {ok:true};
 }
 if(v.action!=='save'||!Number.isSafeInteger(v.base_revision)||v.base_revision<0||typeof v.base_exists!=='boolean')bad();
 const w=v.payload?.work,coverIndex=v.payload?.coverIndex;
 if(!w||typeof w.id!=='string'||w.id==='__site_pages_settings_v3__'||!bounded(w.title,250)||!bounded(w.client,250)||!Array.isArray(w.tags)||!Array.isArray(w.blocks)||w.blocks.some(b=>!b||typeof b!=='object'||typeof b.type!=='string')||!(w.thumb===null||typeof w.thumb==='object')||!(coverIndex===null||Number.isSafeInteger(coverIndex)&&coverIndex>=0&&coverIndex<100))bad();
 const revision=(await db.prepare('SELECT revision FROM catalog WHERE id=1').first())?.revision||0;
 if(v.base_revision>revision)bad();
 // Reuse normal work validation for registered images, cover ratio, block types and limits.
 // Empty title, absent categories and absent cover are permitted ONLY here.
 const [normalized]=await validate([{...w,title:w.title.trim()||'Untitled recovery',tags:w.tags.length?w.tags:['graphic'],thumb:w.thumb||{art:'a',paper:'#ffffff'},status:'draft'}]);
 const work={...normalized,title:w.title,tags:w.tags.length?normalized.tags:[],thumb:w.thumb===null?null:normalized.thumb};
 const images=work.blocks.filter(b=>b.type==='image'&&b.image);
 if(coverIndex!==null&&(!work.thumb||!images[coverIndex]||JSON.stringify(images[coverIndex].image)!==JSON.stringify(work.thumb)))bad();
 const payload=JSON.stringify({work,coverIndex});
 if(new TextEncoder().encode(payload).length>700000)fail(413,'復旧データの容量上限に達しました。');
 const now=Math.floor(Date.now()/1000),exists=v.base_exists?1:0;
 let updated;
 if(v.version===0){
  updated=await db.prepare('INSERT INTO work_recovery(slot,target,base_revision,base_exists,version,payload,title,updated_at) SELECT ?,?,?,?,1,?,?,? WHERE (SELECT COUNT(*) FROM work_recovery)<30 ON CONFLICT(slot) DO NOTHING RETURNING version,updated_at').bind(v.slot,w.id,v.base_revision,exists,payload,w.title,now).first();
  if(!updated){if(await db.prepare('SELECT slot FROM work_recovery WHERE slot=?').bind(v.slot).first())conflict();fail(429,'復旧データが30件に達しました。不要な復旧データを削除してください。')}
 }else{
  updated=await db.prepare('UPDATE work_recovery SET base_revision=?,base_exists=?,version=version+1,payload=?,title=?,updated_at=? WHERE slot=? AND target=? AND version=? RETURNING version,updated_at').bind(v.base_revision,exists,payload,w.title,now,v.slot,w.id,v.version).first();
  if(!updated)conflict();
 }
 return {ok:true,...updated};
}
