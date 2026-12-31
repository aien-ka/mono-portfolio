import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
const mode=process.argv[2],baseline=process.argv[3],candidate=resolve('c-test/dist/public');
assert(['chromium','webkit'].includes(mode)&&baseline,'engine and baseline public path required');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==','base64');
const asset='11111111-1111-1111-1111-111111111111';
const fixtureWorks=withAsset=>[{id:'fixture-a',title:'Paper studies',client:'Fixture',tags:['graphic'],status:'published',thumb:withAsset?{asset}:{art:'a',paper:'#f4f4f4'},blocks:[{type:'image',image:withAsset?{asset}:{art:'a',paper:'#f4f4f4'},alt:'Poster'}]},{id:'fixture-b',title:'Blue type',client:'',tags:['editorial'],status:'published',thumb:{art:'b',paper:'#e5dbce'},blocks:[]}];
const origin='https://design.example.test';
const files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css','/assets/artwork.webp':'assets/artwork.webp','/assets/archive-artwork.webp':'assets/archive-artwork.webp'};
const mime={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',webp:'image/webp'};
const browser=await (mode==='chromium'?chromium:webkit).launch();
async function snapshots(root,width,withAsset=false){
 const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:1,reducedMotion:'reduce'});
 const result={};let assetRequests=0;
 try{
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/api/catalog')return route.fulfill({json:{role:'public',revision:1,works:fixtureWorks(withAsset)}});
   if(u.pathname==='/api/cms')return route.fulfill({json:{pages:[],menu:null,settings:null}});
   if(u.pathname==='/api/assets/'+asset){assetRequests++;return route.fulfill({contentType:'image/png',body:png})}
   const file=files[u.pathname];if(!file)return route.fulfill({status:404});
   let body=readFileSync(resolve(root,file));if(file==='index.html')body=Buffer.from(body.toString().replace(/<link[^>]*(?:fonts.googleapis.com|fonts.gstatic.com)[^>]*>/g,''));
   return route.fulfill({contentType:mime[file.split('.').at(-1)],body});
  });
  const snap=async key=>{await page.waitForLoadState('networkidle');await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),mode+' '+key+' '+width);result[key]=await page.screenshot({animations:'disabled',fullPage:true})};
  await page.goto(origin);const work=page.locator('[data-work="fixture-a"]');await work.waitFor();
  if(withAsset){try{await page.waitForFunction(()=>{const im=document.querySelector('.thumbnail img');return im?.complete&&im.naturalWidth>0},null,{timeout:12000})}catch(e){console.error('candidate asset load diagnostics',mode,width,assetRequests,await page.locator('.thumbnail img').evaluate(im=>({loading:im.loading,src:im.src,complete:im.complete,naturalWidth:im.naturalWidth,dataset:{...im.dataset},rect:im.getBoundingClientRect().toJSON()})));throw e}}
  await snap('works');
  await page.locator('#site-menu-button').click();await page.locator('#site-menu[open]').waitFor();await snap('menu');
  await page.locator('[data-action="menu-close"]').click();await work.click();
  if(withAsset)await page.waitForFunction(()=>{const im=document.querySelector('#modal .gallery img');return im?.complete&&im.naturalWidth>0},null,{timeout:12000});await snap('detail');
  await page.locator('#modal .close').click();await page.waitForFunction(()=>document.activeElement?.dataset.work==='fixture-a');
  await page.goto(origin+'/?page=about');await page.getByRole('heading',{name:'ABOUT',exact:true}).waitFor();await snap('about');
  await page.goto(origin+'/?page=contact');await page.getByRole('heading',{name:'CONTACT',exact:true}).waitFor();await snap('contact');
  assert.equal(await page.locator('[data-ux-action="handbook"]').count(),0);
  if(withAsset)assert.equal(assetRequests,1,'Shared authenticated image must use one request in list/detail');
  return result;
 }finally{await page.close()}
}
try{
 mkdirSync('cms-ux-screens',{recursive:true});
 for(const width of [390,1280]){
  const before=await snapshots(baseline,width),after=await snapshots(candidate,width);
  for(const key of Object.keys(before)){
   writeFileSync('cms-ux-screens/'+mode+'-'+width+'-'+key+'-before.png',before[key]);writeFileSync('cms-ux-screens/'+mode+'-'+width+'-'+key+'-after.png',after[key]);
   assert(before[key].equals(after[key]),'Unexpected public pixel difference: '+mode+' '+width+' '+key);
  }
 }
 const assetScreens=await snapshots(candidate,390,true);for(const key of ['works','detail'])writeFileSync('cms-ux-screens/'+mode+'-asset-'+key+'.png',assetScreens[key]);
 console.log('PASS '+mode+' identical public screenshots (5 screens × 2 widths), actual image load/cache, close focus and editor-only handbook');
}finally{await browser.close()}
