import assert from 'node:assert/strict';
// Keep the test server and OTP generator on the same time step (no real timestamp dependency).
const testTime=Math.floor(Date.now()/30000)*30000+15000;
Date.now=()=>testTime;
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {randomBytes,createHmac} from 'node:crypto';
import {chromium,webkit} from 'playwright';
import {createEditorPages} from '../pages-editor.mjs';
import publicPages from '../pages-public.mjs';
const origin='https://editor.example.test',email='admin@example.test',password='fixture-password-only-1234';
const mode=process.argv[2]||'chromium',db=new DatabaseSync(':memory:');
for(const f of ['0000_initial.sql','0001_sessions.sql','0002_mfa.sql','0003_security_notifications.sql','0004_editor_sessions.sql','0005_cms.sql','0006_cms_operations.sql','0007_work_publications.sql','0008_work_recovery.sql','0009_backup_restore.sql','0010_editor_security.sql','0011_viewer_management.sql'])db.exec(readFileSync(new URL('../'+f,import.meta.url),'utf8'));
function prepare(sql){let args=[];return{bind(...a){args=a;return this},async first(){return db.prepare(sql).get(...args)},async run(){return{meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},execute(){return{results:db.prepare(sql).all(...args)}},async all(){return this.execute()}}}
const dir=new URL('../../dist/editor/',import.meta.url),files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css','/vendor/qrcode.js':'vendor/qrcode.js','/assets/artwork.webp':'assets/artwork.webp','/assets/archive-artwork.webp':'assets/archive-artwork.webp'};
const rand=()=>randomBytes(32).toString('base64url'),env={EDITOR_ORIGIN:origin,EDITOR_ADMIN_EMAIL:email,PORTFOLIO_EDITOR_ENABLED:'1',BOOTSTRAP_PASSWORD:rand(),MFA_BOOTSTRAP_CODE:rand(),MFA_ENCRYPTION_KEY:rand(),PASSWORD_PEPPER:rand(),SESSION_SECRET:rand(),PASSKEY_ENABLED:'1',DB:{prepare,batch:async a=>{db.exec('BEGIN');try{const r=a.map(x=>x.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}},BUCKET:{get:async id=>db.prepare('SELECT id FROM assets WHERE id=?').get(id)?{body:Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==','base64')),httpMetadata:{contentType:'image/png'}}:null,put:async()=>{},delete:async()=>{}},ASSETS:{fetch:async req=>{const name=files[new URL(req.url).pathname];if(!name)return new Response(null,{status:404});let data=readFileSync(new URL(name,dir));if(name==='index.html')data=Buffer.from(data.toString().replace(/<link[^>]*(?:fonts.googleapis.com|fonts.gstatic.com)[^>]*>/g,''));return new Response(data,{headers:{'Content-Type':name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.webp')?'image/webp':'text/html; charset=utf-8'}})}}};
const browser=await (mode==='chromium'?chromium:webkit).launch();
try{
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),page=await ctx.newPage(),app=createEditorPages();page.setDefaultTimeout(12000);
await page.route('**/*',async route=>{const req=route.request();if(new URL(req.url()).origin!==origin)return route.abort();const method=req.method(),headers=await req.allHeaders();const response=await app.fetch(new Request(req.url(),{method,headers,body:['GET','HEAD'].includes(method)?undefined:req.postDataBuffer()||undefined}),env);await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})});
if(mode==='chromium'){const cdp=await ctx.newCDPSession(page);await cdp.send('WebAuthn.enable');await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})}
const heading=async name=>page.getByRole('heading',{name,exact:true}).waitFor(),click=async sel=>page.locator(sel).click(),fill=async(name,v)=>page.locator('input[name="'+name+'"]').fill(v),submit=async sel=>click(sel+' [type=submit]');
function otp(key,offset=0){let v=0,b=0,out=[];for(const c of key){v=(v<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);b+=5;if(b>=8){out.push(v>>>(b-8)&255);b-=8}}const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)+offset));const h=createHmac('sha1',Buffer.from(out)).update(buf).digest();return String((h.readUInt32BE(h.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0')}
let testOtpKey;
async function enroll(){await heading('認証アプリ登録');await page.locator('#mfa-qr').waitFor({state:'visible'});const key=(await page.locator('.gate-inner code').textContent()).trim();testOtpKey=key;await fill('code',otp(key));await submit('#mfa-form');await heading('リカバリーコード');const codes=(await page.locator('.gate-inner pre').textContent()).trim().split('\n');assert.equal(codes.length,8);await page.locator('#recovery-save input[type=checkbox]').check();await submit('#recovery-save');await heading('作品管理');return codes}
const loginResponse=await page.goto(origin);assert.match(loginResponse.headers()['content-security-policy'],/frame-ancestors 'none'/);assert.match(loginResponse.headers()['content-security-policy'],/script-src 'self'/);await heading('管理者ログイン');assert.equal(await page.locator('input[name="email"]').count(),1);
for(const width of [320,375,390,440]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'horizontal scroll '+width)}
await click('#auth-mode');await heading('管理者の初回設定');await fill('email',email);await fill('password',password);await fill('confirmPassword',password);await fill('activationCode',env.BOOTSTRAP_PASSWORD);await submit('#auth-form');await heading('初回認証設定');await fill('code',env.MFA_BOOTSTRAP_CODE);await submit('#mfa-form');const codes=await enroll();

// Isolated UI fixture: exercise real server-side list path, no external Cloudflare.
const vmApp='11111111-1111-4111-8111-111111111111',vmPolicy='22222222-2222-4222-8222-222222222222',vmHost='viewer.example.test';
Object.assign(env,{VIEWER_MANAGEMENT_ENABLED:'1',VIEWER_CF_ACCOUNT_ID:'a'.repeat(32),VIEWER_CF_APP_ID:vmApp,VIEWER_CF_POLICY_ID:vmPolicy,VIEWER_CF_API_TOKEN:'mock-api-token-only'.repeat(2),VIEWER_PUBLIC_HOST:vmHost});
const realFetch=globalThis.fetch;globalThis.fetch=async(url,opt)=>{
 assert.equal(opt.method,'GET');assert.ok(String(url).startsWith('https://api.cloudflare.com/client/v4/accounts/'+env.VIEWER_CF_ACCOUNT_ID+'/access/'));
 if(String(url).includes('/usage?'))return Response.json({success:true,result:{apps:[{id:vmApp}],cross_account:[]},result_info:{total_count:1}});
 if(String(url).endsWith('/apps/'+vmApp))return Response.json({success:true,result:{id:vmApp,type:'self_hosted',domain:vmHost,policies:[{id:vmPolicy}],session_duration:'24h'}});
 return Response.json({success:true,result:{id:vmPolicy,name:'Viewers',decision:'allow',reusable:true,app_count:1,include:[{email:{email:'long-viewer-address-for-responsive-check@example.test'}},{email:{email:'two@example.test'}}],require:[],exclude:[]}});
};
await click('[data-action="cms-site"]');await heading('サイト設定');await click('[data-action="cms-viewers"]');await heading('閲覧者管理');
await page.locator('#viewer-add').waitFor({state:'visible'});assert.equal(await page.locator('.viewer-row').count(),2);
for(const width of [320,375,390,440]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'viewer horizontal scroll '+width)}
await page.setViewportSize({width:390,height:844});mkdirSync('cms-ux-screens',{recursive:true});await page.screenshot({path:'cms-ux-screens/viewers-'+mode+'.png'});
await click('#viewer-refresh');await page.locator('#viewer-add').waitFor({state:'visible'});
await fill('email','new@example.test');page.once('dialog',d=>d.accept());await submit('#viewer-add');await page.getByRole('heading',{name:'閲覧者の変更の再認証'}).waitFor();
await page.keyboard.press('Escape');await page.locator('#viewer-add input').waitFor({state:'visible'});
await page.getByRole('button',{name:'サイト設定に戻る',exact:true}).click();await heading('サイト設定');await click('[data-action="cms-works"]');await heading('作品管理');
globalThis.fetch=realFetch;
const publicOrigin='https://public.example.test';
const pubEnv={...env,PUBLIC_API_ORIGIN:publicOrigin,PUBLIC_FRONTEND_ORIGIN:publicOrigin,PORTFOLIO_PUBLIC_ENABLED:'1',PUBLIC_ACCESS_REQUIRED:'0',ASSETS:{fetch:async req=>{const name=files[new URL(req.url).pathname];if(!name)return new Response(null,{status:404});let data=readFileSync(new URL('../../dist/public/'+name,import.meta.url));if(name==='index.html')data=Buffer.from(data.toString().replace(/<link[^>]*(?:fonts.googleapis.com|fonts.gstatic.com)[^>]*>/g,''));return new Response(data,{headers:{'Content-Type':name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.webp')?'image/webp':'text/html; charset=utf-8'}})}}};
const viewer=await browser.newPage({viewport:{width:390,height:844}});
// Assert the browser uses same-origin credentials on each public API fetch in both engines.
await viewer.addInitScript(()=>{const original=window.fetch.bind(window);window.fetch=(input,init)=>{const request=new Request(input,init);const u=new URL(request.url);if(u.origin===location.origin&&u.pathname.startsWith('/api/')&&request.credentials!=='same-origin')return Promise.reject(new Error('Public API omitted same-origin credentials'));return original(input,init)}});
// Chromium exposes Cookie on intercepted HTTPS requests; WebKit's routed synthetic origin does not reliably do so.
if(mode==='chromium')await viewer.context().addCookies([{name:'CF_Authorization',value:'fixture-access-cookie',url:publicOrigin,httpOnly:true,secure:true,sameSite:'Lax'}]);
await viewer.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());if(url.origin!==publicOrigin)return route.abort();const headers=await req.allHeaders();if(mode==='chromium'&&url.pathname.startsWith('/api/')&&!/(?:^|;\s*)CF_Authorization=fixture-access-cookie(?:;|$)/.test(headers.cookie||''))return route.fulfill({status:403,body:'Access cookie is missing'});const response=await publicPages.fetch(new Request(req.url(),{method:req.method(),headers}),pubEnv);await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})});
// UI update: check default fixed page copy and footer before editing CMS.
await viewer.goto(publicOrigin+'/?page=about');await viewer.getByText('Copyright & AI Policy',{exact:true}).waitFor();await viewer.locator('.header .identity-byline').waitFor();assert.equal(await viewer.locator('.header .identity-byline').textContent(),'YUKI OYAMA / Graphic Designer');await viewer.locator('.footer .home-page-top').click();assert.equal(await viewer.evaluate(()=>window.scrollY),0);await viewer.getByText(/個人・法人を問わず/).waitFor();await viewer.getByText('© YUKI OYAMA',{exact:true}).waitFor();
await viewer.goto(publicOrigin+'/?page=contact');await viewer.getByText(/3営業日/).waitFor();await viewer.getByText('制作内容・ご希望の納期・ご予算などを添えて、お気軽にご連絡ください。',{exact:true}).waitFor();await viewer.locator('.footer .home-page-top').waitFor();for(const width of [320,375,390,440,1280]){await viewer.setViewportSize({width,height:844});assert(await viewer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert(await viewer.locator('.header .identity-logo').evaluate(el=>el.getBoundingClientRect().right<=document.querySelector('.header .menu-button').getBoundingClientRect().left));}await viewer.setViewportSize({width:390,height:844});await viewer.locator('#site-menu-button').click();await viewer.locator('#site-menu .identity-byline').waitFor({state:'visible'});assert.equal(await viewer.locator('#site-menu .identity-byline').textContent(),'YUKI OYAMA / Graphic Designer');await viewer.locator('#site-menu .menu-close').click();await viewer.getByRole('link',{name:'Instagram',exact:true}).waitFor();
await click('[data-action="cms-pages"]');await heading('ページ管理');
await click('[data-cms-action="edit"][data-id="contact"]');await heading('ページを編集');
assert.equal(await page.locator('[data-cms-field="field:contactGuidance"]').inputValue(),'制作内容・ご希望の納期・ご予算などを添えて、お気軽にご連絡ください。');await page.locator('[data-cms-field="field:contactGuidance"]').fill('ご依頼案内テスト');await page.locator('[data-cms-field="field:responseNote"]').fill('返信テスト');
await click('[data-cms-action="social-add"]');await page.locator('[data-cms-social="1"][data-key="name"]').fill('Example SNS');await page.locator('[data-cms-social="1"][data-key="url"]').fill('https://example.test/social');await page.locator('[data-cms-social="1"][data-key="visible"]').uncheck();await click('[data-cms-action="social-up"][data-index="1"]');
await click('[data-cms-action="save"]');await heading('ページ管理');
await viewer.reload();await viewer.getByText(/3営業日/).waitFor();assert.equal(await viewer.getByText('返信テスト',{exact:true}).count(),0);
await click('[data-cms-action="edit"][data-id="contact"]');assert.equal(await page.locator('[data-cms-social="0"][data-key="name"]').inputValue(),'Example SNS');await click('[data-cms-action="publish"]');await heading('ページ管理');
await viewer.reload();await viewer.getByText('返信テスト',{exact:true}).waitFor();await viewer.getByText('ご依頼案内テスト',{exact:true}).waitFor();assert.equal(await viewer.getByRole('link',{name:'Example SNS'}).count(),0);const safeContact=(await (await publicPages.fetch(new Request(publicOrigin+'/api/cms'),pubEnv)).json()).pages.find(p=>p.id==='contact');assert.equal(safeContact.fields.socialLinks.length,1);assert.equal(safeContact.fields.socialLinks[0].name,'Instagram');
for(const width of [320,375,390,440]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'page manager width '+width)}
await click('[data-cms-action="edit"][data-id="about"]');await heading('ページを編集');assert.match(await page.locator('[data-cms-field="field:profile"]').inputValue(),/大山/);await click('[data-cms-action="back"]');await heading('ページ管理');
await click('[data-cms-action="new"]');await heading('ページを追加');
await page.locator('[data-cms-field="title"]').fill('NEWS');await page.locator('[data-cms-field="slug"]').fill('news');
await page.locator('#cms-add-type').selectOption('text');await click('[data-cms-action="add-block"]');await page.locator('[data-cms-block="0"][data-key="text"]').fill('Only draft until published');
await page.locator('#cms-add-type').selectOption('heading');await click('[data-cms-action="add-block"]');await page.locator('[data-cms-block="1"][data-key="text"]').fill('Heading');
await click('[data-cms-action="up"][data-index="1"]');assert.equal(await page.locator('[data-cms-block="0"][data-key="text"]').inputValue(),'Heading');
await click('[data-cms-action="preview"]');await heading('プレビュー');await page.getByText('Only draft until published',{exact:true}).waitFor();await click('[data-cms-action="preview-back"]');
await click('[data-cms-action="save"]');await heading('ページ管理');await page.getByText('NEWS',{exact:true}).waitFor();
await viewer.goto(publicOrigin+'/?page=news');await viewer.getByRole('heading',{name:'NOT FOUND'}).waitFor();assert.equal(await viewer.getByText('Only draft until published',{exact:true}).count(),0);
await page.getByRole('button',{name:/NEWS/}).click();await heading('ページを編集');await click('[data-cms-action="publish"]');await heading('ページ管理');
await viewer.reload();await viewer.getByRole('heading',{name:'NEWS',exact:true}).waitFor();await viewer.getByText('Only draft until published',{exact:true}).waitFor();
await click('[data-action="cms-menu"]');await heading('メニュー管理');await click('[data-cms-action="menu-add"]');const idx=4;await page.locator('[data-cms-menu="'+idx+'"][data-key="label"]').fill('NEWS');const value=await page.locator('[data-cms-menu="'+idx+'"][data-key="target"] option').filter({hasText:'NEWS'}).getAttribute('value');await page.locator('[data-cms-menu="'+idx+'"][data-key="target"]').selectOption(value);await click('[data-cms-action="menu-publish"]');
await page.getByText('公開しました',{exact:true}).waitFor();
await viewer.goto(publicOrigin);await viewer.locator('#site-menu-button').click();await viewer.getByRole('button',{name:'NEWS',exact:true}).click();await viewer.getByRole('heading',{name:'NEWS',exact:true}).waitFor();
await viewer.goBack();await viewer.locator('#site-menu-button').waitFor();assert.equal(await viewer.getByRole('heading',{name:'NEWS',exact:true}).count(),0);
await click('[data-action="cms-pages"]');await heading('ページ管理');await page.getByRole('button',{name:/NEWS/}).click();await heading('ページを編集');
await page.locator('[data-cms-field="title"]').fill('Unsaved edit');
await page.getByText('復旧データを保存済み',{exact:true}).waitFor();
page.once('dialog',d=>d.accept());await click('[data-cms-action="back"]');await heading('ページ管理');
await click('[data-cms-action="recovery"]');await page.getByRole('heading',{name:'編集中データの復旧'}).waitFor();page.once('dialog',d=>d.accept());await click('[data-ops="recover"]');await heading('ページを編集');assert.equal(await page.locator('[data-cms-field="title"]').inputValue(),'Unsaved edit');
await click('[data-cms-action="save"]');await heading('ページ管理');await page.getByRole('button',{name:/Unsaved edit/}).click();await heading('ページを編集');await click('[data-cms-action="history-page"]');await page.getByRole('heading',{name:'変更履歴'}).waitFor();page.once('dialog',d=>d.accept());await page.locator('[data-ops="restore-version"]').last().click();await page.locator('[data-cms-field="title"]').waitFor();await page.waitForFunction(()=>document.querySelector('[data-cms-field="title"]').value==='NEWS');await click('[data-cms-action="back"]');
const asset='11111111-1111-1111-1111-111111111111';db.prepare('INSERT INTO assets(id,mime,width,height,created_at) VALUES(?,?,?,?,?)').run(asset,'image/png',210,297,0);
await click('[data-action="cms-media"]');await heading('メディア管理');await click('[data-cms-action="media-meta"]');await page.locator('#media-name').fill('Shared poster');await page.locator('#media-alt').fill('Poster');await click('[data-ops="save-media"]');await page.getByText('Shared poster',{exact:true}).waitFor();
await click('[data-action="cms-pages"]');await page.getByRole('button',{name:/NEWS/}).click();await page.locator('#cms-add-type').selectOption('image');await click('[data-cms-action="add-block"]');await click('[data-cms-action="pick-image"]');await click('[data-ops="pick"]');assert.equal(await page.locator('[data-cms-block="2"][data-key="alt"]').inputValue(),'Poster');await click('[data-cms-action="save"]');await heading('ページ管理');
await click('[data-action="cms-media"]');await heading('メディア管理');for(const width of [320,375,390,440]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'media width '+width)}
await click('[data-action="cms-works"]');await heading('作品管理');await click('[data-action="new"]');await heading('作品を追加');
assert.equal(await page.locator('[data-ux-jump][data-ready="false"]').count(),3);await click('[data-ux-jump="title"]');assert(await page.locator('[data-field="title"]').evaluate(el=>el===document.activeElement));
for(const width of [320,375,390,440,1280]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'work editor width '+width)}await page.setViewportSize({width:390,height:844});
await click('[data-action="publish"]');await page.locator('#save-error').filter({hasText:'作品名を入力してください。'}).waitFor();await click('[data-action="cms-work-media"]');await click('[data-ops="pick"]');await page.locator('.image-tap[aria-pressed="true"]').waitFor();assert.equal(await page.locator('.image-tap img').getAttribute('data-asset'),asset);

await page.locator('[data-field="title"]').fill('Public poster');await page.locator('[data-choice="graphic"]').check();assert.equal(await page.locator('[data-ux-jump][data-ready="true"]').count(),3);mkdirSync('cms-ux-screens',{recursive:true});await page.screenshot({path:'cms-ux-screens/'+mode+'-work-editor-390.png',fullPage:true});await click('[data-action="publish"]');await heading('作品管理');
const publicCatalog=()=>viewer.evaluate(async()=>await (await fetch('/api/catalog')).json());
assert.equal((await publicCatalog()).works[0].title,'Public poster');
await page.getByRole('button',{name:/Public poster/}).click();await heading('作品を編集');
await page.locator('[data-field="title"]').fill('Edited poster draft');await click('[data-action="save-draft"]');await heading('作品管理');await page.getByText('公開中・変更未反映',{exact:true}).waitFor();await click('[data-ux-filter="changed"]');assert.equal(await page.locator('#work-list .admin-row:not([hidden])').count(),1);await click('[data-ux-filter="draft"]');assert.equal(await page.locator('#work-list .admin-row:not([hidden])').count(),0);await click('[data-ux-filter="all"]');await page.locator('#ux-work-search').fill('nonexistent');assert(await page.locator('#ux-work-empty').isVisible());await click('[data-ux-action="clear-search"]');await page.getByRole('button',{name:/Edited poster draft/}).waitFor();
assert.equal((await publicCatalog()).works[0].title,'Public poster');
await page.getByRole('button',{name:/Edited poster draft/}).click();await click('[data-action="work-preview-live"]');await page.getByText('Public poster',{exact:true}).waitFor();await page.locator('dialog .close').click();
await click('[data-action="publish"]');await heading('作品管理');assert.equal((await publicCatalog()).works[0].title,'Edited poster draft');
await page.getByRole('button',{name:/Edited poster draft/}).click();await page.getByText('公開状態・削除',{exact:true}).click();page.once('dialog',d=>d.accept());await click('[data-action="work-unpublish"]');await heading('作品管理');assert.equal((await publicCatalog()).works.length,0);await page.getByRole('button',{name:/Edited poster draft/}).waitFor();

await click('[data-action="new"]');await heading('作品を追加');
let failOnce=true;await page.route('**/api/work-recovery',async route=>{if(failOnce&&route.request().method()==='PUT'){failOnce=false;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fixture offline'})})}else await route.fallback()});
await page.locator('[data-field="title"]').fill('Incomplete recovered work');
await page.locator('#work-recovery-status').filter({hasText:'自動保存失敗'}).waitFor();
await click('[data-action="work-recovery-now"]');await page.locator('#work-recovery-status').filter({hasText:'復旧データを保存済み'}).waitFor();
assert.equal((await publicCatalog()).works.length,0);
assert.equal(db.prepare('SELECT count(*) n FROM work_recovery').get().n,1);
// Reload and authenticate again: the recovery is server-side, not local browser storage.
page.once('dialog',d=>d.accept());await page.reload();await heading('管理者ログイン');await fill('email',email);await fill('password',password);await submit('#auth-form');await heading('二要素認証');await fill('code',otp(testOtpKey,1));await submit('#mfa-form');await heading('作品管理');
await click('[data-action="work-recovery-list"]');await page.getByRole('heading',{name:'作品の復旧データ'}).waitFor();page.once('dialog',d=>d.accept());await click('[data-work-recovery="resume"]');await heading('作品を追加');assert.equal(await page.locator('[data-field="title"]').inputValue(),'Incomplete recovered work');assert.equal(await page.locator('[data-choice="graphic"]').isChecked(),false);
await click('[data-action="cms-work-media"]');await click('[data-ops="pick"]');await page.locator('.image-tap[aria-pressed="true"]').waitFor();
const asset2='77777777-7777-7777-7777-777777777777';db.prepare('INSERT INTO assets(id,mime,width,height,created_at) VALUES(?,?,?,?,?)').run(asset2,'image/png',297,210,1);
await click('[data-action="cms-work-media"]');await click('[data-ops="pick"][data-id="'+asset2+'"]');await page.locator('.image-tap').nth(1).waitFor();await page.locator('.image-edit').nth(1).click();await page.locator('textarea[data-prop="caption"]').fill('Recovery detail note');
await page.locator('#work-recovery-status').filter({hasText:'復旧データを保存済み'}).waitFor();
page.once('dialog',d=>d.accept());await click('[data-action="cancel-edit"]');await heading('作品管理');
await click('[data-action="work-recovery-list"]');page.once('dialog',d=>d.accept());await click('[data-work-recovery="resume"]');await heading('作品を追加');
assert.deepEqual(await page.locator('.image-tap img').evaluateAll(imgs=>imgs.map(i=>i.getAttribute('data-asset'))),[asset,asset2]);assert.equal(await page.locator('.image-tap[aria-pressed="true"] img').getAttribute('data-asset'),asset);
await page.locator('.image-edit').nth(1).click();assert.equal(await page.locator('textarea[data-prop="caption"]').inputValue(),'Recovery detail note');
await page.locator('[data-choice="graphic"]').check();await click('[data-action="save-draft"]');await heading('作品管理');await page.getByRole('button',{name:/Incomplete recovered work/}).waitFor();
assert.equal(db.prepare('SELECT count(*) n FROM work_recovery').get().n,0);assert.equal((await publicCatalog()).works.length,0);

await click('[data-action="cms-site"]');await heading('サイト設定');
for(const width of [320,375,390,440]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'settings width '+width)}
await page.locator('[data-site-field="siteName"]').fill('Test Designer');await page.locator('[data-site-field="title"]').fill('Test site title');await page.locator('[data-site-field="description"]').fill('Test SEO description');await page.locator('[data-site-field="copyright"]').fill('© Test Designer');
await click('[data-site-action="choose-image"]');await click('[data-ops="pick"][data-id="'+asset2+'"]');
await click('[data-site-action="save"]');await page.getByText('保存しました',{exact:true}).waitFor();
await viewer.goto(publicOrigin);assert.equal(await viewer.title(),'WORKS — Portfolio');await viewer.getByText('© YUKI OYAMA',{exact:true}).waitFor();
page.once('dialog',d=>d.accept());await click('[data-site-action="publish"]');await page.getByText('公開しました',{exact:true}).waitFor();
await viewer.reload();assert.equal(await viewer.title(),'Test site title');assert.equal(await viewer.locator('meta[name="description"]').getAttribute('content'),'Test SEO description');assert.equal(await viewer.locator('meta[property="og:image"]').getAttribute('content'),publicOrigin+'/api/assets/'+asset2);await viewer.getByText('© Test Designer',{exact:true}).waitFor();assert.equal(await viewer.locator('meta[name="robots"]').getAttribute('content'),'noindex,nofollow');
await click('[data-action="cms-pages"]');await page.getByRole('button',{name:/NEWS/}).click();await page.getByText('検索・SNS共有設定（任意）',{exact:true}).click();await page.locator('[data-cms-field="seo:title"]').fill('News custom title');await page.locator('[data-cms-field="seo:description"]').fill('News SEO description');await click('[data-cms-action="publish"]');await heading('ページ管理');
await viewer.goto(publicOrigin+'/?page=news');assert.equal(await viewer.title(),'News custom title');assert.equal(await viewer.locator('meta[name="description"]').getAttribute('content'),'News SEO description');
await click('[data-action="cms-works"]');await page.getByRole('button',{name:/Incomplete recovered work/}).click();await page.getByText('検索・SNS共有設定（任意）',{exact:true}).click();await page.locator('[data-meta="seoTitle"]').fill('Work SEO custom');await page.locator('[data-meta="seoDescription"]').fill('Work SEO description');await click('[data-action="publish"]');await heading('作品管理');
await viewer.goto(publicOrigin);await viewer.getByRole('button',{name:/Incomplete recovered work/}).click();assert.equal(await viewer.title(),'Work SEO custom');assert.equal(await viewer.locator('meta[name="description"]').getAttribute('content'),'Work SEO description');const workURL=viewer.url();assert.equal(await viewer.locator('link[rel="canonical"]').getAttribute('href'),workURL);await viewer.locator('.detail-categories button').first().waitFor();const selectedCategory=await viewer.locator('.detail-categories button').first().textContent();await viewer.locator('.detail-categories button').first().click();await viewer.locator('#modal').waitFor({state:'hidden'});await viewer.waitForURL(u=>u.searchParams.get('category')===selectedCategory);await viewer.locator('.nav button[data-tag="'+selectedCategory+'"][aria-pressed="true"]').waitFor();assert.equal(new URL(viewer.url()).searchParams.get('category'),selectedCategory);assert.equal(new URL(viewer.url()).searchParams.has('work'),false);assert.equal(await viewer.evaluate(()=>window.scrollY),0);
await viewer.goBack();await viewer.locator('.nav button[data-tag="all"][aria-pressed="true"]').waitFor();assert.equal(new URL(viewer.url()).searchParams.has('work'),false);
for(const width of [320,375,390,440,1280]){await viewer.setViewportSize({width,height:844});assert(await viewer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(await viewer.locator('.works-sticky').evaluate(el=>getComputedStyle(el).position),'sticky')}
await viewer.goto(workURL);assert.equal(await viewer.title(),'Work SEO custom');assert.equal(await viewer.locator('meta[name="description"]').getAttribute('content'),'Work SEO description');assert.equal(await viewer.locator('meta[property="og:image"]').getAttribute('content'),publicOrigin+'/api/assets/'+asset);
await click('[data-action="cms-site"]');await click('[data-backup-action="open"]');await heading('バックアップ');
const detached='88888888-8888-8888-8888-888888888888';db.prepare('INSERT INTO assets(id,mime,width,height,created_at) VALUES(?,?,?,?,?)').run(detached,'image/png',1,1,0);
const beforeBackup=db.prepare('SELECT published_payload,publication_revision FROM catalog WHERE id=1').get(),beforeCMS=db.prepare('SELECT published_json FROM cms_state WHERE id=1').get();
await click('[data-backup-action="create"]');await page.getByText('バックアップをダウンロード',{exact:true}).waitFor();
const downloadReady=page.waitForEvent('download');await page.locator('#backup-download a').click();const downloaded=await downloadReady;assert.equal(await downloaded.failure(),null);const archive=readFileSync(await downloaded.path());
assert(archive.subarray(0,19).toString().startsWith('PORTFOLIO-BACKUP-1'));
const damaged=Buffer.from(archive);damaged[damaged.length-1]^=1;
await page.locator('#backup-file').setInputFiles({name:'bad.pfbackup',mimeType:'application/octet-stream',buffer:damaged});
await page.getByText('画像が破損しています。復元できません。',{exact:true}).waitFor();
assert(await page.locator('#backup-restore').isDisabled());
await page.locator('#backup-file').setInputFiles({name:'good.pfbackup',mimeType:'application/octet-stream',buffer:archive});
await page.getByText('ファイルの検証が完了しました。',{exact:true}).waitFor();
db.prepare('DELETE FROM assets WHERE id=?').run(detached);const assetsBefore=db.prepare('SELECT COUNT(*) n FROM assets').get().n;
page.once('dialog',d=>d.accept());await click('#backup-restore');try{await page.getByText(/復元完了：作品/).waitFor()}catch(e){console.error('Backup UI status:',await page.locator('#backup-status').textContent());throw e}
assert.equal(db.prepare('SELECT COUNT(*) n FROM assets').get().n,assetsBefore+1);assert.deepEqual(db.prepare('SELECT published_payload,publication_revision FROM catalog WHERE id=1').get(),beforeBackup);assert.deepEqual(db.prepare('SELECT published_json FROM cms_state WHERE id=1').get(),beforeCMS);
// Run UX-specific checks with illustrative fixture content, never production data.
await click('[data-action="cms-site"]');await click('[data-ux-action="tools"]');await heading('運用・認証');
assert.equal(await page.locator('[data-action="passkey-register"]').count(),1);assert.equal(await page.locator('[data-action="passkey-manage"]').count(),1);assert.equal(await page.locator('[data-action="recovery-rotate"]').count(),1);
await page.screenshot({path:'cms-ux-screens/'+mode+'-operations-390.png',fullPage:true});
await click('[data-action="editor-sessions"]');await heading('ログイン中の端末');assert.equal(await page.getByText('現在の端末',{exact:true}).count(),1);
page.once('dialog',d=>d.accept());await click('#logout-all');await page.getByRole('heading',{name:'全端末ログアウトの再認証'}).waitFor();
assert.equal(await page.locator('#step-password input').count(),3);await page.evaluate(()=>modal.close());await click('#sessions-back');await heading('運用・認証');
await click('[data-action="cms-works"]');
await page.evaluate(async()=>{const samples=[['fixture-a','Paper studies','editorial','a','#e5dbce'],['fixture-b','Blue type','graphic','b','#d9e0e7'],['fixture-c','Objects & forms','packaging','c','#dce1d8']].map(([id,title,tag,art,paper])=>({id,title,client:'Fixture studio',tags:[tag],thumb:{art,paper},status:'draft',blocks:[]}));await workCommit('import',{works:samples});renderAdmin()});
await page.locator('#ux-work-search').fill('ｐａｐｅｒ');assert.equal(await page.locator('#work-list .admin-row:not([hidden])').count(),1);await click('[data-ux-action="clear-search"]');
await page.locator('#ux-work-search').fill('Fixture studio');assert.equal(await page.locator('#work-list .admin-row:not([hidden])').count(),3);
await click('[data-action="work-sort-start"]');assert.equal(await page.locator('#work-list .admin-row').count(),5);assert.equal(await page.locator('#ux-work-search').count(),0);await click('[data-action="work-sort-cancel"]');
for(const width of [320,375,390,440,1280]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'work list width '+width);assert(await page.locator('[data-action="new"]').evaluate(el=>el.getBoundingClientRect().height>=44));if(width===390||width===1280)await page.screenshot({path:'cms-ux-screens/'+mode+'-works-'+width+'.png',fullPage:true})}
await page.setViewportSize({width:390,height:844});await click('[data-action="cms-pages"]');await heading('ページ管理');await page.screenshot({path:'cms-ux-screens/'+mode+'-pages-390.png',fullPage:true});
console.log('PASS '+mode+' work search, status filters, complete reorder list, validation, required state and responsive layout');
console.log('PASS '+mode+' backup round trip, corrupted archive rejection and public snapshot isolation');
console.log('PASS '+mode+' site settings, draft isolation, SEO, OG images, page and work metadata');
console.log('PASS '+mode+' work recovery, failure retry, re-login, image order, cover, caption and cleanup');
console.log('PASS '+mode+' work draft isolation, published preview, explicit publication and unpublish');
console.log('PASS '+mode+' recovery, history and media picker on pages and works');
console.log('PASS '+mode+' CMS pages, fixed content, block edit/reorder, preview, private draft, publish, menu and browsing');
}finally{await browser.close()}
