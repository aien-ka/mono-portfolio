// Cloudflare Access assertions are untrusted until signature, issuer, audience, expiry and email are verified.
const decoder=new TextDecoder('utf-8',{fatal:true}),encoder=new TextEncoder();
const b64=s=>{if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error('invalid encoding');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))};
const obj=s=>{const o=JSON.parse(decoder.decode(b64(s)));if(!o||typeof o!=='object'||Array.isArray(o))throw Error('invalid JSON');return o};
const email=s=>typeof s==='string'&&s.length<=254&&/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(s);
export function editorConfig(env){
 const origin=env.EDITOR_ORIGIN,issuer=env.ACCESS_TEAM_DOMAIN,audience=env.ACCESS_AUD;
 if(typeof origin!=='string'||!/^https:\/\/[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(origin)||typeof issuer!=='string'||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)||typeof audience!=='string'||!/^[a-f0-9]{64}$/.test(audience))throw Error('invalid configuration');
 const emails=typeof env.ACCESS_EMAILS==='string'?env.ACCESS_EMAILS.split(',').map(s=>s.trim().toLowerCase()):[];
 if(!emails.length||emails.length>10||!emails.every(email)||new Set(emails).size!==emails.length)throw Error('invalid allowlist');
 return {origin,issuer,audience,emails};
}
export function createAccessVerifier({fetchImpl=fetch,clock=()=>Math.floor(Date.now()/1000)}={}){
 // Only use the configured team's fixed HTTPS JWKS URL; do not follow token-provided URLs.
 let issuerCached,keys=[],expires=0,lastAttempt=-Infinity,pending;
 async function load(issuer,t){
  if(issuerCached!==issuer){issuerCached=issuer;keys=[];expires=0;lastAttempt=-Infinity;pending=undefined}
  if(pending)return pending;
  if(t-lastAttempt<30)throw Error('key refresh cooldown');
  lastAttempt=t;
  pending=(async()=>{const r=await fetchImpl(issuer+'/cdn-cgi/access/certs',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok||r.redirected)throw Error('key response');
   const reader=r.body?.getReader();if(!reader)throw Error('no keys');const chunks=[];let n=0;while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>65536){await reader.cancel();throw Error('key response too large')}chunks.push(value)}const data=new Uint8Array(n);let i=0;for(const c of chunks){data.set(c,i);i+=c.length}
   const j=JSON.parse(decoder.decode(data));if(!Array.isArray(j.keys)||!j.keys.length||j.keys.length>20)throw Error('invalid keys');
   keys=j.keys.filter(k=>k&&k.kty==='RSA'&&typeof k.kid==='string'&&k.kid.length<=128&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig')&&typeof k.n==='string'&&typeof k.e==='string'&&b64(k.n).length>=256&&b64(k.n).length<=512&&k.e==='AQAB');
   if(!keys.length||new Set(keys.map(k=>k.kid)).size!==keys.length)throw Error('invalid signing keys');
   expires=t+300;
  })();try{await pending}finally{pending=undefined}
 }
 return async function verify(req,config){
  try{
   const token=req.headers.get('Cf-Access-Jwt-Assertion');if(!token||token.length>16000)return false;
   const parts=token.split('.');if(parts.length!==3)return false;
   const [h,p,s]=parts,header=obj(h),claim=obj(p),t=clock();
   if(header.alg!=='RS256'||typeof header.kid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(header.kid)||header.crit!==undefined||header.jku!==undefined||header.jwk!==undefined||header.x5u!==undefined)return false;
   if(claim.iss!==config.issuer||!Array.isArray(claim.aud)||!claim.aud.includes(config.audience)||!Number.isSafeInteger(claim.exp)||claim.exp<=t||!Number.isSafeInteger(claim.iat)||claim.iat>t+30||claim.exp<=claim.iat||(claim.nbf!==undefined&&(!Number.isSafeInteger(claim.nbf)||claim.nbf>t))||typeof claim.sub!=='string'||!claim.sub||claim.type!=='app'||!email(claim.email)||!config.emails.includes(claim.email.toLowerCase()))return false;
   if(issuerCached!==config.issuer||t>=expires||!keys.some(k=>k.kid===header.kid))await load(config.issuer,t);
   const jwk=keys.find(k=>k.kid===header.kid);if(!jwk||t>=expires)return false;
   const key=await crypto.subtle.importKey('jwk',{kty:'RSA',n:jwk.n,e:jwk.e,alg:'RS256',ext:true}, {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
   return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64(s),encoder.encode(h+'.'+p));
  }catch{return false}
 };
}
