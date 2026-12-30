import {cmsState,cmsUsesAsset} from './cms.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const idValid=id=>typeof id==='string'&&(uuid.test(id)||['about','contact'].includes(id));
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const bad=()=>fail(400,'入力内容を確認してください。');
const str=(v,max)=>{if(typeof v!=='string'||v.length>max)bad();return v};
export async function historyList(db,url){
 const id=url.searchParams.get('id'),kind=url.searchParams.get('kind');
 if(!['menu','page','settings'].includes(kind)||kind==='page'&&!idValid(id))bad();
 const q=kind==='settings'?"json_type(draft_json,'$.settings')='object'":kind==='menu'?"json_type(draft_json,'$.menu')='array'":"EXISTS(SELECT 1 FROM json_each(draft_json,'$.pages') WHERE json_extract(value,'$.id')=? AND json_extract(value,'$.trashed')=0)";
 const st=db.prepare('SELECT revision,updated_at,last_action FROM cms_history WHERE '+q+' ORDER BY revision DESC LIMIT 30');
 return {items:(await (kind==='page'?st.bind(id):st).all()).results};
}
export async function mediaList(db,url){
 const offset=Number(url.searchParams.get('offset')||0),archived=url.searchParams.get('archived')==='1'?1:0;if(!Number.isSafeInteger(offset)||offset<0||offset>100000)bad();
 const rows=(await db.prepare("SELECT a.id,a.mime,a.width,a.height,a.created_at,COALESCE(m.name,'') name,COALESCE(m.alt,'') alt,COALESCE(m.archived,0) archived FROM assets a LEFT JOIN media_meta m ON a.id=m.asset_id WHERE COALESCE(m.archived,0)=? ORDER BY a.created_at DESC,a.id DESC LIMIT 31 OFFSET ?").bind(archived,offset).all()).results;
 const catalog=await db.prepare('SELECT payload,published_payload FROM catalog WHERE id=1').first(),works=catalog?[...JSON.parse(catalog.payload),...JSON.parse(catalog.published_payload)]:[],cms=await cmsState(db);
 const items=rows.slice(0,30).map(a=>({...a,used:works.some(w=>w.thumb?.asset===a.id||w.blocks?.some(b=>b.image?.asset===a.id))||cmsUsesAsset(cms.draft,a.id)||cmsUsesAsset(cms.published,a.id)}));
 return {items,more:rows.length>30};
}
export async function mediaChange(db,v){
 if(!v||typeof v.id!=='string'||!uuid.test(v.id)||typeof v.archived!=='boolean')bad();
 const name=str(v.name,250),alt=str(v.alt,500);if(!await db.prepare('SELECT id FROM assets WHERE id=?').bind(v.id).first())fail(404,'画像がありません。');
 // Archiving only hides the asset in the picker; existing references and history remain intact.
 await db.prepare('INSERT INTO media_meta(asset_id,name,alt,archived) VALUES(?,?,?,?) ON CONFLICT(asset_id) DO UPDATE SET name=excluded.name,alt=excluded.alt,archived=excluded.archived').bind(v.id,name,alt,v.archived?1:0).run();
 return {ok:true};
}
export async function recoveryList(db){
 const items=(await db.prepare('SELECT slot,kind,target,base_revision,updated_at FROM cms_recovery ORDER BY updated_at DESC LIMIT 30').all()).results;return {items};
}
export async function recoveryRead(db,slot){
 if(typeof slot!=='string'||!uuid.test(slot))bad();
 const r=await db.prepare('SELECT slot,kind,target,base_revision,payload,updated_at FROM cms_recovery WHERE slot=?').bind(slot).first();if(!r)fail(404,'復旧データがありません。');return {...r,payload:JSON.parse(r.payload)};
}
export async function recoveryChange(db,v){
 if(!v||typeof v.slot!=='string'||!uuid.test(v.slot))bad();
 if(v.action==='clear'){await db.prepare('DELETE FROM cms_recovery WHERE slot=?').bind(v.slot).run();return {ok:true}}
 if(v.action!=='save'||!Number.isSafeInteger(v.base_revision)||v.base_revision<0||v.kind==='page'&&(!idValid(v.target)||v.payload?.id!==v.target||!Array.isArray(v.payload?.blocks))||v.kind==='menu'&&(v.target!=='menu'||!Array.isArray(v.payload))||!['page','menu'].includes(v.kind))bad();
 const raw=JSON.stringify(v.payload);if(new TextEncoder().encode(raw).length>700000)fail(413,'復旧データの上限に達しました。');
 // Keep incomplete form data separate from draft and published content.
 const existing=await db.prepare('SELECT slot FROM cms_recovery WHERE slot=?').bind(v.slot).first();
 if(!existing&&(await db.prepare('SELECT COUNT(*) n FROM cms_recovery').first()).n>=30)fail(409,'復旧データを整理してください（上限30件）。');
 await db.prepare('INSERT INTO cms_recovery(slot,kind,target,base_revision,payload,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(slot) DO UPDATE SET kind=excluded.kind,target=excluded.target,base_revision=excluded.base_revision,payload=excluded.payload,updated_at=excluded.updated_at').bind(v.slot,v.kind,v.target,v.base_revision,raw,Math.floor(Date.now()/1000)).run();return {ok:true};
}
