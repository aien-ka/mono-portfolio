import {createEditorWorker} from './editor-worker.mjs';
import {editorConfig,createAccessVerifier} from './access-jwt.mjs';
const paths=new Set(['/','/index.html','/app.js','/style.css','/assets/artwork.webp','/assets/archive-artwork.webp','/vendor/qrcode.js']);
const denied=(status)=>new Response(null,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow'}});
export function createEditorPages({verify=createAccessVerifier()}={}){
 const api=createEditorWorker({verify});
 return {async fetch(req,env,ctx){
  let config;try{config=editorConfig(env)}catch{return denied(503)}
  const url=new URL(req.url);if(url.origin!==config.origin)return denied(403);
  if(env.PORTFOLIO_EDITOR_ENABLED!=='1')return denied(503);
  if(url.pathname==='/api'||url.pathname.startsWith('/api/'))return api.fetch(req,env,ctx);
  if(!paths.has(url.pathname)||!['GET','HEAD'].includes(req.method))return denied(404);
  if(!await verify(req,config))return denied(403);
  const response=await env.ASSETS.fetch(req);
  const headers=new Headers(response.headers);headers.set('Cache-Control','no-store, private');headers.set('CDN-Cache-Control','no-store');headers.set('X-Robots-Tag','noindex,nofollow');
  return new Response(response.body,{status:response.status,headers});
 },async scheduled(...args){return api.scheduled(...args)}};
}
export default createEditorPages();
