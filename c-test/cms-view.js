// Shared read-only CMS rendering. Existing layout remains the fallback.
const CMS_SITE_DEFAULTS={siteName:'YUKI OYAMA',title:'WORKS — Portfolio',description:'',shareImage:'',shareAlt:'',copyright:'© YUKI OYAMA',indexable:false};
let cmsPublished={pages:[],menu:null,settings:null};
function cmsSetPublic(snapshot){cmsPublished=snapshot&&Array.isArray(snapshot.pages)?{pages:snapshot.pages,menu:Array.isArray(snapshot.menu)?snapshot.menu:null,settings:snapshot.settings||null}:{pages:[],menu:null,settings:null}}
const cmsPage=slug=>cmsPublished.pages.find(p=>p.slug===slug&&!p.trashed);
const cmsKnown=slug=>['home','about','contact'].includes(slug)||!!cmsPage(slug);
function cmsDefaultMenu(){return [{type:'page',label:'WORKS',target:'home'},{type:'page',label:'ABOUT',target:'about'},{type:'page',label:'CONTACT',target:'contact'},{type:'external',label:'SHOP',url:pageSettings.shop}]}
function cmsMenuLinks(current){
 return (cmsPublished.menu||cmsDefaultMenu()).map(item=>{
 if(item.type==='external'){const u=safeURL(item.url);return u?'<a class="menu-link" href="'+esc(u)+'" data-shop-link>'+esc(item.label)+'</a>':''}
 const p=cmsPublished.pages.find(x=>x.id===item.target),slug=p?.slug||item.target;
 if(!cmsKnown(slug))return '';
 return '<button class="menu-link" data-action="'+(['home','about','contact'].includes(slug)?'page-'+slug:'cms-route')+'" data-page="'+esc(slug)+'" '+(current===slug?'aria-current="page"':'')+'>'+esc(item.label)+'</button>';
 }).join('');
}
function cmsBlocksMarkup(blocks){
 return (Array.isArray(blocks)?blocks:[]).map(b=>{
  if(b.type==='heading'){const h=b.level===3?'h3':'h2';return '<'+h+' class="info-heading cms-heading">'+esc(b.text)+'</'+h+'>'}
  if(b.type==='text')return '<div class="about-text cms-text">'+markdown(b.text)+'</div>';
  if(b.type==='list')return '<ul class="cms-list">'+String(b.text||'').split('\n').filter(x=>x.trim()).map(x=>'<li>'+markdown(x)+'</li>').join('')+'</ul>';
  if(b.type==='image')return '<figure class="cms-figure">'+artMarkup({asset:b.asset},b.alt||'')+(b.caption?'<figcaption class="caption">'+markdown(b.caption)+'</figcaption>':'')+'</figure>';
  if(b.type==='link'&&safeURL(b.url))return '<p class="cms-link"><a href="'+esc(safeURL(b.url))+'" rel="noopener noreferrer">'+esc(b.text)+'</a></p>';
  if(b.type==='divider')return '<hr class="cms-divider">';
  return '';
 }).join('');
}
function cmsContact(fields={}){const mail=fields.email||pageSettings.email,instagram=fields.instagram===undefined?pageSettings.instagram:fields.instagram;return '<section class="info-section contact-section"><p>'+esc(fields.intro===undefined?'お仕事のご依頼・お問い合わせ':fields.intro)+'</p><a class="email-link" href="mailto:'+esc(mail)+'">'+esc(mail)+'</a>'+(safeURL(instagram)?'<a class="instagram-link" href="'+esc(safeURL(instagram))+'" aria-label="Instagram"><span class="instagram-camera" aria-hidden="true"><span></span></span></a>':'')+'</section>'}
function cmsPageBody(slug,page){
 if(slug==='about')return aboutMarkup({...pageSettings,...page?.fields})+cmsBlocksMarkup(page?.blocks);
 if(slug==='contact')return cmsContact(page?.fields)+cmsBlocksMarkup(page?.blocks);
 if(!page)return '<p class="about-text">ページが見つかりません。</p>';
 return '<section class="info-section cms-content">'+cmsBlocksMarkup(page.blocks)+'</section>';
}

function cmsSiteSettings(){return {...CMS_SITE_DEFAULTS,...cmsPublished.settings}}
function cmsCopyright(){return cmsSiteSettings().copyright}
// Keep the visible document metadata aligned when navigating without a full reload.
// Robots directives are left to the server-side release gate.
function cmsBrowserTitle(){
 const s=cmsSiteSettings(),r=urlState(),uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
 const bounded=(x,max)=>typeof x==='string'&&x.length<=max?x.trim():'';
 let title=s.title,description=s.description,asset=s.shareImage,alt=s.shareAlt,found=true;
 const oldCanonical=document.querySelector('link[rel="canonical"]'),canonical=new URL('/',oldCanonical?.href||location.origin);
 if(r.page!=='home'){
  const p=cmsPage(r.page);found=!!p||['about','contact'].includes(r.page);
  title=p?.seo?.title||((p?.title||(['about','contact'].includes(r.page)?r.page.toUpperCase():'NOT FOUND'))+' — '+s.siteName);
  description=p?.seo?.description||s.description;canonical.searchParams.set('page',r.page);
 }else if(r.id){
  const w=works.find(x=>x.id===r.id&&x.status==='published');found=!!w;
  if(w){const m=meta(w);title=bounded(m.seoTitle,120)||w.title+' — '+s.siteName;description=bounded(m.seoDescription,320)||s.description;if(uuid(w.thumb?.asset)){asset=w.thumb.asset;alt=w.title};canonical.searchParams.set('work',r.id)}
  else title='NOT FOUND — '+s.siteName;
 }
 if(!found){description='';asset='';alt=''}
 document.title=title;
 const set=(kind,name,value)=>{let el=document.head.querySelector('meta['+kind+'="'+name+'"]');if(!value){el?.remove();return}if(!el){el=document.createElement('meta');el.setAttribute(kind,name);document.head.append(el)}el.setAttribute('content',String(value))};
 if(found){let link=oldCanonical;if(!link){link=document.createElement('link');link.rel='canonical';document.head.append(link)}link.href=canonical.href}else oldCanonical?.remove();
 set('name','description',description);
 const image=found&&uuid(asset)?new URL('/api/assets/'+asset,location.origin).href:'';
 for(const [key,value] of [['og:type','website'],['og:locale','ja_JP'],['og:title',title],['og:site_name',s.siteName],['og:url',canonical.href],['og:description',description],['og:image',image],['og:image:alt',image?alt:'']])set('property',key,found?value:'');
 for(const [key,value] of [['twitter:card',image?'summary_large_image':'summary'],['twitter:title',title],['twitter:description',description],['twitter:image',image],['twitter:image:alt',image?alt:'']])set('name',key,found?value:'');
}
