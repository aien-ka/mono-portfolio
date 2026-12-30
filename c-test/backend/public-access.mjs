// Verify the Cloudflare Access application assertion at the origin, including direct Worker requests.
// Only RS256 and configured issuer/AUD are accepted. No token-supplied URLs are used.
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const cache=new Map();
const teamOK=s=>typeof s==='string'&&/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/.test(s);
const audOK=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function decode(s){if(typeof s!=='string'||!s||!/^[-_A-Za-z0-9]+$/.test(s)||s.length%4===1)throw Error('invalid encoding');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
const object=s=>{const v=JSON.parse(decoder.decode(decode(s)));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid JSON');return v};
async function keys(issuer,kid,fetcher){
 const t=Date.now();let entry=cache.get(issuer);
 if(entry&&entry.until>t&&(entry.keys.has(kid)||entry.refreshed+30000>t))return entry.keys.get(kid);
 const res=await fetcher(issuer+'/cdn-cgi/access/certs',{redirect:'error',signal:AbortSignal.timeout(5000),headers:{Accept:'application/json'}});
 if(!res.ok)throw Error('key endpoint unavailable');
 const data=await res.json();if(!Array.isArray(data.keys)||data.keys.length>10)throw Error('invalid key set');
 const map=new Map();for(const jwk of data.keys){
  if(jwk?.kty!=='RSA'||typeof jwk.kid!=='string'||!jwk.kid||jwk.kid.length>128||jwk.alg&&jwk.alg!=='RS256'||jwk.use&&jwk.use!=='sig'||typeof jwk.n!=='string'||decode(jwk.n).length<256||typeof jwk.e!=='string')continue;
  if(map.has(jwk.kid))throw Error('duplicate key ID');
  map.set(jwk.kid,await crypto.subtle.importKey('jwk',{kty:'RSA',n:jwk.n,e:jwk.e,alg:'RS256',ext:true},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));
 }
 if(!map.size)throw Error('no signing key');if(cache.size>=8&&!cache.has(issuer))cache.delete(cache.keys().next().value);
 cache.set(issuer,{keys:map,until:t+300000,refreshed:t});return map.get(kid);
}
export async function publicAccessStatus(req,env,fetcher=fetch){
 if(env.PORTFOLIO_PUBLIC_ENABLED!=='1')return 503;
 if(!['0','1'].includes(env.PUBLIC_ACCESS_REQUIRED))return 503;
 if(req.headers.has('Authorization'))return 403;
 const token=req.headers.get('Cf-Access-Jwt-Assertion');
 if(env.PUBLIC_ACCESS_REQUIRED==='0')return token?403:200;
 const issuer=env.PUBLIC_ACCESS_TEAM_DOMAIN,audience=env.PUBLIC_ACCESS_AUD;
 if(!teamOK(issuer)||!audOK(audience))return 503;
 if(!token||token.length>16384)return 403;
 try{
  const parts=token.split('.');if(parts.length!==3)return 403;
  const h=object(parts[0]),p=object(parts[1]);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||!h.kid||h.kid.length>128||h.crit!==undefined||h.jku!==undefined||h.jwk!==undefined||h.x5u!==undefined)return 403;
  const now=Math.floor(Date.now()/1000);
  if(p.iss!==issuer||!Array.isArray(p.aud)||!p.aud.every(x=>typeof x==='string')||!p.aud.includes(audience)||!Number.isSafeInteger(p.exp)||p.exp<=now||!Number.isSafeInteger(p.iat)||p.iat>now+30||p.exp<=p.iat||p.nbf!==undefined&&(!Number.isSafeInteger(p.nbf)||p.nbf>now+30)||typeof p.sub!=='string'||!p.sub||p.type!=='app')return 403;
  const key=await keys(issuer,h.kid,fetcher);if(!key)return 403;
  return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),encoder.encode(parts[0]+'.'+parts[1]))?200:403;
 }catch{return 403}
}
