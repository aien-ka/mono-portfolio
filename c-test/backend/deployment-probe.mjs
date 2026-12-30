// Read-only release smoke test. No authentication credentials, redirects or mutations.
import {randomUUID} from 'node:crypto';
const fail=(name)=>{throw Error('FAILED: '+name)};
function origin(v){let u;try{u=new URL(v)}catch{fail('invalid HTTPS origin')};if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.port||u.origin!==v)fail('exact HTTPS origin required (no trailing slash)');return u.origin}
async function readBounded(r,max){const reader=r.body?.getReader();if(!reader)return '';let size=0,chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();fail('response exceeds limit')}chunks.push(Buffer.from(value))}return Buffer.concat(chunks).toString('utf8')}
const noStore=r=>/\bno-store\b/i.test(r.headers.get('Cache-Control')||'');
const cancel=async r=>{try{await r.body?.cancel()}catch{}};
function accessDenied(r,editor,team,locked){
 if(r.status===401||r.status===403||locked&&r.status===503)return true;
 if(![302,303,307,308].includes(r.status))return false;
 try{const u=new URL(r.headers.get('Location'),editor);return !u.username&&!u.password&&[editor,team].includes(u.origin)&&u.pathname.startsWith('/cdn-cgi/access/')}catch{return false}
}
const knownAsset=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
export async function probeDeployment({publicOrigin,editorOrigin,teamOrigin,mode='locked',fetchImpl=fetch}){
 const p=origin(publicOrigin),e=origin(editorOrigin),t=origin(teamOrigin);if(p===e||p===t||e===t||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(t)||!['locked','enabled'].includes(mode))fail('distinct origins and valid declared mode required');
 const get=(base,path)=>fetchImpl(base+path,{method:'GET',credentials:'omit',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(20000)});
 let checks=0,works=null;
 for(const path of ['/','/app.js','/api/catalog','/vendor/qrcode.js','/api/health']){
  const r=await get(e,path);const denied=accessDenied(r,e,t,mode==='locked');await cancel(r);if(!denied)fail('anonymous editor route exposed or unexpected response '+path);checks++;
 }
 if(mode==='locked'){
  for(const path of ['/','/app.js','/api/catalog']){const r=await get(p,path);const ok=r.status===503&&noStore(r);await cancel(r);if(!ok)fail('public lock missing '+path);checks++}
  return {mode,checks,works,qualified:'only anonymous lock checks; no authenticated or production data tests'};
 }
 const home=await get(p,'/');if(home.status!==200||!(/text\/html/i.test(home.headers.get('Content-Type')||'')))fail('public HTML');const html=await readBounded(home,100000);if(!html.includes('id="app"')||/vendor\/qrcode/i.test(html))fail('public HTML contains unexpected content');checks++;
 const script=await get(p,'/app.js');if(script.status!==200)fail('public script');const js=await readBounded(script,250000);if(/sessionStorage|localStorage|adminToken|viewerToken|data-action="manage"|\/mfa\/|\/upload|\/passkey\//.test(js)||!js.includes("location.origin+'/api'"))fail('public script contains restricted code or wrong API');checks++;
 const r=await get(p,'/api/catalog');if(r.status!==200||!noStore(r))fail('public catalog availability or cache');const cat=JSON.parse(await readBounded(r,1000000));if(cat.role!=='public'||!Array.isArray(cat.works)||cat.works.some(w=>!w||w.status!=='published'))fail('public catalog contains unexpected records');works=cat.works.filter(w=>w.id!=='__site_pages_settings_v3__').length;checks++;
 for(const path of ['/api/admin','/api/login','/api/upload','/api/passkey/list','/vendor/qrcode.js','/_worker.js','/api/assets/'+randomUUID()]){const r=await get(p,path);const ok=r.status===404;await cancel(r);if(!ok)fail('restricted or unknown public route '+path.split('/').slice(0,3).join('/'));checks++}
 const id=cat.works.flatMap(w=>[w.thumb?.asset,...(Array.isArray(w.blocks)?w.blocks.filter(b=>b.type==='image').map(b=>b.image?.asset):[])]).find(knownAsset);
 if(id){const image=await get(p,'/api/assets/'+id);const ok=image.status===200&&noStore(image)&&/^image\/(png|jpeg|gif|webp)$/.test(image.headers.get('Content-Type')||'');await cancel(image);if(!ok)fail('public image availability or cache');checks++}
 return {mode,checks,works,qualified:'anonymous GET-only checks; authenticated edits, draft-specific IDs, legacy shutdown and real devices need separate verification'};
}
