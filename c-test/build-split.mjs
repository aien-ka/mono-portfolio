import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const front=path.dirname(fileURLToPath(import.meta.url)),backend=path.join(front,'backend'),require=createRequire(path.join(backend,'package.json'));
const {build}=require('esbuild');
const role=process.argv[2]||'all',outRoot=path.resolve(process.argv[3]||path.join(front,'dist'));
if(!['public','editor','all'].includes(role))throw Error('Usage: node c-test/build-split.mjs [public|editor|all] [new-output-root]');
const source=await fs.readFile(path.join(front,'app.js'),'utf8'),html=await fs.readFile(path.join(front,'index.html'),'utf8'),css=await fs.readFile(path.join(front,'style.css'),'utf8');
const editorSecurity=await fs.readFile(path.join(front,'editor-security.js'),'utf8');
const viewerEditor=await fs.readFile(path.join(front,'viewer-editor.js'),'utf8');
const editorUX=await fs.readFile(path.join(front,'editor-ux.js'),'utf8');
const backupEditor=await fs.readFile(path.join(front,'backup-editor.js'),'utf8');
const workEditor=await fs.readFile(path.join(front,'work-editor.js'),'utf8');
const cmsView=await fs.readFile(path.join(front,'cms-view.js'),'utf8'),cmsEditor=await fs.readFile(path.join(front,'cms-editor.js'),'utf8'),cmsStyle=await fs.readFile(path.join(front,'cms-view.css'),'utf8'),cmsEditorStyle=await fs.readFile(path.join(front,'cms-editor.css'),'utf8');
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a+start.length);if(a<0||b<a)throw Error('Shared source changed: '+start);return source.slice(a,b)}
function replaceOne(s,a,b){if(s.split(a).length!==2)throw Error('Expected exactly one match: '+a);return s.replace(a,b)}
function applyCmsView(a){
 a=replaceOne(a,"const page=['about','contact'].includes(p.get('page'))?p.get('page'):'home';","const requested=p.get('page'),page=requested&&requested!=='home'?requested:'home';");
 a=replaceOne(a,"if(!['home','about','contact'].includes(page))return;","if(!cmsKnown(page))return;");
 a=replaceOne(a,"if(!['home','about','contact'].includes(view))return;","if(!cmsKnown(view)&&view!=='missing')return;");
 a=replaceOne(a,"function menuMarkup(){const current=urlState().page;return '<dialog id=\"site-menu\" class=\"site-menu\" aria-label=\"サイトメニュー\"><div class=\"menu-frame\"><header class=\"menu-header\"><button class=\"logo menu-logo\" data-action=\"home\" aria-label=\"WORKS ホーム\">WORKS</button><button type=\"button\" class=\"menu-close\" data-action=\"menu-close\" aria-label=\"メニューを閉じる\"></button></header><nav class=\"menu-main\" aria-label=\"サイトメニュー\">'+[['home','WORKS'],['about','ABOUT'],['contact','CONTACT']].map(([k,label])=>'<button class=\"menu-link\" data-action=\"page-'+k+'\" '+(current===k?'aria-current=\"page\"':'')+'>'+label+'</button>').join('')+'<a class=\"menu-link\" href=\"'+esc(safeURL(pageSettings.shop)||PAGE_DEFAULTS.shop)+'\" data-shop-link>SHOP</a></nav><div class=\"menu-controls\"><button data-action=\"manage\">作品管理</button><button data-action=\"logout\">ログアウト</button></div></div></dialog>'}\n","function menuMarkup(){const current=urlState().page;return '<dialog id=\"site-menu\" class=\"site-menu\" aria-label=\"サイトメニュー\"><div class=\"menu-frame\"><header class=\"menu-header\"><button class=\"logo menu-logo\" data-action=\"home\" aria-label=\"WORKS ホーム\">WORKS</button><button type=\"button\" class=\"menu-close\" data-action=\"menu-close\" aria-label=\"メニューを閉じる\"></button></header><nav class=\"menu-main\" aria-label=\"サイトメニュー\">'+cmsMenuLinks(current)+'</nav><div class=\"menu-controls\"><button data-action=\"manage\">作品管理</button><button data-action=\"logout\">ログアウト</button></div></div></dialog>'}\n");
 a=replaceOne(a,"function renderInfoPage(page){view=page;menu=false;const body=page==='about'?aboutMarkup():'<section class=\"info-section contact-section\"><p>お仕事のご依頼・お問い合わせ</p><a class=\"email-link\" href=\"mailto:'+esc(pageSettings.email)+'\">'+esc(pageSettings.email)+'</a><a class=\"instagram-link\" href=\"'+esc(safeURL(pageSettings.instagram)||PAGE_DEFAULTS.instagram)+'\" aria-label=\"Instagram\"><span class=\"instagram-camera\" aria-hidden=\"true\"><span></span></span></a></section>';app.innerHTML='<section class=\"shell home-shell info-shell\">'+publicHeader()+menuMarkup()+'<div class=\"info-content\"><h1>'+page.toUpperCase()+'</h1>'+body+'</div></section>'}","function renderInfoPage(page){view=cmsKnown(page)?page:'missing';menu=false;const p=cmsPage(page),body=cmsPageBody(page,p);app.innerHTML='<section class=\"shell home-shell info-shell\">'+publicHeader()+menuMarkup()+'<div class=\"info-content\"><h1>'+esc(p?.title||(['about','contact'].includes(page)?page.toUpperCase():'NOT FOUND'))+'</h1>'+body+'</div></section>'}");
 a=replaceOne(a,'<span class="copyright">© YUKI OYAMA</span>','<span class="copyright">'+ "'+esc(cmsCopyright())+'" +'</span>');
 a=replaceOne(a,"'<section class=\"shell home-shell\">'+publicHeader()+menuMarkup()+'<nav class=\"nav\"","'<section class=\"shell home-shell\">'+menuMarkup()+'<div class=\"works-sticky\">'+publicHeader()+'<nav class=\"nav\"");
 a=replaceOne(a,"</nav><div class=\"grid\">","</nav></div><div class=\"grid\">");
 a=replaceOne(a,"このカテゴリーの作品はまだありません。","COMING SOON");
 a=replaceOne(a,"</h2></header><div class=\"gallery\">","</h2>'+cmsDetailTags(w,preview)+'</header><div class=\"gallery\">");
 a=replaceOne(a,"routeClosing=false});\nmodal.addEventListener('click'","routeClosing=false;if(cmsPendingCategory){tag=cmsPendingCategory;cmsPendingCategory='';limit=10;writeRoute();renderHome();window.scrollTo(0,0);$('.nav button.selected')?.focus({preventScroll:true})}});\nmodal.addEventListener('click'");
 a=replaceOne(a,"if(e.target.closest?.('.page-top'))","const category=e.target.closest?.('[data-detail-category]');if(category&&TAGS.includes(category.dataset.detailCategory)){cmsPendingCategory=category.dataset.detailCategory;routeClosing=true;modal.close();return}if(e.target.closest?.('.page-top'))");
 a=replaceOne(a,"+'</h1>'+body+'</div></section>'}","+'</h1>'+body+'</div>'+cmsInfoFooter()+'</section>'}");
 a=replaceOne(a,"aboutParagraphs(s.profile)+'<div class=\"about-activities\">'","aboutParagraphs(s.profile)+aboutParagraphs(s.acceptance===undefined?CMS_UI_DEFAULTS.acceptance:s.acceptance)+'<div class=\"about-activities\">'");
 a=replaceOne(a,"<button class=\"logo\" data-action=\"home\" aria-label=\"WORKS ホーム\">WORKS</button>","<button class=\"logo identity-logo\" data-action=\"home\" aria-label=\"WORKS ホーム\">'+cmsLogoMarkup()+'</button>");
 a=replaceOne(a,"<button class=\"logo menu-logo\" data-action=\"home\" aria-label=\"WORKS ホーム\">WORKS</button>","<button class=\"logo menu-logo identity-logo\" data-action=\"home\" aria-label=\"WORKS ホーム\">'+cmsLogoMarkup()+'</button>");
 return a;
}
function compilePublic(){
 const head=section("'use strict';","const API=")+"const API=location.origin+'/api';\n"+section("const esc=","let works=")+"let works=[],tag='all',view='loading',menu=false,toastTimer,limit=10,routeClosing=false;\n"+section("let assetCache=","function createPageRecord(")+section("function splitCatalog(","async function savePageSettings(");
 const read=`async function api(path){
  if(path!=='/catalog'&&path!=='/cms'&&!/^\\/assets\\/[a-f0-9-]{36}$/.test(path))throw Error('公開API以外は使用できません。');
  // Cloudflare Access uses the same-origin authentication cookie for every API request.
  const r=await fetch(API+path,{method:'GET',cache:'no-store',credentials:'same-origin',redirect:'error'});
  if(!r.ok)throw Error('作品を読み込めませんでした。');return r;
 }
 async function dbRead(){const r=await api('/catalog'),c=await r.json();if(c.role!=='public'||!Array.isArray(c.works))throw Error('公開APIの接続を確認してください。');const list=splitCatalog(c.works.filter(w=>w?.status==='published'));cmsSetPublic(await (await api('/cms')).json());return list}
 `;
 const render=applyCmsView(section("function loadAsset(","function setMeta(").replace("||!viewerToken","")+section("function thumbMarkup(","async function finishAdminLogin("));
 let clean=replaceOne(render,'<div class="menu-controls"><button data-action="manage">作品管理</button><button data-action="logout">ログアウト</button></div>','');
 clean=replaceOne(clean,"function renderHome(){","function renderHome(){cmsBrowserTitle();");
 clean=replaceOne(clean,"history[push?'pushState':'replaceState']({portfolioModal:!!id&&push},'',u)","history[push?'pushState':'replaceState']({portfolioModal:!!id&&push},'',u);cmsBrowserTitle()");
 clean=replaceOne(clean,"window.addEventListener('popstate',()=>{","window.addEventListener('popstate',()=>{cmsBrowserTitle();");
 const events=`app.addEventListener('click',e=>{
 if(e.target.closest('[data-shop-link]')&&menu){setMenu(false);return}const button=e.target.closest('button');if(!button||button.disabled)return;const a=button.dataset.action;
 if(button.dataset.tag){menu=false;tag=button.dataset.tag;limit=10;writeRoute();renderHome();return}if(button.dataset.work){const w=works.find(x=>x.id===button.dataset.work&&x.status==='published');if(w)detail(w,false,button);return}
 switch(a){case 'home-page-top':window.scrollTo(0,0);break;case 'home':if(menu)setMenu(false);navigatePage('home',{reset:true});break;case 'more':{const y=window.scrollY;limit+=10;renderHome();window.scrollTo(0,y);break}case 'menu':setMenu(!menu);break;case 'menu-close':setMenu(false);break;case 'page-home':case 'page-about':case 'page-contact':navigatePage(a.slice(5));break;case 'cms-route':navigatePage(button.dataset.page);break;case 'retry-public':startPublic();break}
 });
 async function startPublic(){view='loading';app.innerHTML='<div class="loading">Loading…</div>';try{works=await dbRead();renderHome()}catch{app.innerHTML='<section class="shell"><p>作品を読み込めませんでした。</p><button class="secondary" type="button" data-action="retry-public">再読み込み</button></section>'}}
 startPublic();
 `;
 const result=head+cmsView+read+clean+events;
 if(/sessionStorage|localStorage|adminToken|viewerToken|data-action="manage"|data-action="logout"|\/mfa\/|\/upload|\/login|\/passkey\//.test(result))throw Error('Public bundle contains restricted operation');
 return result;
}
function compileEditor(){
 let a=replaceOne(source,'const API="https://works-portfolio-auth-20261229.lastlatte256.chatgpt.site"+\'/api\';',"const API=location.origin+'/api';");
 a=replaceOne(a,"works-portfolio-shared-session-v1","works-portfolio-editor-session-v1");
 a=replaceOne(a,"const headers={};if(auth","const headers={'X-Requested-With':'XMLHttpRequest'};if(auth");
 a=replaceOne(a,"headers:{Authorization:'Bearer '+token},cache:'no-store'","headers:{Authorization:'Bearer '+token,'X-Requested-With':'XMLHttpRequest'},cache:'no-store',credentials:'same-origin',redirect:'error'");
 a=replaceOne(a,"cache:'no-store'})}catch{throw Error('認証サーバーに接続できません。時間をおいて再試行してください。')","cache:'no-store',credentials:'same-origin',redirect:'error'})}catch{throw Error('編集サイトの認証または通信を確認してください。未保存の変更がある場合は、画面を閉じずに再試行してください。')");
 const gateStart=a.indexOf("function gate(mode='login')"),gateEnd=a.indexOf("let workSort=null;",gateStart);
 if(gateStart<0||gateEnd<0)throw Error('Editor gate source changed');
 a=a.slice(0,gateStart)+"function gate(mode='login'){\n view='gate';viewerToken='';adminToken='';admin=false;clearAssets();\n const setup=mode==='setup';\n mfaShell(setup?'管理者の初回設定':'管理者ログイン','<p>'+(setup?'管理者用の登録情報を入力してください。':'パスキーまたは認証アプリでログインしてください。')+'</p><form class=\"form\" id=\"auth-form\">'+(!setup?'<button class=\"primary\" type=\"button\" data-action=\"passkey-login\">パスキーでログイン</button>':'')+'<label class=\"field\">メールアドレス<input name=\"email\" type=\"email\" autocomplete=\"username\" required></label><label class=\"field\">パスワード<input name=\"password\" type=\"password\" autocomplete=\"'+(setup?'new-password':'current-password')+'\" required maxlength=\"128\"></label>'+(setup?'<label class=\"field\">パスワード（確認）<input name=\"confirmPassword\" type=\"password\" autocomplete=\"new-password\" required maxlength=\"128\"></label><label class=\"field\">初回セットアップコード<input name=\"activationCode\" type=\"password\" autocomplete=\"off\" required maxlength=\"128\"></label>':'')+'<span class=\"form-error\" id=\"auth-error\" role=\"alert\"></span><button class=\"secondary\" type=\"submit\">'+(setup?'初回設定を開始':'認証アプリでログイン')+'</button><button class=\"secondary\" type=\"button\" id=\"auth-mode\">'+(setup?'ログインに戻る':'初回設定')+'</button></form>');\n $('#auth-mode').onclick=()=>gate(setup?'login':'setup');\n const form=$('#auth-form');form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('[type=submit]'),err=$('#auth-error'),fd=new FormData(form);btn.disabled=true;err.textContent='';try{\n const password=String(fd.get('password')||'');if(setup)checkNew(password,String(fd.get('confirmPassword')||''));\n const r=await apiJSON(setup?'/editor/setup':'/editor/login',{method:'POST',auth:false,data:{email:String(fd.get('email')||''),password,activationCode:setup?String(fd.get('activationCode')||''):undefined}});\n if(!r.pending||!r.challenge)throw Error('認証を開始できませんでした。');viewerToken=r.pending;mfaView(r);\n }catch(ex){err.textContent=ex.message||'認証に失敗しました。'}finally{btn.disabled=false}};\n}\n"+a.slice(gateEnd);
 a=replaceOne(a,"let viewerToken=sessionStorage.getItem(SESSION)||'',adminToken='',bootstrapPassword='';","let viewerToken='',adminToken='',bootstrapPassword='';");
 a=replaceOne(a,"sessionStorage.removeItem(SESSION);","");
 a=replaceOne(a,"sessionStorage.setItem(SESSION,token)","");
 a=replaceOne(a,"if(r.viewerToken)storeViewer(r.viewerToken);adminToken=r.token;","viewerToken='';adminToken=r.token;");
 a=replaceOne(a,"if(r.viewerToken)storeViewer(r.viewerToken);if(!Array.isArray","viewerToken='';if(!Array.isArray");
 a=replaceOne(a,"const id=el.dataset.asset;if(!id||el.dataset.loading||!viewerToken)","const id=el.dataset.asset;if(!id||el.dataset.loading||!adminToken)");
 a=replaceOne(a,"const base='/passkey/'+(register?'register':'login'),r=await apiJSON(base+'/options',{method:'POST',data:{}});","const base='/passkey/'+(register?'register':'login'),r=await apiJSON(register?base+'/options':'/editor/passkey/start',{method:'POST',auth:register,data:{}});if(!register){viewerToken=r.pending;if(!viewerToken)throw Error('認証を開始できませんでした。')}");
 a=replaceOne(a,"<button class=\"secondary\" data-action=\"change\">閲覧パスワード変更</button>","");
 a=replaceOne(a,"<button class=\"secondary\" data-action=\"back-home\">閉じる</button>","<button class=\"secondary\" data-action=\"logout\">ログアウト</button>");
 a=replaceOne(a,"(async()=>{if(viewerToken){try{works=await dbRead();renderHome();return}catch(ex){clearLogin();gate();notify(ex.message);return}}gate()})();","gate();");
 a=replaceOne(a,"const tokens=[...new Set([adminToken,viewerToken].filter(Boolean))]","const tokens=[adminToken].filter(Boolean)");
 a=replaceOne(a,"const c=await apiJSON('/catalog');revision=c.revision;","const c=await apiJSON('/catalog');if(c.role!=='admin')throw Error('管理者権限が必要です。');revision=c.revision;");
 a=applyCmsView(a);
 a=replaceOne(a,"const TAGS=['graphic','logo','web','editorial','goods','packaging'];","const TAGS=['graphic','logo','web','editorial','goods','packaging'];\n"+cmsView);
 a=replaceOne(a,"<h1>作品管理</h1>'+(sorting?","<h1>作品管理</h1>'+(sorting?");
 a=replaceOne(a,"+'</header>'+(sorting?","+'</header>'+(sorting?'':cmsTabs('works'))+(sorting?");
 a=replaceOne(a,"+uploadPicker('batch-file','＋ 画像をまとめて追加',true)+","+uploadPicker('batch-file','＋ 画像をまとめて追加',true)+'<button class=\"secondary cms-full\" data-action=\"cms-work-media\">メディアから選択</button>'+");
 a=replaceOne(a,"case 'settings':if(admin)renderSettings();break;","case 'settings':case 'cms-pages':await cmsOpen('pages');break;case 'cms-menu':await cmsOpen('menu');break;case 'cms-media':await cmsOpenMedia();break;case 'cms-site':await cmsOpen('settings');break;case 'cms-viewers':await viewerOpen();break;case 'cms-works':if(cmsLeave())renderAdmin();break;case 'cms-route':navigatePage(button.dataset.page);break;");
 a=replaceOne(a,"case 'logout':button.disabled=true;","case 'logout':if(view.startsWith('cms-')&&!cmsLeave())break;button.disabled=true;");
 a=replaceOne(a,"clearLogin();draft=null;menu=false;gate()","clearLogin();workPublished=[];cmsModel=null;cmsEditing=null;cmsMenuDraft=null;cmsSetPublic(null);draft=null;menu=false;gate()");
 a=replaceOne(a,"const r=await apiJSON('/catalog',{method:'PUT',data:{revision,works:payload}});revision=r.revision","throw Error('旧形式の一括更新は使用できません。')");
 a=replaceOne(a,"'<span class=\"row-info\"><b>'+esc(w.title)+'</b><small><span class=\"badge '+(w.status==='published'?'live':'')+'\">'+(w.status==='published'?'公開中':'下書き')+'</span><span class=\"row-tags\">'","'<span class=\"row-info\"><b>'+esc(w.title)+'</b><small>'+workBadge(w)+'<span class=\"row-tags\">'");
 a=replaceOne(a,"data-action=\"cancel-edit\">戻る</button></header><section class=\"edit-section quick-upload\">","data-action=\"cancel-edit\">戻る</button></header>'+workActions(draft,existing)+'<section class=\"edit-section quick-upload\">");
 a=replaceOne(a,"+(existing?'<details class=\"admin-tools delete-tools\"><summary>作品の削除</summary><button class=\"danger\" data-action=\"delete\">作品を削除</button></details>':'')","+workManagePanel(draft,existing)");
 a=replaceOne(a,"async function saveDraft(status){if(uploading)return;syncEdit();if(editingImages.some(x=>!x.image)){ $('#save-error').textContent='未登録の詳細画像を選択または削除してください。';return}const msg=validation(draft);if(msg){$('#save-error').textContent=msg;return}const copy=clone(draft);copy.title=copy.title.trim();copy.status=status;const next=works.some(w=>w.id===copy.id)?works.map(w=>w.id===copy.id?copy:w):[copy,...works];try{await dbWrite(next);works=next;dirty=false;draft=null;renderAdmin();notify(status==='published'?'公開しました':'下書きを保存しました')}catch(ex){ $('#save-error').textContent=ex.message||'保存できませんでした。'}}","async function saveDraft(status){return workSave(status)}");
 a=replaceOne(a,"case 'delete':if(!uploading&&!sortMode&&confirm('共有サイトから作品を削除しますか？')){const next=works.filter(w=>w.id!==draft.id);try{await dbWrite(next);works=next;draft=null;renderAdmin();notify('作品を削除しました')}catch(ex){notify(ex.message||'保存に失敗しました')}}break;","case 'delete':await workManage('delete');break;\ncase 'work-unpublish':await workManage('unpublish');break;\ncase 'work-revert':await workManage('revert');break;\ncase 'work-preview-live':{const w=workPublicCopy(draft?.id);if(w)detail(w,true);break}");
 a=replaceOne(a,"await dbWrite(workSort);works=workSort;workSort=null;","await workCommit('reorder',{ids:workSort.map(w=>w.id)});workSort=null;");
 a=replaceOne(a,"const next=[...list,...works];await dbWrite(next);works=next;renderAdmin();notify(list.length+'件の作品を移行しました')","await workCommit('import',{works:list});renderAdmin();notify(list.length+'件の作品を下書きとして移行しました')");
 a=replaceOne(a,"旧テスト版の作品を共有サイトへ追加します。","旧テスト版の作品を非公開の下書きとして追加します。");
 a=replaceOne(a,"JSON.stringify({version:1,works,pageSettings},null,2)","JSON.stringify({version:2,works,publishedWorks:workPublished,pageSettings},null,2)");
 a=replaceOne(a,"data-action=\"work-sort-done\">完了</button>","data-action=\"work-sort-done\">公開順を保存</button>");
 a=replaceOne(a,"revision=c.revision;return splitCatalog(c.works)","revision=c.revision;if(!Array.isArray(c.publishedWorks))throw Error('公開版データがありません。');workPublished=c.publishedWorks;return splitCatalog(c.works)");
 a=replaceOne(a,"selectedItem=null;setView('edit');renderEditor()","selectedItem=null;workRecoveryBegin(draft);setView('edit');renderEditor()");
 a=replaceOne(a,"case 'cancel-edit':if(!uploading&&!sortMode&&(!dirty||confirm('未保存の変更を破棄して管理画面に戻りますか？'))){draft=null;renderAdmin()}break;","case 'cancel-edit':await workRecoveryLeave();break;case 'work-recovery-list':await workShowRecoveryList();break;case 'work-recovery-now':await workRecoveryFlush();break;");
 a=replaceOne(a,"<button class=\"primary admin-add\" data-action=\"new\">＋ 作品を追加</button>","<button class=\"primary admin-add\" data-action=\"new\">＋ 作品を追加</button><button class=\"secondary cms-full work-recovery-list\" data-action=\"work-recovery-list\">編集中データの復旧</button>");
 a=replaceOne(a,"+creditsEditor()+","+creditsEditor()+cmsWorkSEOFields()+");
 a=a.replaceAll('dirty=true;','dirty=true;workRecoveryMark();');
 a=replaceOne(a,"workPublished=[];cmsModel=null;","workRecoveryReset();workPublished=[];cmsModel=null;");
 a=replaceOne(a,"async function api(path,{method='GET',data,raw,mime,auth=true}={})","async function api(path,{method='GET',data,raw,mime,auth=true,tokenOverride,grant}={})");
 a=replaceOne(a,"if(data!==undefined)headers['Content-Type']='application/json';if(raw)headers['Content-Type']=mime;","if(tokenOverride)headers.Authorization='Bearer '+tokenOverride;if(grant)headers['X-Editor-Action-Grant']=grant;if(data!==undefined)headers['Content-Type']='application/json';if(raw)headers['Content-Type']=mime;");
 a=replaceOne(a,"const base='/passkey/'+(register?'register':'login'),r=await apiJSON(register?base+'/options':'/editor/passkey/start',{method:'POST',auth:register,data:{}});","const grant=register?await editorStepUp('passkey-register'):undefined;const base='/passkey/'+(register?'register':'login'),r=await apiJSON(register?base+'/options':'/editor/passkey/start',{method:'POST',auth:register,data:{},grant});");
 a=replaceOne(a,"const r=await apiJSON('/mfa/recovery/rotate',{method:'POST',data:{}});","const grant=await editorStepUp('recovery-rotate');const r=await apiJSON('/mfa/recovery/rotate',{method:'POST',data:{},grant});");
 a=replaceOne(a,"await apiJSON('/passkey/remove',{method:'POST',data:{id:btn.dataset.removeKey}});","const grant=await editorStepUp('passkey-remove');await apiJSON('/passkey/remove',{method:'POST',data:{id:btn.dataset.removeKey},grant});");
 a=replaceOne(a,"case 'passkey-manage':await managePasskeys();break;","case 'passkey-manage':await managePasskeys();break;case 'editor-sessions':await editorSessionScreen();break;");
 const adminStart=a.indexOf('function renderAdmin(){'),adminEnd=a.indexOf('function field(',adminStart);if(adminStart<0||adminEnd<0)throw Error('Admin layout source missing');a=a.slice(0,adminStart)+a.slice(adminEnd);
 return a.replaceAll('viewerToken','pendingToken')+'\n'+cmsEditor+'\n'+workEditor+'\n'+backupEditor+'\n'+editorUX+'\n'+editorSecurity+'\n'+viewerEditor;
}
await fs.mkdir(outRoot,{recursive:true});
for(const name of role==='all'?['public','editor']:[role]){
 const dir=path.join(outRoot,name);await fs.mkdir(dir);await fs.mkdir(path.join(dir,'assets'));
 const output=name==='public'?compilePublic():compileEditor();
 let page=replaceOne(html,'app.js?v=p0-stage4',name==='editor'?'app.js?v=cms-ui-20261231-reference-editor':'app.js?v=cms-ui-20261231-reference-public');
 if(name==='public'){page=replaceOne(page,'<meta name="robots" content="noindex,nofollow">','');page=replaceOne(page,'<title>WORKS — Portfolio</title>','<!-- portfolio-public-head --><meta name="robots" content="noindex,nofollow"><title>WORKS — Portfolio</title>')}
 await fs.writeFile(path.join(dir,'index.html'),name==='public'?page.replace(/<script src="vendor\/qrcode\.js[^"]*" defer><\/script>\n/,''):page);
 await fs.writeFile(path.join(dir,'app.js'),output);
 await fs.writeFile(path.join(dir,'style.css'),css.replaceAll("../c/artwork.webp","assets/artwork.webp").replaceAll("../c/archive-artwork.webp","assets/archive-artwork.webp")+'\n'+cmsStyle+(name==='editor'?'\n'+cmsEditorStyle:''));
 for(const file of ['artwork.webp','archive-artwork.webp'])await fs.copyFile(path.join(front,'..','c',file),path.join(dir,'assets',file));
 if(name==='editor'){await fs.mkdir(path.join(dir,'vendor'));await fs.copyFile(path.join(front,'vendor','qrcode.js'),path.join(dir,'vendor','qrcode.js'))}
 // Pages advanced mode: all routes must reach the gate, including static editor assets.
 await fs.writeFile(path.join(dir,'_routes.json'),JSON.stringify({version:1,include:['/*'],exclude:[]}));
 await build({entryPoints:[path.join(backend,'pages-'+name+'.mjs')],outfile:path.join(dir,'_worker.js'),bundle:true,platform:'browser',format:'esm',target:'es2022',external:['node:*','cloudflare:*'],sourcemap:false,legalComments:'inline'});
 console.log('Built '+name+' into '+dir);
}
