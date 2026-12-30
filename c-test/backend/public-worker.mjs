import {cmsPublic,cmsUsesAsset} from './cms.mjs';
// Dedicated public API: only published content, no authentication or mutation handlers.
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
const allowedOrigin=s=>typeof s==='string'&&/^https:\/\/[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(s);
const types=new Set(['image/png','image/jpeg','image/gif','image/webp']);
function headers(req,env){const h={'Cache-Control':'no-store, private, max-age=0','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'};if(allowedOrigin(env.PUBLIC_FRONTEND_ORIGIN)&&req.headers.get('Origin')===env.PUBLIC_FRONTEND_ORIGIN)h['Access-Control-Allow-Origin']=env.PUBLIC_FRONTEND_ORIGIN;return h}
function result(req,env,status,data){return new Response(data===undefined?null:JSON.stringify(data),{status,headers:{...headers(req,env),'Content-Type':'application/json; charset=utf-8'}})}
async function published(env){
 // When read replication is configured, force first query to primary for publication changes.
 const db=typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
 const row=await db.prepare('SELECT revision,payload FROM catalog WHERE id=1').first();if(!row)return {works:[],revision:0};
 const list=JSON.parse(row.payload);if(!Array.isArray(list))throw Error('invalid catalog');
 return {revision:row.revision,works:list.filter(w=>w&&w.status==='published')};
}
const referenced=(w,id)=>w.thumb?.asset===id||Array.isArray(w.blocks)&&w.blocks.some(b=>b?.type==='image'&&b.image?.asset===id);
export default {async fetch(req,env){
 const url=new URL(req.url),origin=req.headers.get('Origin');
 if(!allowedOrigin(env.PUBLIC_API_ORIGIN)||!allowedOrigin(env.PUBLIC_FRONTEND_ORIGIN)||!env.DB||!env.BUCKET)return result(req,env,503,{error:'unavailable'});
 if(url.origin!==env.PUBLIC_API_ORIGIN||origin&&origin!==env.PUBLIC_FRONTEND_ORIGIN&&origin!==env.PUBLIC_API_ORIGIN)return result(req,env,403,{error:'forbidden'});
 const match=url.pathname.match(/^\/api\/assets\/([^/]+)$/),catalog=url.pathname==='/api/catalog',cms=url.pathname==='/api/cms';
 if(!catalog&&!cms&&!(match&&uuid(match[1])))return result(req,env,404,{error:'not found'});
 if(req.method==='OPTIONS'){if(origin!==env.PUBLIC_FRONTEND_ORIGIN||req.headers.get('Access-Control-Request-Method')!=='GET'||req.headers.get('Access-Control-Request-Headers'))return result(req,env,403,{error:'forbidden'});return new Response(null,{status:204,headers:{...headers(req,env),'Access-Control-Allow-Methods':'GET'}})}
 if(req.method!=='GET')return result(req,env,405,{error:'method not allowed'});
 // Reject credentials instead of accidentally treating a public request as privileged.
 if(req.headers.has('Authorization')||req.headers.has('Cf-Access-Jwt-Assertion'))return result(req,env,403,{error:'forbidden'});
 try{
  if(cms)return result(req,env,200,await cmsPublic(env.DB));
  const snapshot=await published(env);
  if(catalog)return result(req,env,200,{...snapshot,role:'public'});
  const id=match[1];if(!snapshot.works.some(w=>referenced(w,id))&&!cmsUsesAsset(await cmsPublic(env.DB),id))return result(req,env,404,{error:'not found'});
  const obj=await env.BUCKET.get(id);if(!obj||!types.has(obj.httpMetadata?.contentType))return result(req,env,404,{error:'not found'});
  // Recheck current visibility after object acquisition; previously downloaded copies cannot be revoked.
  if(!(await published(env)).works.some(w=>referenced(w,id))&&!cmsUsesAsset(await cmsPublic(env.DB),id)){await obj.body?.cancel();return result(req,env,404,{error:'not found'})}
  return new Response(obj.body,{headers:{...headers(req,env),'Content-Type':obj.httpMetadata.contentType,'Content-Security-Policy':"default-src 'none'; sandbox"}});
 }catch{console.error('Public read failed');return result(req,env,503,{error:'unavailable'})}
}};
