// Security headers applied by the actual Pages handlers, not just a static _headers file.
export const baselineHeaders=Object.freeze({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Strict-Transport-Security':'max-age=31536000','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()'});
export const documentCSP="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; worker-src 'none'";
export function protectResponse(response,{document=false,noStore=false,privateSite=false}={}){
 const h=new Headers(response.headers);for(const [k,v] of Object.entries(baselineHeaders))h.set(k,v);
 if(document)h.set('Content-Security-Policy',documentCSP);
 if(noStore){h.set('Cache-Control','no-store, private, max-age=0');h.set('CDN-Cache-Control','no-store')}
 if(privateSite)h.set('X-Robots-Tag','noindex, nofollow');
 return new Response(response.body,{status:response.status,headers:h});
}
