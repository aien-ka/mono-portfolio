import {publicDocument} from './public-seo.mjs';
import api from './public-worker.mjs';
const paths=new Set(['/','/index.html','/app.js','/style.css','/assets/artwork.webp','/assets/archive-artwork.webp']);
const deny=(status)=>new Response(null,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default {async fetch(req,env,ctx){
 const url=new URL(req.url);if(url.origin!==env.PUBLIC_API_ORIGIN)return deny(403);
 // Fail closed until the operator explicitly enables the target after verification.
 if(env.PORTFOLIO_PUBLIC_ENABLED!=='1')return deny(503);
 if(url.pathname==='/api'||url.pathname.startsWith('/api/'))return api.fetch(req,env,ctx);
 if(['/','/index.html','/robots.txt','/sitemap.xml'].includes(url.pathname)&&['GET','HEAD'].includes(req.method)){try{return await publicDocument(req,env)}catch{console.error('Public metadata unavailable');return new Response(null,{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}})}}
 if(!paths.has(url.pathname)||!['GET','HEAD'].includes(req.method))return deny(404);
 return env.ASSETS.fetch(req);
}};
