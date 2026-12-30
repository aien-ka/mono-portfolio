import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac,randomBytes} from 'node:crypto';
import {createEditorWorker} from '../editor-worker.mjs';
import legacy from '../worker.js';
import {createEditorPages} from '../pages-editor.mjs';
import publicWorker from '../public-worker.mjs';
const db=new DatabaseSync(':memory:');
for(const f of ['0000_initial.sql','0001_sessions.sql','0002_mfa.sql','0003_security_notifications.sql','0004_editor_sessions.sql','0005_cms.sql','0006_cms_operations.sql'])db.exec(readFileSync(new URL('../'+f,import.meta.url),'utf8'));
function prepare(sql){let args=[];return{bind(...a){args=a;return this},async first(){return db.prepare(sql).get(...args)},async run(){return{meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},async all(){return{results:db.prepare(sql).all(...args)}}}}
const rand=()=>randomBytes(32).toString('base64url'),origin='https://editor.example.test',email='admin@example.test',password='fixture-password-only-1234';
const env={EDITOR_ORIGIN:origin,EDITOR_ADMIN_EMAIL:email,PORTFOLIO_EDITOR_ENABLED:'1',BOOTSTRAP_PASSWORD:rand(),MFA_BOOTSTRAP_CODE:rand(),MFA_ENCRYPTION_KEY:rand(),PASSWORD_PEPPER:rand(),SESSION_SECRET:rand(),DB:{prepare,batch:async a=>Promise.all(a.map(x=>x.all()))},BUCKET:{get:async id=>id==='11111111-1111-1111-1111-111111111111'?{body:new Uint8Array([1,2,3]),httpMetadata:{contentType:'image/png'}}:null},ASSETS:{fetch:async()=>new Response('login shell')}};
const worker=createEditorWorker(),pages=createEditorPages();
let n=0;
async function call(label,path,status,{method='POST',token,body={},headers={},handler=worker,requestOrigin=origin,host=origin,config=env}={}){
 const h={...headers};if(method!=='GET'&&requestOrigin)h.Origin=requestOrigin;if(token)h.Authorization='Bearer '+token;
 if(method!=='GET')h['Content-Type']='application/json';
 const r=await handler.fetch(new Request(host+path,{method,headers:h,body:method==='GET'?undefined:JSON.stringify(body)}),config);
 assert.equal(r.status,status,label+' '+await r.clone().text());n++;console.log('PASS '+label+' '+status);return r.json().catch(()=>null);
}
const post=(label,path,status,body,token)=>call(label,path,status,{body,token});
function reset(){db.exec('DELETE FROM login_attempts')}
function code(key,offset=0){let v=0,b=0,out=[];for(const c of key){v=(v<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);b+=5;if(b>=8){out.push(v>>>(b-8)&255);b-=8}}const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)+offset));const h=createHmac('sha1',Buffer.from(out)).update(buf).digest();return String((h.readUInt32BE(h.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0')}

const publicOrigin='https://public.example.test',publicEnv={...env,PUBLIC_API_ORIGIN:publicOrigin,PUBLIC_FRONTEND_ORIGIN:publicOrigin};
async function readPublic(path,status=200){const r=await publicWorker.fetch(new Request(publicOrigin+path),publicEnv);assert.equal(r.status,status,path);n++;console.log('PASS public '+path+' '+status);return r}
const setup=await post('setup','/api/editor/setup',200,{email,password,activationCode:env.BOOTSTRAP_PASSWORD});
const en=await post('enroll','/api/mfa/enroll/start',200,{challenge:setup.challenge,mode:'enroll',activationCode:env.MFA_BOOTSTRAP_CODE},setup.pending);
const done=await post('verify','/api/mfa/enroll/finish',200,{challenge:en.challenge,code:code(en.setupKey)},setup.pending),admin=done.token;
const put=(label,status,body,token=admin)=>call(label,'/api/cms',status,{method:'PUT',token,body});
await call('anonymous cms denied','/api/cms',401,{method:'GET'});
await call('pending cms denied','/api/cms',401,{method:'GET',token:setup.pending});
await put('pending update denied',401,{revision:0,action:'save-menu',menu:[]},setup.pending);
const first=await call('empty CMS','/api/cms',200,{method:'GET',token:admin});assert.equal(first.revision,0);
let publicView=await (await readPublic('/api/cms')).json();assert.deepEqual(publicView,{pages:[],menu:null});
const id='22222222-2222-2222-2222-222222222222',asset='11111111-1111-1111-1111-111111111111';
db.prepare('INSERT INTO assets(id,mime,width,height,created_at) VALUES(?,?,?,?,?)').run(asset,'image/png',100,100,0);
const page={id,slug:'news',title:'News',fields:{},blocks:[{type:'heading',level:2,text:'Title'},{type:'text',text:'<script>unsafe text</script>'},{type:'image',asset,alt:'Caption',caption:'Example'},{type:'list',text:'A\nB'},{type:'link',text:'Read',url:'https://example.test/'},{type:'divider'}]};
let r=await put('save page draft',200,{revision:0,action:'save-page',page});assert.equal(r.revision,1);assert.equal(r.published.pages.length,0);
await readPublic('/api/assets/'+asset,404);assert.equal((await (await readPublic('/api/cms')).json()).pages.length,0);
await put('stale revision denied',409,{revision:0,action:'publish-page',page});
await put('reject javascript hyperlink',400,{revision:1,action:'save-page',page:{...page,blocks:[{type:'link',text:'x',url:'javascript:alert(1)'}]}});
await put('reject missing image',400,{revision:1,action:'save-page',page:{...page,blocks:[{type:'image',asset:'33333333-3333-3333-3333-333333333333',alt:'x',caption:''}]}});
await put('reject reserved slug',400,{revision:1,action:'save-page',page:{...page,slug:'admin'}});
await put('reject unsupported html block',400,{revision:1,action:'save-page',page:{...page,blocks:[{type:'html',html:'<script>alert(1)</script>'}]}});
r=await put('publish page',200,{revision:1,action:'publish-page',page});assert.equal(r.published.pages[0].title,'News');
await readPublic('/api/assets/'+asset,200);
r=await put('edit published page as draft',200,{revision:2,action:'save-page',page:{...page,title:'Private draft'}});assert.equal(r.draft.pages[0].title,'Private draft');assert.equal(r.published.pages[0].title,'News');
publicView=await (await readPublic('/api/cms')).json();assert.equal(publicView.pages[0].title,'News');assert(!JSON.stringify(publicView).includes('Private draft'));
const menu=[{type:'page',target:'home',label:'WORKS'},{type:'page',target:id,label:'News'},{type:'external',label:'SHOP',url:'https://ystore.stores.jp/'}];
r=await put('menu draft saved',200,{revision:3,action:'save-menu',menu});assert.equal(r.published.menu,null);
r=await put('menu published',200,{revision:4,action:'publish-menu',menu});assert.equal(r.published.menu[1].target,id);
await put('linked page cannot be unpublished',409,{revision:5,action:'unpublish-page',id});
r=await put('unlink from menu',200,{revision:5,action:'publish-menu',menu:menu.filter(m=>m.target!==id)});
r=await put('unpublish page',200,{revision:6,action:'unpublish-page',id});assert.equal(r.published.pages.length,0);
await readPublic('/api/assets/'+asset,404);
r=await put('soft delete page',200,{revision:7,action:'trash-page',id});assert.ok(r.draft.pages[0].trashed);
r=await put('restore page',200,{revision:8,action:'restore-page',id});assert.equal(r.draft.pages[0].trashed,false);
await put('unpublished target cannot be published in menu',400,{revision:9,action:'publish-menu',menu});
const about={id:'about',slug:'about',title:'ABOUT',fields:{profile:'New profile',activities:'Design',price:'Price',process:'Process',information:'Information'},blocks:[]};
r=await put('edit fixed ABOUT as draft',200,{revision:9,action:'save-page',page:about});assert.equal(r.published.pages.length,0);
r=await put('publish ABOUT',200,{revision:10,action:'publish-page',page:about});assert.equal(r.published.pages[0].fields.profile,'New profile');
await put('fixed page cannot be trashed',400,{revision:11,action:'trash-page',id:'about'});
const contact={id:'contact',slug:'contact',title:'CONTACT',fields:{intro:'Hello',email:'contact@example.test',instagram:'https://www.instagram.com/example/'},blocks:[]};
r=await put('publish CONTACT',200,{revision:11,action:'publish-page',page:contact});assert.equal(r.published.pages.find(x=>x.id==='contact').fields.email,'contact@example.test');
const bad=await publicWorker.fetch(new Request(publicOrigin+'/api/cms',{method:'PUT',body:'{}'}),publicEnv);assert.equal(bad.status,405);n++;
await call('existing works catalog still works','/api/catalog',200,{method:'GET',token:admin});
await call('existing works save still works','/api/catalog',200,{method:'PUT',token:admin,body:{revision:0,works:[{id:'work',title:'Work',tags:['graphic'],status:'published',thumb:{art:'a',paper:'#fffFFF'},blocks:[]}]}});
assert.equal((await (await readPublic('/api/catalog')).json()).works.length,1);
const getOps=(label,path,status=200,token=admin)=>call(label,path,status,{method:'GET',token});
const putOps=(label,path,status,body,token=admin)=>call(label,path,status,{method:'PUT',token,body});
for(const p of ['/api/media','/api/cms/history?kind=page&id='+id,'/api/cms/recovery']){
 await call('operations anonymous denied',p,401,{method:'GET'});
 await getOps('operations pending denied',p,401,setup.pending);
 await readPublic(p,404);
}
const h=await getOps('page history','/api/cms/history?kind=page&id='+id);assert(h.items.some(x=>x.revision===1));
r=await put('restore old page version to draft',200,{revision:12,action:'restore-page-version',version:1,id});assert.equal(r.draft.pages.find(p=>p.id===id).title,'News');assert(!r.published.pages.some(p=>p.id===id));
await put('stale history restoration denied',409,{revision:12,action:'restore-page-version',version:1,id});
const mh=await getOps('menu history','/api/cms/history?kind=menu');assert(mh.items.some(x=>x.revision===4));
r=await put('restore old menu to draft',200,{revision:13,action:'restore-menu-version',version:4});assert(r.draft.menu.some(m=>m.target===id));assert(!r.published.menu.some(m=>m.target===id));
let m=await getOps('shared media list','/api/media');assert.equal(m.items[0].id,asset);assert(m.items[0].used);
await putOps('save shared image metadata','/api/media',200,{id:asset,name:'Poster',alt:'Poster alt',archived:false});
m=await getOps('media metadata persisted','/api/media');assert.equal(m.items[0].alt,'Poster alt');
await putOps('archive referenced media without deleting','/api/media',200,{id:asset,name:'Poster',alt:'Poster alt',archived:true});
assert.equal((await getOps('archive hidden','/api/media')).items.length,0);assert.equal((await getOps('archived media visible','/api/media?archived=1')).items[0].id,asset);
await getOps('archived image still usable','/api/assets/'+asset);
await putOps('unknown media rejected','/api/media',404,{id:'33333333-3333-3333-3333-333333333333',name:'x',alt:'',archived:false});
const slot='44444444-4444-4444-4444-444444444444',payload={...page,title:'',slug:'',blocks:[{type:'image',asset:'',alt:'',caption:''}]},rec={action:'save',slot,kind:'page',target:id,base_revision:14,payload};
await putOps('incomplete input recovery saved','/api/cms/recovery',200,rec);
assert.equal((await getOps('recovery list','/api/cms/recovery')).items[0].slot,slot);
assert.deepEqual((await getOps('recovery reloaded','/api/cms/recovery?slot='+slot)).payload,payload);
assert.equal((await getOps('recovery never changes cms','/api/cms')).revision,14);
await putOps('wrong recovery target rejected','/api/cms/recovery',400,{...rec,target:'about'});
await putOps('recovery cleared','/api/cms/recovery',200,{action:'clear',slot});
await getOps('cleared recovery unavailable','/api/cms/recovery?slot='+slot,404);
for(let rev=14;rev<46;rev++)await cmsChangeFixture(rev);
async function cmsChangeFixture(rev){const {cmsChange}=await import('../cms.mjs');await cmsChange(env.DB,{revision:rev,action:'save-page',page:{...page,title:'Revision '+rev}})}
assert.equal(db.prepare('SELECT COUNT(*) n FROM cms_history').get().n,30);
assert.equal(db.prepare('SELECT MIN(revision) n FROM cms_history').get().n,17);
n+=2;console.log('PASS bounded history and published isolation');
console.log('RESULT '+n+' CMS and isolation checks passed');
