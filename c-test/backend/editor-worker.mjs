import {protectResponse,baselineHeaders} from './security-headers.mjs';
import base from './worker.js';
export function editorOrigin(env){
 const origin=env.EDITOR_ORIGIN;
 if(typeof origin!=='string'||!/^https:\/\/[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(origin))throw Error('Invalid editor origin');
 return origin;
}
const denied=status=>new Response(JSON.stringify({error:status===403?'アクセスが許可されていません。':'サービスを利用できません。'}),{status,headers:{...baselineHeaders,'Cache-Control':'no-store, private','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
const post=new Set(['/api/editor/viewers','/api/editor/login','/api/editor/setup','/api/editor/passkey/start','/api/editor/reauth','/api/editor/logout-all','/api/logout','/api/mfa/enroll/start','/api/mfa/enroll/finish','/api/mfa/verify','/api/passkey/login/verify','/api/passkey/register/options','/api/passkey/register/verify','/api/passkey/remove','/api/mfa/recovery/rotate','/api/upload']);
export function createEditorWorker(){
 return {async fetch(req,env,ctx){
  let origin;try{origin=editorOrigin(env)}catch{return denied(503)}
  const url=new URL(req.url),requestOrigin=req.headers.get('Origin');
  if(env.PORTFOLIO_EDITOR_ENABLED!=='1')return denied(503);
  if(url.origin!==origin||requestOrigin&&requestOrigin!==origin||['cross-site','same-site'].includes(req.headers.get('Sec-Fetch-Site'))||req.method!=='GET'&&requestOrigin!==origin)return denied(403);
  const path=url.pathname,method=req.method;
  if(!(method==='POST'&&post.has(path)||method==='PUT'&&(path==='/api/catalog'||path==='/api/cms'||path==='/api/media'||path==='/api/cms/recovery'||path==='/api/work-recovery'||path==='/api/backup')||method==='GET'&&(path==='/api/catalog'||path==='/api/cms'||path==='/api/media'||path==='/api/cms/recovery'||path==='/api/work-recovery'||path==='/api/backup'||path==='/api/cms/history'||path==='/api/passkey/list'||path==='/api/editor/sessions'||path==='/api/editor/handbook'||path==='/api/editor/viewers'||/^\/api\/assets\/[a-f0-9-]{36}$/.test(path))))return denied(404);
  return protectResponse(await base.fetch(req,{...env,EDITOR_AUTH_MODE:'1'},ctx),{noStore:true,privateSite:true});
 },async scheduled(controller,env,ctx){return base.scheduled(controller,{...env,EDITOR_AUTH_MODE:'1'},ctx)}};
}
export default createEditorWorker();
