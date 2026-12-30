import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const front=path.dirname(fileURLToPath(import.meta.url)),backend=path.join(front,'backend'),require=createRequire(path.join(backend,'package.json'));
const {build}=require('esbuild');
const role=process.argv[2]||'all',outRoot=path.resolve(process.argv[3]||path.join(front,'dist'));
if(!['public','editor','all'].includes(role))throw Error('Usage: node c-test/build-split.mjs [public|editor|all] [new-output-root]');
const source=await fs.readFile(path.join(front,'app.js'),'utf8'),html=await fs.readFile(path.join(front,'index.html'),'utf8'),css=await fs.readFile(path.join(front,'style.css'),'utf8');
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a+start.length);if(a<0||b<a)throw Error('Shared source changed: '+start);return source.slice(a,b)}
function replaceOne(s,a,b){if(s.split(a).length!==2)throw Error('Expected exactly one match: '+a);return s.replace(a,b)}
function compilePublic(){
 const head=section("'use strict';","const API=")+"const API=location.origin+'/api';\n"+section("const esc=","let works=")+"let works=[],tag='all',view='loading',menu=false,toastTimer,limit=10,routeClosing=false;\n"+section("let assetCache=","function createPageRecord(")+section("function splitCatalog(","async function savePageSettings(");
 const read=`async function api(path){
  if(path!=='/catalog'&&!/^\\/assets\\/[a-f0-9-]{36}$/.test(path))throw Error('公開API以外は使用できません。');
  const r=await fetch(API+path,{method:'GET',cache:'no-store',credentials:'omit',redirect:'error'});
  if(!r.ok)throw Error('作品を読み込めませんでした。');return r;
 }
 async function dbRead(){const r=await api('/catalog'),c=await r.json();if(c.role!=='public'||!Array.isArray(c.works))throw Error('公開APIの接続を確認してください。');return splitCatalog(c.works.filter(w=>w?.status==='published'))}
 `;
 const render=section("function loadAsset(","function setMeta(").replace("||!viewerToken","")+section("function thumbMarkup(","async function finishAdminLogin(");
 const clean=replaceOne(render,'<div class="menu-controls"><button data-action="manage">作品管理</button><button data-action="logout">ログアウト</button></div>','');
 const events=`app.addEventListener('click',e=>{
 if(e.target.closest('[data-shop-link]')&&menu){setMenu(false);return}const button=e.target.closest('button');if(!button||button.disabled)return;const a=button.dataset.action;
 if(button.dataset.tag){menu=false;tag=button.dataset.tag;limit=10;writeRoute();renderHome();return}if(button.dataset.work){const w=works.find(x=>x.id===button.dataset.work&&x.status==='published');if(w)detail(w,false,button);return}
 switch(a){case 'home-page-top':window.scrollTo(0,0);break;case 'home':if(menu)setMenu(false);navigatePage('home',{reset:true});break;case 'more':{const y=window.scrollY;limit+=10;renderHome();window.scrollTo(0,y);break}case 'menu':setMenu(!menu);break;case 'menu-close':setMenu(false);break;case 'page-home':case 'page-about':case 'page-contact':navigatePage(a.slice(5));break;case 'retry-public':startPublic();break}
 });
 async function startPublic(){view='loading';app.innerHTML='<div class="loading">Loading…</div>';try{works=await dbRead();renderHome()}catch{app.innerHTML='<section class="shell"><p>作品を読み込めませんでした。</p><button class="secondary" type="button" data-action="retry-public">再読み込み</button></section>'}}
 startPublic();
 `;
 const result=head+read+clean+events;
 if(/sessionStorage|localStorage|adminToken|viewerToken|data-action="manage"|data-action="logout"|\/mfa\/|\/upload|\/login|\/passkey\//.test(result))throw Error('Public bundle contains restricted operation');
 return result;
}
function compileEditor(){
 let a=replaceOne(source,'const API="https://works-portfolio-auth-20261229.lastlatte256.chatgpt.site"+\'/api\';',"const API=location.origin+'/api';");
 a=replaceOne(a,"works-portfolio-shared-session-v1","works-portfolio-editor-session-v1");
 a=replaceOne(a,"isAdmin?'管理者ログイン':'テストサイト'","isAdmin?'管理者ログイン':'編集サイト'");
 a=replaceOne(a,"閲覧にはパスワードが必要です。","作品編集用のパスワードを入力してください。");
 a=replaceOne(a,"const headers={};if(auth","const headers={'X-Requested-With':'XMLHttpRequest'};if(auth");
 a=replaceOne(a,"headers:{Authorization:'Bearer '+token},cache:'no-store'","headers:{Authorization:'Bearer '+token,'X-Requested-With':'XMLHttpRequest'},cache:'no-store',credentials:'same-origin',redirect:'error'");
 a=replaceOne(a,"cache:'no-store'})}catch{throw Error('認証サーバーに接続できません。時間をおいて再試行してください。')","cache:'no-store',credentials:'same-origin',redirect:'error'})}catch{throw Error('編集サイトの認証または通信を確認してください。未保存の変更がある場合は、画面を閉じずに再試行してください。')");
 return a;
}
await fs.mkdir(outRoot,{recursive:true});
for(const name of role==='all'?['public','editor']:[role]){
 const dir=path.join(outRoot,name);await fs.mkdir(dir);await fs.mkdir(path.join(dir,'assets'));
 const output=name==='public'?compilePublic():compileEditor();
 const page=replaceOne(html,'app.js?v=p0-stage4','app.js?v=split-v1');
 await fs.writeFile(path.join(dir,'index.html'),name==='public'?page.replace(/<script src="vendor\/qrcode\.js[^"]*" defer><\/script>\n/,''):page);
 await fs.writeFile(path.join(dir,'app.js'),output);
 await fs.writeFile(path.join(dir,'style.css'),css.replaceAll("../c/artwork.webp","assets/artwork.webp").replaceAll("../c/archive-artwork.webp","assets/archive-artwork.webp"));
 for(const file of ['artwork.webp','archive-artwork.webp'])await fs.copyFile(path.join(front,'..','c',file),path.join(dir,'assets',file));
 if(name==='editor'){await fs.mkdir(path.join(dir,'vendor'));await fs.copyFile(path.join(front,'vendor','qrcode.js'),path.join(dir,'vendor','qrcode.js'))}
 // Pages advanced mode: all routes must reach the gate, including static editor assets.
 await fs.writeFile(path.join(dir,'_routes.json'),JSON.stringify({version:1,include:['/*'],exclude:[]}));
 await build({entryPoints:[path.join(backend,'pages-'+name+'.mjs')],outfile:path.join(dir,'_worker.js'),bundle:true,platform:'browser',format:'esm',target:'es2022',external:['node:*','cloudflare:*'],sourcemap:false,legalComments:'inline'});
 console.log('Built '+name+' into '+dir);
}
