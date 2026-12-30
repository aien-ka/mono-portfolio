// Dedicated editor catalog: a single compare-and-swap changes draft and public snapshots atomically.
const RESERVED='__site_pages_settings_v3__';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const bad=()=>fail(400,'作品の操作内容を確認してください。');
const live=w=>({...w,status:'published'});
const same=(a,b)=>!!a&&!!b&&JSON.stringify(live(a))===JSON.stringify(live(b));
const size=x=>new TextEncoder().encode(x).length;
const parse=raw=>{const items=JSON.parse(raw);if(!Array.isArray(items))throw Error('invalid catalog');return items};
export async function splitCatalogSchema(db){return (await db.prepare('PRAGMA table_info(catalog)').all()).results.some(x=>x.name==='published_payload')}
export async function workState(db){const row=await db.prepare('SELECT revision,payload,published_payload,publication_revision FROM catalog WHERE id=1').first();return row?{revision:row.revision,works:parse(row.payload),publishedWorks:parse(row.published_payload),publicationRevision:row.publication_revision}:{revision:0,works:[],publishedWorks:[],publicationRevision:0}}
export async function workPublic(db){const reader=typeof db.withSession==='function'?db.withSession('first-primary'):db;const r=await reader.prepare('SELECT publication_revision,published_payload FROM catalog WHERE id=1').first();return r?{revision:r.publication_revision,works:parse(r.published_payload).filter(w=>w?.status==='published')}:{revision:0,works:[]}}
const idOk=id=>typeof id==='string'&&id!==RESERVED&&id.length>0&&id.length<=100;
function replace(list,w){return list.some(x=>x.id===w.id)?list.map(x=>x.id===w.id?w:x):[w,...list]}
function ordered(list,ids){const map=new Map(list.map(x=>[x.id,x]));return [...ids.filter(id=>map.has(id)).map(id=>map.get(id)),...list.filter(w=>w.id===RESERVED)]}
export async function workChange(db,v,validate){
 if(!v||!Number.isSafeInteger(v.revision)||v.revision<0)bad();
 const prev=await workState(db);if(v.revision!==prev.revision)fail(409,'他の端末で作品が更新されました。入力内容は保持されています。');
 let works=prev.works,publishedWorks=prev.publishedWorks;
 const action=v.action,known=id=>works.find(w=>w.id===id),publicWork=id=>publishedWorks.find(w=>w.id===id);
 if(action==='save'||action==='publish'){
  if(!idOk(v.work?.id))bad();
  const [normalized]=await validate([{...v.work,status:'draft'}]);
  const old=publicWork(normalized.id);
  const w={...normalized,status:action==='publish'||same(normalized,old)?'published':'draft'};
  works=replace(works,w);
  if(action==='publish'){
   // Existing public position is kept. New publication follows the explicitly saved editorial order.
   if(old)publishedWorks=replace(publishedWorks,live(w));else publishedWorks=ordered([...publishedWorks,live(w)],works.filter(x=>x.id!==RESERVED).map(x=>x.id));
  }
 }else if(action==='unpublish'||action==='delete'||action==='revert'){
  if(!idOk(v.id))bad();const w=known(v.id);if(!w)fail(404,'作品がありません。');const old=publicWork(v.id);
  if(action==='unpublish'){if(!old)fail(409,'すでに非公開です。');publishedWorks=publishedWorks.filter(x=>x.id!==v.id);works=replace(works,{...w,status:'draft'})}
  else if(action==='delete'){if(old)fail(409,'公開中の作品は先に非公開にしてください。');works=works.filter(x=>x.id!==v.id)}
  else {if(!old)fail(409,'公開済みの版がありません。');works=replace(works,live(old))}
 }else if(action==='reorder'){
  const ids=v.ids,current=works.filter(w=>w.id!==RESERVED).map(w=>w.id),set=new Set(current);
  if(!Array.isArray(ids)||ids.length!==current.length||new Set(ids).size!==ids.length||ids.some(id=>!set.has(id)))bad();
  works=ordered(works,ids);publishedWorks=ordered(publishedWorks,ids);
 }else if(action==='import'){
  if(!Array.isArray(v.works)||!v.works.length||v.works.some(w=>!idOk(w?.id)||known(w.id)))bad();
  const items=await validate(v.works.map(w=>({...w,status:'draft'})));works=[...items,...works];
 }else bad();
 if(works.length>200||publishedWorks.length>200)fail(400,'作品は200件までです。');
 const payload=JSON.stringify(works),publishedPayload=JSON.stringify(publishedWorks);
 // The D1 row has two independent JSON snapshots; keep the combined size safely below SQLite's D1 row limit.
 if(size(payload)>800000||size(publishedPayload)>800000||size(payload)+size(publishedPayload)>1600000)fail(413,'作品データの容量上限に達しました。');
 const pubRevision=prev.publicationRevision+(publishedPayload!==JSON.stringify(prev.publishedWorks)?1:0);
 const row=prev.revision===0
 ?await db.prepare('INSERT INTO catalog(id,revision,payload,published_payload,publication_revision) VALUES(1,1,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING revision').bind(payload,publishedPayload,pubRevision).first()
 :await db.prepare('UPDATE catalog SET revision=revision+1,payload=?,published_payload=?,publication_revision=? WHERE id=1 AND revision=? RETURNING revision').bind(payload,publishedPayload,pubRevision,prev.revision).first();
 if(row?.revision!==prev.revision+1)fail(409,'他の端末で作品が更新されました。入力内容は保持されています。');
 return {revision:row.revision,works,publishedWorks,publicationRevision:pubRevision};
}
