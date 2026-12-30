import base from './worker.js';
import {editorConfig,createAccessVerifier} from './access-jwt.mjs';
const denied=(status)=>new Response(JSON.stringify({error:status===403?'アクセスが許可されていません。':'サービスを利用できません。'}),{status,headers:{'Cache-Control':'no-store, private','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
export function createEditorWorker({verify=createAccessVerifier()}={}){
 return {async fetch(req,env,ctx){
  let config;try{config=editorConfig(env)}catch{return denied(503)}
  const url=new URL(req.url),origin=req.headers.get('Origin');
  // No cross-origin cookies or API calls. All editor API requests are same-origin.
  if(url.origin!==config.origin||!url.pathname.startsWith('/api/')||!['GET','POST','PUT'].includes(req.method)||origin&&origin!==config.origin||['cross-site','same-site'].includes(req.headers.get('Sec-Fetch-Site'))||req.method!=='GET'&&origin!==config.origin)return denied(403);
  if(!await verify(req,config))return denied(403);
  return base.fetch(req,env,ctx);
 },async scheduled(controller,env,ctx){return base.scheduled(controller,env,ctx)}};
}
export default createEditorWorker();
