import {normalizePage,normalizeMenu,normalizeSettings,validTargets} from './cms.mjs';
import {workState} from './work-catalog.mjs';
import {cmsState} from './cms.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const bad=()=>fail(400,'バックアップデータの形式を確認してください。');
const conflict=()=>fail(409,'他の端末から変更されました。バックアップ復元をやり直してください。');
const empty=()=>({pages:[],menu:null});
const bytes=s=>new TextEncoder().encode(s).length;
const str=(x,n)=>{if(typeof x!=='string'||x.length>n)bad();return x};
const merge=(source,current)=>[...source,...current.filter(x=>!source.some(y=>y.id===x.id))];
function refs(works,cms){
 const ids=new Set();const add=id=>{if(id)ids.add(id)};
 for(const w of works){add(w.thumb?.asset);for(const b of w.blocks||[])add(b.image?.asset)}
 for(const p of cms.pages)for(const b of p.blocks||[])if(b.type==='image')add(b.asset);
 add(cms.settings?.shareImage);return ids;
}
export async function backupManifest(db){
 const [catalog,cms,media]=await db.batch([
  db.prepare('SELECT revision,payload,published_payload FROM catalog WHERE id=1'),
  db.prepare('SELECT revision,draft_json,published_json FROM cms_state WHERE id=1'),
  db.prepare("SELECT a.id,a.mime,a.width,a.height,COALESCE(m.name,'') name,COALESCE(m.alt,'') alt,COALESCE(m.archived,0) archived FROM assets a LEFT JOIN media_meta m ON a.id=m.asset_id ORDER BY a.id LIMIT 1001")]);
 const c=catalog.results[0],s=cms.results[0],assets=media.results.map(a=>({...a,archived:!!a.archived}));
 if(assets.length>1000)fail(413,'画像1000件を超えるため管理者によるストレージバックアップが必要です。');
 const works={draft:c?JSON.parse(c.payload):[],published:c?JSON.parse(c.published_payload):[]};
 const pages={draft:s?JSON.parse(s.draft_json):empty(),published:s?JSON.parse(s.published_json):empty()};
 const ids=new Set(assets.map(a=>a.id));
 for(const id of [...refs(works.draft,pages.draft),...refs(works.published,pages.published)])if(!ids.has(id))fail(409,'参照されている画像が不足しています。バックアップを中止しました。');
 return {version:1,createdAt:new Date().toISOString(),workRevision:c?.revision||0,cmsRevision:s?.revision||0,works,cms:pages,assets};
}
export async function restoreBackup(db,v,validateWorks){
 if(!v||v.version!==1||!Number.isSafeInteger(v.workRevision)||!Number.isSafeInteger(v.cmsRevision)||!Array.isArray(v.works)||!v.cms||!Array.isArray(v.cms.pages)||!Array.isArray(v.media)||v.works.length>200||v.cms.pages.length>50||v.media.length>1000)bad();
 const current=await workState(db),site=await cmsState(db);
 if(current.revision!==v.workRevision||site.revision!==v.cmsRevision)conflict();
 const input=await validateWorks(v.works.map(w=>({...w,status:'draft'})));
 const works=merge(input,current.works);
 if(works.length>200)fail(400,'作品は200件までです。');
 const restored=[];
 for(const p of v.cms.pages){
  const page=await normalizePage(p,db);
  if(restored.some(x=>x.id===page.id))bad();
  page.trashed=p.trashed===true&&!['about','contact'].includes(page.id)&&!site.published.pages.some(x=>x.id===page.id);
  restored.push(page);
 }
 const pages=merge(restored,site.draft.pages);
 if(pages.length>50)fail(400,'ページは50件までです。');
 if(new Set(pages.map(p=>p.slug)).size!==pages.length||pages.some(p=>site.published.pages.some(x=>x.id!==p.id&&x.slug===p.slug)))fail(409,'復元するページのURLが既存ページと重複しています。');
 const draft={...site.draft,pages,menu:v.cms.menu===null?null:normalizeMenu(v.cms.menu,validTargets(pages))};
 if(v.cms.settings!==undefined)draft.settings=await normalizeSettings(v.cms.settings,db);
 const seen=new Set(),media=v.media.map(m=>{
  if(!m||!UUID.test(m.id)||seen.has(m.id)||typeof m.archived!=='boolean')bad();
  seen.add(m.id);return {id:m.id,name:str(m.name,250),alt:str(m.alt,500),archived:m.archived?1:0};
 });
 const available=(await db.prepare('SELECT id FROM assets WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...seen])).all()).results;
 if(available.length!==seen.size)bad();
 const wp=JSON.stringify(works),cp=JSON.stringify(draft);
 if(bytes(wp)>800000||bytes(cp)>700000)fail(413,'復元後の容量上限を超えています。');
 try{
  await db.batch([
   db.prepare('INSERT INTO backup_restore_guard(id,valid) VALUES(1,CASE WHEN COALESCE((SELECT revision FROM catalog WHERE id=1),0)=? AND COALESCE((SELECT revision FROM cms_state WHERE id=1),0)=? THEN 1 ELSE 0 END)').bind(v.workRevision,v.cmsRevision),
   db.prepare("INSERT INTO catalog(id,revision,payload,published_payload,publication_revision) VALUES(1,?,?,'[]',0) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload").bind(v.workRevision+1,wp),
   db.prepare("INSERT INTO cms_state(id,revision,draft_json,published_json,updated_at,last_action) VALUES(1,?,?,'{\"pages\":[],\"menu\":null}',?,'restore-backup') ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,draft_json=excluded.draft_json,updated_at=excluded.updated_at,last_action=excluded.last_action").bind(v.cmsRevision+1,cp,Math.floor(Date.now()/1000)),
   db.prepare("INSERT INTO media_meta(asset_id,name,alt,archived) SELECT json_extract(value,'$.id'),json_extract(value,'$.name'),json_extract(value,'$.alt'),json_extract(value,'$.archived') FROM json_each(?) WHERE true ON CONFLICT(asset_id) DO UPDATE SET name=excluded.name,alt=excluded.alt,archived=excluded.archived").bind(JSON.stringify(media)),
   db.prepare('DELETE FROM backup_restore_guard WHERE id=1')
  ]);
 }catch(e){if((await workState(db)).revision!==v.workRevision||(await cmsState(db)).revision!==v.cmsRevision)conflict();throw e}
 return {workRevision:v.workRevision+1,cmsRevision:v.cmsRevision+1,works:input.length,pages:restored.length,media:media.length};
}
