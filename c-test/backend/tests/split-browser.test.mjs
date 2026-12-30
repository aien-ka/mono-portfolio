import {getPlatformProxy} from 'wrangler';
import {randomBytes,randomUUID,generateKeyPairSync,sign,createHmac,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {probeDeployment} from '../deployment-probe.mjs';
const mode=process.argv[2]||'chromium';assert(['chromium','webkit'].includes(mode));
const front=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),dist=path.join(front,'dist'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'works-split-fixture-')),configPath=path.join(temp,'wrangler.json');
await fs.writeFile(configPath,JSON.stringify({name:'works-split-fixture',compatibility_date:'2025-09-01',d1_databases:[{binding:'DB',database_name:'fixture-db',database_id:randomUUID(),remote:false}],r2_buckets:[{binding:'BUCKET',bucket_name:'fixture-bucket',remote:false}]}));
const runtime=await getPlatformProxy({configPath,persist:false,remoteBindings:false});
const now=Math.floor(Date.now()/1000),origin='https://editor.example.invalid',publicOrigin='https://public.example.invalid',issuer='https://fixture.cloudflareaccess.com',aud='b'.repeat(64),email='editor@example.invalid';
const viewer='fixture-viewer-password-32',admin='fixture-admin-password-32',activation=randomBytes(32).toString('hex'),bootstrap=randomBytes(24).toString('hex');
const env={...runtime.env,EDITOR_ORIGIN:origin,ACCESS_TEAM_DOMAIN:issuer,ACCESS_AUD:aud,ACCESS_EMAILS:email,PUBLIC_API_ORIGIN:publicOrigin,PUBLIC_FRONTEND_ORIGIN:publicOrigin,BOOTSTRAP_PASSWORD:bootstrap,PASSWORD_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex'),MFA_ENCRYPTION_KEY:randomBytes(32).toString('base64url'),MFA_BOOTSTRAP_CODE:activation,PASSKEY_ENABLED:'1'};
const pair=generateKeyPairSync('rsa',{modulusLength:2048}),kid='fixture-key',jwk={...pair.publicKey.export({format:'jwk'}),kid,alg:'RS256',use:'sig'};
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),payload=enc({alg:'RS256',typ:'JWT',kid})+'.'+enc({iss:issuer,aud:[aud],email,sub:'fixture-subject',type:'app',iat:now-10,nbf:now-10,exp:now+3600}),valid=payload+'.'+sign('RSA-SHA256',Buffer.from(payload),pair.privateKey).toString('base64url');
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,opts)=>{if(String(url)===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[jwk]});return originalFetch(url,opts)};
let pub,edit,browser;
const otp=secret=>{let value=0,bits=0,out=[];for(const x of secret){value=(value<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x);bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8}}const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',Buffer.from(out)).update(b).digest(),i=h.at(-1)&15;return String((h.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,'0')};
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0};
function chunk(name,data){const type=Buffer.from(name),n=Buffer.alloc(4),crc=Buffer.alloc(4);n.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([n,type,data,crc])}
function png(value){const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(210);ihdr.writeUInt32BE(297,4);ihdr[8]=8;ihdr[9]=2;const row=Buffer.alloc(1+210*3,value);row[0]=0;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.concat(Array.from({length:297},()=>row)))),chunk('IEND',Buffer.alloc(0))])}
const sha=b=>createHash('sha256').update(b).digest('hex');


function assets(role){return {async fetch(req){const u=new URL(req.url),name=u.pathname==='/'?'index.html':u.pathname.slice(1),f=path.join(dist,role,name);try{const bytes=await fs.readFile(f);const type=name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.webp')?'image/webp':'text/html';return new Response(bytes,{headers:{'Content-Type':type}})}catch{return new Response(null,{status:404})}}}}
const pubEnv={DB:env.DB,BUCKET:env.BUCKET,PUBLIC_API_ORIGIN:publicOrigin,PUBLIC_FRONTEND_ORIGIN:publicOrigin,PORTFOLIO_PUBLIC_ENABLED:'1',ASSETS:assets('public')},editEnv={...env,PORTFOLIO_EDITOR_ENABLED:'1',ASSETS:assets('editor')};
try{
 pub=(await import(pathToFileURL(path.join(dist,'public','_worker.js')).href)).default;edit=(await import(pathToFileURL(path.join(dist,'editor','_worker.js')).href)).default;
 for(const f of ['0000_initial.sql','0001_sessions.sql','0002_mfa.sql','0003_security_notifications.sql']){const sql=await fs.readFile(path.join(front,'backend',f),'utf8');for(const s of sql.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean))await env.DB.prepare(s).run()}
 const lockedPub={...pubEnv,PORTFOLIO_PUBLIC_ENABLED:'0'},lockedEdit={...editEnv,PORTFOLIO_EDITOR_ENABLED:'0'};
 const fixtureFetch=(pe,ee)=>(url,init)=>{assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(init.credentials,'omit');const req=new Request(url,init);return new URL(url).origin===origin?edit.fetch(req,ee):pub.fetch(req,pe)};
 const probeOptions={publicOrigin,editorOrigin:origin,teamOrigin:issuer};
 for(const flag of [undefined,'0','true']){assert.equal((await pub.fetch(new Request(publicOrigin+'/api/catalog'),{...pubEnv,PORTFOLIO_PUBLIC_ENABLED:flag})).status,503);assert.equal((await edit.fetch(new Request(origin+'/api/health',{headers:{'Cf-Access-Jwt-Assertion':valid}}),{...editEnv,PORTFOLIO_EDITOR_ENABLED:flag})).status,503)}
 const locked=await probeDeployment({...probeOptions,mode:'locked',fetchImpl:fixtureFetch(lockedPub,lockedEdit)});assert.equal(locked.checks,8);
 await assert.rejects(probeDeployment({...probeOptions,mode:'locked',fetchImpl:fixtureFetch(pubEnv,editEnv)}),/public lock/);
 await assert.rejects(probeDeployment({...probeOptions,mode:'enabled',fetchImpl:async(url,init)=>new URL(url).origin===origin?new Response(null,{status:302,headers:{Location:'https://unexpected.invalid/'}}):fixtureFetch(pubEnv,editEnv)(url,init)}),/anonymous editor route/);
 console.log('PASS '+mode+' release flags default closed, read-only preflight detects wrong gate and redirects');
 const publicScript=await fs.readFile(path.join(dist,'public','app.js'),'utf8');assert(!/sessionStorage|adminToken|viewerToken|\/mfa\/|\/upload|data-action="manage"/.test(publicScript));await assert.rejects(fs.access(path.join(dist,'public','vendor','qrcode.js')));
 assert.equal((await edit.fetch(new Request(origin+'/'),editEnv)).status,403);assert.equal((await edit.fetch(new Request(origin+'/app.js'),editEnv)).status,403);assert.equal((await edit.fetch(new Request(origin+'/api/catalog'),editEnv)).status,403);
 assert.equal((await pub.fetch(new Request(publicOrigin+'/_worker.js'),pubEnv)).status,404);assert.equal((await pub.fetch(new Request(publicOrigin+'/api/admin'),pubEnv)).status,404);console.log('PASS '+mode+' separate bundle and protected static/API routes');
 browser=await (mode==='chromium'?chromium:webkit).launch({headless:true});
 const common={viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2};const visitor=await browser.newContext(common),editor=await browser.newContext(common);
 let badRequests=[];
 async function attach(context,allowed){
  // Intercept network only; browser-local blob/data URLs must remain browser-owned.
  await context.route(/^https?:\/\//,async route=>{const q=route.request(),u=new URL(q.url());if(![origin,publicOrigin].includes(u.origin)){if(!['fonts.googleapis.com','fonts.gstatic.com'].includes(u.hostname))badRequests.push(u.origin);return route.abort()}
   try{const headers=new Headers(await q.allHeaders());if(u.origin===origin&&allowed)headers.set('Cf-Access-Jwt-Assertion',valid);
   if(u.origin===publicOrigin&&u.pathname.startsWith('/api/')&&(headers.has('Authorization')||q.method()!=='GET'))badRequests.push('public sent restricted request');
   const req=new Request(q.url(),{method:q.method(),headers,body:q.method()==='GET'||q.method()==='HEAD'?undefined:q.postDataBuffer()||undefined});
   const response=u.origin===origin?await edit.fetch(req,editEnv):await pub.fetch(req,pubEnv);if(u.pathname==='/api/upload'&&response.status!==200)console.error('Upload status:',response.status,'received bytes:',q.postDataBuffer()?.length||0);
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   }catch(e){badRequests.push(String(e));await route.abort()}
  })
 }
 await attach(visitor,false);await attach(editor,true);
 const p=await visitor.newPage(),e=await editor.newPage();p.setDefaultTimeout(20000);e.setDefaultTimeout(20000);
 await p.goto(publicOrigin);await p.locator('#site-menu-button').waitFor();assert.equal(await p.locator('.empty').count(),1);
 await p.locator('#site-menu-button').click();assert.equal(await p.locator('[data-action=manage],[data-action=logout]').count(),0);assert.equal(await p.locator('.menu-link').count(),4);await p.locator('[data-action=page-about]').click();await p.getByRole('heading',{name:'Profile',exact:true}).waitFor();await p.locator('#site-menu-button').click();await p.locator('[data-action=page-contact]').click();await p.locator('a[href^="mailto:"]').waitFor();await p.locator('.instagram-link').waitFor();
 assert.equal(await p.evaluate(()=>sessionStorage.length),0);console.log('PASS '+mode+' anonymous public browsing, menu and no login/session');
 const heading=async name=>e.getByRole('heading',{name,exact:true}).waitFor(),fill=(name,value)=>e.locator('input[name="'+name+'"]').fill(value),click=sel=>e.locator(sel).click(),submit=sel=>click(sel+' [type=submit]');
 await e.goto(origin);await heading('編集サイト');await fill('password',bootstrap);await submit('#auth-form');await heading('初回パスワード設定');await fill('newPassword',viewer);await fill('confirmPassword',viewer);await fill('adminPassword',admin);await fill('adminConfirm',admin);await submit('#auth-form');await e.locator('#site-menu-button').waitFor();
 await click('#site-menu-button');await click('[data-action=manage]');await heading('管理者ログイン');await fill('password',admin);await submit('#auth-form');await heading('初回認証設定');await fill('code',activation);await submit('#mfa-form');await heading('認証アプリ登録');const key=(await e.locator('.gate-inner code').textContent()).trim();await fill('code',otp(key));await submit('#mfa-form');await heading('リカバリーコード');await e.locator('#recovery-save input[type=checkbox]').check();await submit('#recovery-save');await heading('作品管理');console.log('PASS '+mode+' editor Access and real MFA enrollment');
 await click('[data-action=new]');await heading('作品を追加');const fixtureFile=path.join(temp,'fixture.png');await fs.writeFile(fixtureFile,png(60));await e.locator('#batch-file').setInputFiles(fixtureFile);try{await e.locator('#image-grid .image-tile').waitFor()}catch(err){console.error('Upload UI error:',await e.locator('#upload-error').textContent(),'status:',await e.locator('#upload-status').textContent(),'fixture transport errors:',badRequests);throw err}await e.locator('[data-field=title]').fill('Fixture draft');await e.locator('label:has([data-choice=graphic])').click();await click('[data-action=save-draft]');await heading('作品管理');await e.getByRole('button',{name:'Fixture draft、編集'}).waitFor();
 await p.goto(publicOrigin);await p.locator('#site-menu-button').waitFor();assert.equal(await p.locator('.work').count(),0);assert.equal(await p.getByText('Fixture draft',{exact:true}).count(),0);console.log('PASS '+mode+' image upload and draft withheld from public');
 await e.getByRole('button',{name:'Fixture draft、編集'}).click();await heading('作品を編集');await e.locator('[data-field=title]').fill('Fixture published');await click('[data-action=publish]');await heading('作品管理');await e.getByRole('button',{name:'Fixture published、編集'}).waitFor();
 await p.reload();await p.locator('.work').waitFor();assert.equal(await p.locator('.work-title').textContent(),'Fixture published');await p.locator('[data-tag=logo]').click();assert.equal(await p.locator('.work').count(),0);await p.locator('[data-tag=graphic]').click();await p.locator('.work').click();await p.locator('#modal[open]').waitFor();await p.waitForFunction(()=>{const img=document.querySelector('#modal img');return img?.complete&&img.naturalWidth>0});await p.locator('#modal .close').click();assert.equal(await p.locator('#modal[open]').count(),0);
 for(const width of [320,375,390,440]){await p.setViewportSize({width,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'public layout at '+width)}assert.deepEqual(badRequests,[]);console.log('PASS '+mode+' publication immediately visible on separate browser, category and modal');
 const enabled=await probeDeployment({...probeOptions,mode:'enabled',fetchImpl:fixtureFetch(pubEnv,editEnv)});assert.equal(enabled.works,1);assert.equal(enabled.checks,16);
 await assert.rejects(probeDeployment({...probeOptions,mode:'enabled',fetchImpl:async(url,init)=>url===publicOrigin+'/api/catalog'?Response.json({role:'public',works:[{status:'draft'}]},{headers:{'Cache-Control':'no-store'}}):fixtureFetch(pubEnv,editEnv)(url,init)}),/unexpected records/);
 console.log('PASS '+mode+' enabled deployment read-only probe and draft leak negative control');
}finally{globalThis.fetch=originalFetch;if(browser)await browser.close();await runtime.dispose();await fs.rm(temp,{recursive:true,force:true})}
