// Structured page and navigation CMS. No raw HTML or executable content.
// The worker authenticates the administrator before invoking the write API.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SYSTEM=new Set(['about','contact']);
const RESERVED=new Set(['home','works','about','contact','shop','api','admin','login','editor','assets','index']);
const ABOUT=['profile','activities','price','process','information'];
const empty=()=>({pages:[],menu:null});
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const invalid=()=>fail(400,'ページまたはメニューの入力内容を確認してください。');
const string=(x,max,required=false)=>{if(typeof x!=='string'||x.length>max||(required&&!x.trim()))invalid();return x};
function url(value){const s=string(value,2048,true);let u;try{u=new URL(s)}catch{invalid()}if(!['https:','http:'].includes(u.protocol)||u.username||u.password)invalid();return u.href}
const isId=id=>SYSTEM.has(id)||typeof id==='string'&&UUID.test(id);
function block(b){
 if(!b||typeof b!=='object')invalid();
 switch(b.type){
 case 'heading':return {type:'heading',level:b.level===3?3:2,text:string(b.text,250,true)};
 case 'text':return {type:'text',text:string(b.text,12000)};
 case 'list':return {type:'list',text:string(b.text,8000)};
 case 'image':if(typeof b.asset!=='string'||!UUID.test(b.asset))invalid();return {type:'image',asset:b.asset,alt:string(b.alt,500),caption:string(b.caption||'',2000)};
 case 'link':return {type:'link',url:url(b.url),text:string(b.text,250,true)};
 case 'divider':return {type:'divider'};
 default:invalid();
 }
}
export const SITE_DEFAULTS={siteName:'YUKI OYAMA',title:'WORKS — Portfolio',description:'',shareImage:'',shareAlt:'',copyright:'© YUKI OYAMA',indexable:false};
export async function normalizeSettings(v,db){
 if(!v||typeof v!=='object'||typeof v.indexable!=='boolean')invalid();
 const settings={siteName:string(v.siteName,80,true).trim(),title:string(v.title,120,true).trim(),description:string(v.description,320).trim(),shareImage:string(v.shareImage,36),shareAlt:string(v.shareAlt,200).trim(),copyright:string(v.copyright,120).trim(),indexable:v.indexable};
 if(settings.shareImage){
  if(!UUID.test(settings.shareImage))invalid();
  const a=await db.prepare('SELECT id,mime FROM assets WHERE id=?').bind(settings.shareImage).first();
  if(!a||!['image/jpeg','image/png','image/webp','image/gif'].includes(a.mime))fail(400,'登録済みの共有画像を選択してください。');
 }
 return settings;
}
function normalizePageSEO(v){if(!v||typeof v!=='object')invalid();return {title:string(v.title||'',120).trim(),description:string(v.description||'',320).trim()}}
export async function normalizePage(page,db){
 if(!page||!isId(page.id))invalid();
 const id=page.id,system=SYSTEM.has(id),slug=string(page.slug,64,true).trim();
 if(!SLUG.test(slug)||(system?slug!==id:RESERVED.has(slug)))invalid();
 const title=string(page.title,120,true).trim();
 if(!Array.isArray(page.blocks)||page.blocks.length>60)invalid();
 const blocks=page.blocks.map(block);
 const refs=[...new Set(blocks.filter(b=>b.type==='image').map(b=>b.asset))];
 for(const asset of refs)if(!await db.prepare('SELECT id FROM assets WHERE id=?').bind(asset).first())fail(400,'登録されていない画像があります。');
 let fields={};
 if(id==='about'){for(const key of ABOUT)fields[key]=string(page.fields?.[key],8000);for(const key of ['acceptance','copyrightPolicy'])if(page.fields?.[key]!==undefined)fields[key]=string(page.fields[key],8000)}
 if(id==='contact'){
  const email=string(page.fields?.email,254,true).trim();if(!/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email))invalid();
  fields={intro:string(page.fields?.intro,4000),email,instagram:page.fields?.instagram?url(page.fields.instagram):''};
  if(page.fields?.responseNote!==undefined)fields.responseNote=string(page.fields.responseNote,4000);
  if(page.fields?.contactGuidance!==undefined)fields.contactGuidance=string(page.fields.contactGuidance,4000);
  if(page.fields?.socialLinks!==undefined){
   const rows=page.fields.socialLinks;if(!Array.isArray(rows)||rows.length>20)invalid();
   fields.socialLinks=rows.map(r=>{if(!r||!['instagram','discord','link'].includes(r.icon)||typeof r.visible!=='boolean')invalid();const name=string(r.name,80,true).trim(),href=url(r.url);if(!href.startsWith('https://'))invalid();return {name,icon:r.icon,url:href,visible:r.visible}});
  }
 }
 return {id,slug,title,blocks,fields,trashed:false,...(page.seo===undefined?{}:{seo:normalizePageSEO(page.seo)})};
}
export function normalizeMenu(items,allowed){
 if(!Array.isArray(items)||items.length>30)invalid();
 const result=items.map(item=>{
  if(!item||typeof item!=='object')invalid();
  const label=string(item.label,80,true).trim();
  if(item.type==='page'){
   const target=string(item.target,64,true);if(!allowed.has(target))fail(400,'掲載できないページへのリンクがあります。');
   return {type:'page',label,target};
  }
  if(item.type==='external')return {type:'external',label,url:url(item.url)};
  invalid();
 });
 if(!result.some(x=>x.type==='page'&&x.target==='home'))fail(400,'WORKSへの導線を1件以上残してください。');
 return result;
}
function parse(raw){
 const data=JSON.parse(raw);if(!data||!Array.isArray(data.pages)||!(data.menu===null||Array.isArray(data.menu)))throw Error('invalid cms data');
 return data;
}
export async function cmsState(db){
 const row=await db.prepare('SELECT revision,draft_json,published_json FROM cms_state WHERE id=1').first();
 return row?{revision:row.revision,draft:parse(row.draft_json),published:parse(row.published_json)}:{revision:0,draft:empty(),published:empty()};
}
export async function cmsPublic(db){
 const session=typeof db.withSession==='function'?db.withSession('first-primary'):db;
 const row=await session.prepare('SELECT published_json FROM cms_state WHERE id=1').first();
 const snapshot=row?parse(row.published_json):empty();
 // Invisible SNS links remain in the authenticated CMS, not in the viewer API.
 snapshot.pages=snapshot.pages.map(p=>{if(p.id!=='contact'||!Array.isArray(p.fields?.socialLinks))return p;const {instagram,...fields}=p.fields;return {...p,fields:{...fields,socialLinks:fields.socialLinks.filter(r=>r.visible)}}});
 return snapshot;
}
export const cmsUsesAsset=(data,id)=>data.settings?.shareImage===id||data.pages.some(p=>p.blocks.some(b=>b.type==='image'&&b.asset===id));
export const validTargets=pages=>new Set(['home','about','contact',...pages.filter(p=>!p.trashed).map(p=>p.id)]);
const upsert=(pages,p)=>pages.some(x=>x.id===p.id)?pages.map(x=>x.id===p.id?p:x):[...pages,p];
const linkUsed=(menu,id)=>Array.isArray(menu)&&menu.some(m=>m.type==='page'&&m.target===id);
export async function cmsChange(db,v){
 if(!v||!Number.isInteger(v.revision)||v.revision<0)invalid();
 const current=await cmsState(db);
 if(current.revision!==v.revision)fail(409,'他の端末で変更されました。入力内容をコピーしてから一覧を再読み込みしてください。');
 const draft=current.draft,pub=current.published,original=v.action;let action=original;
 if(action==='restore-page-version'||action==='restore-menu-version'||action==='restore-settings-version'){
  if(!Number.isInteger(v.version)||v.version<1)invalid();const row=await db.prepare('SELECT draft_json FROM cms_history WHERE revision=?').bind(v.version).first();if(!row)fail(404,'履歴がありません。');const old=parse(row.draft_json);
  if(action==='restore-page-version'){if(!isId(v.id))invalid();const p=old.pages.find(x=>x.id===v.id&&!x.trashed);if(!p)fail(404,'ページ履歴がありません。');v={...v,page:p};action='save-page'}else if(action==='restore-menu-version'){v={...v,menu:old.menu};action='save-menu'}else{if(!old.settings)fail(404,'設定履歴がありません。');v={...v,settings:old.settings};action='save-settings'}
 }
 if(action==='save-page'||action==='publish-page'){
  const page=await normalizePage(v.page,db);
  if(draft.pages.some(x=>x.id!==page.id&&x.slug===page.slug)||pub.pages.some(x=>x.id!==page.id&&x.slug===page.slug))fail(409,'このURLは既に使用されています。');
  if(draft.pages.find(x=>x.id===page.id)?.trashed)fail(409,'ゴミ箱から復元してください。');
  if(draft.pages.length>=50&&!draft.pages.some(x=>x.id===page.id))fail(400,'ページは50件まで登録できます。');
  draft.pages=upsert(draft.pages,page);
  if(action==='publish-page')pub.pages=upsert(pub.pages,page);
 }else if(['unpublish-page','trash-page','restore-page'].includes(action)){
  if(!isId(v.id)||SYSTEM.has(v.id))fail(400,'固定ページは削除・非公開にできません。');
  const p=draft.pages.find(x=>x.id===v.id);if(!p)fail(404,'ページがありません。');
  if(action==='restore-page'){if(!p.trashed)invalid();p.trashed=false}
  else if(action==='unpublish-page'){
   if(linkUsed(pub.menu,p.id))fail(409,'公開メニューから先にリンクを外してください。');
   pub.pages=pub.pages.filter(x=>x.id!==p.id);
  }else{
   if(pub.pages.some(x=>x.id===p.id)||linkUsed(draft.menu,p.id)||linkUsed(pub.menu,p.id))fail(409,'ページを非公開にし、メニューからリンクを外してください。');
   p.trashed=true;
  }
 }else if(action==='save-settings'||action==='publish-settings'){
  draft.settings=await normalizeSettings(v.settings,db);if(action==='publish-settings')pub.settings=draft.settings;
 }else if(action==='save-menu'||action==='publish-menu'){
  draft.menu=normalizeMenu(v.menu,validTargets(draft.pages));
  if(action==='publish-menu')pub.menu=normalizeMenu(v.menu,validTargets(pub.pages));
 }else invalid();
 const draftJSON=JSON.stringify(draft),pubJSON=JSON.stringify(pub);
 if(new TextEncoder().encode(draftJSON).length>700000||new TextEncoder().encode(pubJSON).length>700000)fail(413,'CMSデータの容量上限に達しました。');
 const time=Math.floor(Date.now()/1000);
 const res=current.revision===0
 ?await db.prepare('INSERT INTO cms_state(id,revision,draft_json,published_json,updated_at,last_action) VALUES(1,1,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING revision').bind(draftJSON,pubJSON,time,original).first()
 :await db.prepare('UPDATE cms_state SET revision=revision+1,draft_json=?,published_json=?,updated_at=?,last_action=? WHERE id=1 AND revision=? RETURNING revision').bind(draftJSON,pubJSON,time,original,current.revision).first();
 if(res?.revision!==current.revision+1)fail(409,'他の端末で変更されました。入力は保持されています。');
 return {revision:current.revision+1,draft,published:pub};
}
