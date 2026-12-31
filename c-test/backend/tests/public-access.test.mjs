import assert from 'node:assert/strict';
import {publicAccessStatus} from '../public-access.mjs';
import api from '../public-worker.mjs';
import pages from '../pages-public.mjs';
const origin='https://public.example.test',issuer='https://fixture-team.cloudflareaccess.com',aud='a'.repeat(64);
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'fixture-key',alg:'RS256',use:'sig'};
const now=Math.floor(Date.now()/1000),claims={iss:issuer,aud:[aud],sub:'fixture-person',type:'app',email:'fixture@example.test',iat:now-5,nbf:now-5,exp:now+300};
const e=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function token(c=claims,h={alg:'RS256',kid:jwk.kid}){const p=e(h)+'.'+e(c);return p+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(p))).toString('base64url')}
const env={PORTFOLIO_PUBLIC_ENABLED:'1',PUBLIC_ACCESS_REQUIRED:'1',PUBLIC_ACCESS_TEAM_DOMAIN:issuer,PUBLIC_ACCESS_AUD:aud,PUBLIC_API_ORIGIN:origin,PUBLIC_FRONTEND_ORIGIN:origin,PUBLIC_INDEXING_ENABLED:'1',DB:{prepare:()=>({first:async()=>undefined})},BUCKET:{get:async()=>null},ASSETS:{fetch:async()=>new Response('<html><head><!-- portfolio-public-head --><meta name="robots" content="noindex,nofollow"><title>WORKS — Portfolio</title></head></html>')}};
let fetches=0,n=0;const oldFetch=globalThis.fetch;globalThis.fetch=async(url,opt)=>{assert.equal(url,issuer+'/cdn-cgi/access/certs');assert.equal(opt.redirect,'error');fetches++;return Response.json({keys:[jwk]})};
const req=(path,t,extra={})=>new Request(origin+path,{headers:{...(t?{'Cf-Access-Jwt-Assertion':t}:{}),...extra}});
const check=async(label,r,status)=>{assert.equal((await r).status??await r,status,label);n++;console.log('PASS '+label+' '+status)};
try{
 const valid=await token();
 for(const [label,t] of [['missing',null],['wrong audience',await token({...claims,aud:['b'.repeat(64)]})],['wrong issuer',await token({...claims,iss:'https://other.cloudflareaccess.com'})],['expired',await token({...claims,iat:now-500,exp:now-1})],['not yet valid',await token({...claims,nbf:now+300})],['global token',await token({...claims,type:'org'})],['service token',await token({...claims,sub:''})],['unsupported algorithm',await token(claims,{alg:'none',kid:jwk.kid})],['untrusted key URL',await token(claims,{alg:'RS256',kid:jwk.kid,jku:'https://other.example.test'})],['tampered signature',valid.slice(0,-10)+'AAAAAAAAAA']]){
  await check(label+' direct API',api.fetch(req('/api/catalog',t),env),403);
  await check(label+' page',pages.fetch(req('/',t),env),403);
 }
 await check('valid assertion direct API',api.fetch(req('/api/catalog',valid),env),200);
 const doc=await pages.fetch(req('/',valid),env);assert.equal(doc.status,200);assert.match(doc.headers.get('Cache-Control'),/private.*max-age=0/);assert.match(doc.headers.get('X-Robots-Tag'),/noindex/);assert.match(doc.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);n++;
 await check('valid assertion through Pages API',pages.fetch(req('/api/catalog',valid),env),200);
 await check('handbook absent from public Pages',pages.fetch(req('/api/editor/handbook',valid),env),404);
 await check('Access blocks search sitemap',pages.fetch(req('/sitemap.xml',valid),env),404);
 await check('Access denies administrator bearer',api.fetch(req('/api/catalog',valid,{Authorization:'Bearer invalid'}),env),403);
 await check('direct API disable switch',api.fetch(req('/api/catalog',valid),{...env,PORTFOLIO_PUBLIC_ENABLED:'0'}),503);
 await check('missing Access mode fails closed',api.fetch(req('/api/catalog',valid),{...env,PUBLIC_ACCESS_REQUIRED:undefined}),503);
 await check('missing audience fails closed',pages.fetch(req('/',valid),{...env,PUBLIC_ACCESS_AUD:''}),503);
 await check('explicit open mode works',api.fetch(req('/api/catalog'),{...env,PUBLIC_ACCESS_REQUIRED:'0'}),200);
 await check('assertion in open mode denied',api.fetch(req('/api/catalog',valid),{...env,PUBLIC_ACCESS_REQUIRED:'0'}),403);
 await check('private image still denied',api.fetch(req('/api/assets/11111111-1111-1111-1111-111111111111',valid),env),404);
 assert.equal(fetches,1,'cached trusted keys');n++;
 console.log('RESULT '+n+' Access boundary and response security checks passed');
}finally{globalThis.fetch=oldFetch}
