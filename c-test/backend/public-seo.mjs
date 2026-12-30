import {cmsPublic,SITE_DEFAULTS} from './cms.mjs';
import {workPublic} from './work-catalog.mjs';
const originOK=s=>typeof s==='string'&&/^https:\/\/[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(s);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reserved='__site_pages_settings_v3__';
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
export async function publicSeoState(env){
 if(!originOK(env.PUBLIC_FRONTEND_ORIGIN)||!originOK(env.PUBLIC_API_ORIGIN))throw Error('invalid public origin');
 const [cms,catalog]=await Promise.all([cmsPublic(env.DB),workPublic(env.DB)]);
 const settings={...SITE_DEFAULTS,...cms.settings};
 return {settings,pages:cms.pages.filter(p=>!p.trashed),works:catalog.works.filter(w=>w.id!==reserved),origin:env.PUBLIC_FRONTEND_ORIGIN,apiOrigin:env.PUBLIC_API_ORIGIN,indexable:env.PUBLIC_ACCESS_REQUIRED==='0'&&env.PUBLIC_INDEXING_ENABLED==='1'&&settings.indexable===true};
}
function locationFor(state,kind,id){
 const u=new URL('/',state.origin);
 if(kind==='page')u.searchParams.set('page',id);
 if(kind==='work')u.searchParams.set('work',id);
 return u.href;
}
function workSEO(w){
 try{const b=w.blocks?.find(x=>x?.type==='p'&&String(x.text).startsWith('@@portfolio:v2:')),m=b?JSON.parse(b.text.slice('@@portfolio:v2:'.length)):{};
  const str=(x,max)=>typeof x==='string'&&x.length<=max?x.trim():'';
  return {title:str(m?.seoTitle,120),description:str(m?.seoDescription,320)};
 }catch{return {}}
}
export function seoFor(state,url){
 const {settings,pages,works}=state,slug=url.searchParams.get('page')||'home',id=url.searchParams.get('work')||'';
 let title=settings.title,description=settings.description,asset=settings.shareImage,alt=settings.shareAlt,kind='home',key='',found=true;
 if(slug!=='home'){
  kind='page';key=slug;const page=pages.find(p=>p.slug===slug);
  found=!!page||['about','contact'].includes(slug);
  if(found){title=page?.seo?.title||((page?.title||slug.toUpperCase())+' — '+settings.siteName);description=page?.seo?.description||settings.description}
 }else if(id){
  kind='work';key=id;const work=works.find(w=>w.id===id);found=!!work;
  if(work){const custom=workSEO(work);title=custom.title||work.title+' — '+settings.siteName;description=custom.description||settings.description;if(uuid(work.thumb?.asset)){asset=work.thumb.asset;alt=work.title}}
 }
 if(!found){title='NOT FOUND — '+settings.siteName;description='';asset='';alt=''}
 return {title,description,siteName:settings.siteName,canonical:found?locationFor(state,kind,key):'',image:uuid(asset)?new URL('/api/assets/'+asset,state.apiOrigin).href:'',alt,found,indexable:found&&state.indexable};
}
export function seoHead(m){
 const meta=(kind,name,value)=>'<meta '+kind+'="'+esc(name)+'" content="'+esc(value)+'">';
 const tags=['<title>'+esc(m.title)+'</title>',meta('name','robots',m.indexable?'index,follow':'noindex,nofollow')];
 if(m.description)tags.push(meta('name','description',m.description));
 if(m.canonical){
  tags.push('<link rel="canonical" href="'+esc(m.canonical)+'">',meta('property','og:type','website'),meta('property','og:locale','ja_JP'),meta('property','og:title',m.title),meta('property','og:site_name',m.siteName),meta('property','og:url',m.canonical),meta('name','twitter:card',m.image?'summary_large_image':'summary'),meta('name','twitter:title',m.title));
  if(m.description)tags.push(meta('property','og:description',m.description),meta('name','twitter:description',m.description));
  if(m.image){tags.push(meta('property','og:image',m.image),meta('name','twitter:image',m.image));if(m.alt)tags.push(meta('property','og:image:alt',m.alt),meta('name','twitter:image:alt',m.alt))}
 }
 return tags.join('\n');
}
export function publicSitemap(state){
 const urls=[locationFor(state,'home',''),...new Set(['about','contact',...state.pages.map(p=>p.slug)])].map((x,i)=>i===0?x:locationFor(state,'page',x));
 urls.push(...state.works.map(w=>locationFor(state,'work',w.id)));
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('')+'</urlset>';
}
export async function publicDocument(req,env){
 const state=await publicSeoState(env),url=new URL(req.url),headOnly=req.method==='HEAD';
 const h={'Cache-Control':'no-store, private, max-age=0','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 if(url.pathname==='/robots.txt'){
  const body=state.indexable?'User-agent: *\nAllow: /\nSitemap: '+new URL('/sitemap.xml',state.origin).href+'\n':'User-agent: *\nDisallow: /\n';
  return new Response(headOnly?null:body,{headers:{...h,'Content-Type':'text/plain; charset=utf-8'}});
 }
 if(url.pathname==='/sitemap.xml'){
  if(!state.indexable)return new Response(null,{status:404,headers:{...h,'X-Robots-Tag':'noindex, nofollow'}});
  return new Response(headOnly?null:publicSitemap(state),{headers:{...h,'Content-Type':'application/xml; charset=utf-8'}});
 }
 const m=seoFor(state,url),asset=await env.ASSETS.fetch(new Request(req.url,{method:'GET',headers:req.headers}));
 if(!asset.ok)return asset;
 const source=await asset.text(),marker='<!-- portfolio-public-head --><meta name="robots" content="noindex,nofollow"><title>WORKS — Portfolio</title>';
 // Fail closed if a mismatched static build lacks its injection marker.
 if(!source.includes(marker)||source.split(marker).length!==2)throw Error('missing public metadata marker');
 const output=source.replace(marker,()=>seoHead(m)),headers=new Headers(asset.headers);
 for(const [key,value] of Object.entries(h))headers.set(key,value);
 headers.set('Content-Type','text/html; charset=utf-8');
 headers.set('X-Robots-Tag',m.indexable?'index, follow':'noindex, nofollow');
 for(const key of ['Content-Length','ETag','Last-Modified','Content-Encoding'])headers.delete(key);
 return new Response(headOnly?null:output,{status:m.found?200:404,headers});
}
