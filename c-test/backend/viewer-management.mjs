// Editor-only Cloudflare Access reusable policy integration. No direct viewer credentials.
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const conflict=()=>fail(409,'Cloudflare設定が変更されています。再取得してください。');
const unsafe=()=>fail(409,'公開用の専用メール許可ポリシーを確認できません。Cloudflareで設定を確認してください。');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder=new TextEncoder();
const seconds=()=>Math.floor(Date.now()/1000);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export async function viewerDigest(x){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(x))),b=>b.toString(16).padStart(2,'0')).join('')}
export function viewerEmail(value){
 if(typeof value!=='string')fail(400,'メールアドレスを入力してください。');
 const email=value.trim().toLowerCase(),parts=email.split('@'),local=parts[0],domain=parts[1];
 if(email.length>254||parts.length!==2||!local||local.length>64||!(/^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*$/).test(local)||!domain||!(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/).test(domain))fail(400,'個別のメールアドレスを入力してください。');
 return email;
}
export function viewerConfig(env){
 if(env.VIEWER_MANAGEMENT_ENABLED!=='1')fail(503,'閲覧者管理は未設定です。Cloudflareでの手動管理を利用してください。');
 const {VIEWER_CF_ACCOUNT_ID:account,VIEWER_CF_APP_ID:app,VIEWER_CF_POLICY_ID:policy,VIEWER_CF_API_TOKEN:token,VIEWER_PUBLIC_HOST:host}=env;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!uuid.test(app||'')||!uuid.test(policy||'')||typeof token!=='string'||token.length<20||!(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/).test(host||'')||host===new URL(env.EDITOR_ORIGIN).hostname||host.endsWith('.pages.dev'))fail(503,'閲覧者管理の接続設定を確認してください。');
 return {account,app,policy,token,host};
}
export function viewerTarget(value){
 if(!record(value)||!['add','remove'].includes(value.operation)||!/^[a-f0-9]{64}$/.test(value.revision||''))fail(400,'対象の閲覧者と最新の一覧を確認してください。');
 return {operation:value.operation,email:viewerEmail(value.email),revision:value.revision};
}
export async function viewerTargetHash(value){return viewerDigest(JSON.stringify(viewerTarget(value)))}
const sorted=x=>Array.isArray(x)?x.map(sorted):record(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
const stable=x=>JSON.stringify(sorted(x));
const writeKeys=['name','decision','include','require','exclude','session_duration','approval_groups','approval_required','connection_rules','isolation_required','mfa_config','policy_resolution_account_id','purpose_justification_prompt','purpose_justification_required'];
// Cloudflare returns uid as a read-only alias of id on reusable policies.
const readKeys=['id','uid','created_at','updated_at','reusable','app_count','account_id','precedence'];
function policyBody(p,c){
 if(!record(p)||p.id!==c.policy||p.uid!==undefined&&p.uid!==p.id||p.reusable===false||p.app_count!==undefined&&p.app_count!==1||p.account_id!==undefined&&p.account_id!==c.account||p.decision!=='allow'||typeof p.name!=='string'||!p.name||!Array.isArray(p.include)||!p.include.length||p.include.length>1000||Object.keys(p).some(k=>!writeKeys.includes(k)&&!readKeys.includes(k)))unsafe();
 const emails=p.include.map(r=>{if(!record(r)||Object.keys(r).length!==1||!record(r.email)||Object.keys(r.email).length!==1||typeof r.email.email!=='string')unsafe();try{return viewerEmail(r.email.email)}catch{unsafe()}});
 if(new Set(emails).size!==emails.length||['require','exclude'].some(k=>p[k]!=null&&(!Array.isArray(p[k])||p[k].length)))unsafe();
 const body=Object.fromEntries(writeKeys.filter(k=>Object.hasOwn(p,k)&&p[k]!=null).map(k=>[k,p[k]]));
 return {body,emails};
}
function appCheck(a,c){
 if(!record(a)||a.id!==c.app||a.type!=='self_hosted'||!Array.isArray(a.policies)||a.policies.length!==1||a.policies[0]?.id!==c.policy)unsafe();
 const domains=[...(a.domain?[a.domain]:[]),...(a.self_hosted_domains||[])];
 if(domains.some(d=>d!==c.host))unsafe();
 if(a.destinations?.length){
  if(!Array.isArray(a.destinations)||a.destinations.length!==1||a.destinations[0]?.type!=='public'||a.destinations[0]?.uri!==c.host||a.destinations[0]?.overrides?.length)unsafe();
 }else if(!domains.length)unsafe();
}
function duration(p,a){
 const value=p.session_duration||a.session_duration;
 if(typeof value!=='string'||!/^\d+(?:h|m|s)(?:\d+(?:h|m|s))*$/.test(value))unsafe();
 return value;
}
export function viewerClient(env,fetcher=fetch){
 const c=viewerConfig(env),base='https://api.cloudflare.com/client/v4/accounts/'+c.account,policyPath='/access/policies/'+c.policy;
 async function call(path,method='GET',body){
  try{
   const r=await fetcher(base+path,{method,headers:{Authorization:'Bearer '+c.token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(7000)});
   if(!r.ok)fail(502,'Cloudflare APIとの通信に失敗しました。再取得してください。');
   const data=await r.json();if(data.success!==true||!record(data.result))fail(502,'Cloudflareから正常な応答がありません。再取得してください。');
   return data;
  }catch(e){if(e.status)throw e;fail(502,'Cloudflare APIとの通信結果を確認できません。再取得してください。')}
 }
 async function snapshot(){
  const [p,app,usage]=await Promise.all([call(policyPath),call('/access/apps/'+c.app),call(policyPath+'/usage?page=1&per_page=100')]);
  const a=app.result,u=usage.result,info=usage.result_info;
  appCheck(a,c);
  if(!Array.isArray(u.apps)||u.apps.length!==1||u.apps[0]?.id!==c.app||!Array.isArray(u.cross_account)||u.cross_account.length!==0||info?.total_count!==1)unsafe();
  const {body,emails}=policyBody(p.result,c),sessionDuration=duration(p.result,a);
  const revision=await viewerDigest(stable({policy:p.result,app:a,usage:u}));
  return {body,emails,revision,sessionDuration};
 }
 const view=s=>({emails:[...s.emails].sort(),revision:s.revision,sessionDuration:s.sessionDuration});
 async function change(input,beforeWrite=async()=>{}){
  const v=viewerTarget(input),s=await snapshot();
  if(v.revision!==s.revision)conflict();
  const i=s.emails.indexOf(v.email);
  if(v.operation==='add'&&i!==-1)fail(409,'既に登録されています。');
  if(v.operation==='remove'&&i===-1)conflict();
  if(v.operation==='remove'&&s.emails.length===1)fail(409,'最後の閲覧者は削除できません。');
  const include=v.operation==='add'?[...s.body.include,{email:{email:v.email}}]:s.body.include.filter((_,j)=>j!==i);
  const expected={...s.body,include};
  await beforeWrite();
  // Never retry an ambiguous PUT. Confirm via a fresh, independently validated GET.
  let writeFailed=false;
  try{await call(policyPath,'PUT',expected)}catch{writeFailed=true}
  let after;try{after=await snapshot()}catch{fail(502,'変更結果を確認できません。再取得してください。')}
  const other=b=>Object.fromEntries(Object.entries(b).filter(([k])=>k!=='include'));
  const expectedEmails=v.operation==='add'?[...s.emails,v.email]:s.emails.filter(e=>e!==v.email);
  if(stable([...after.emails].sort())!==stable(expectedEmails.sort())||stable(other(after.body))!==stable(other(s.body))||after.sessionDuration!==s.sessionDuration)fail(writeFailed?502:409,'変更結果が一致しません。再取得してCloudflare設定を確認してください。');
  return view(after);
 }
 return {read:async()=>view(await snapshot()),change};
}
export async function viewerRate(db,kind){
 const t=seconds(),max=kind==='read'?60:10;
 const row=await db.prepare('INSERT INTO viewer_management_rate(kind,window_started,count) VALUES(?,?,1) ON CONFLICT(kind) DO UPDATE SET count=CASE WHEN window_started<=? THEN 1 ELSE count+1 END,window_started=CASE WHEN window_started<=? THEN ? ELSE window_started END RETURNING count').bind(kind,t,t-60,t-60,t).first();
 if(!row||row.count>max)fail(429,'操作が多すぎます。1分後に再試行してください。');
}
export async function viewerLocked(db,task){
 const t=seconds(),owner=crypto.randomUUID();
 const row=await db.prepare('INSERT INTO viewer_management_lock(id,owner,expires_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,expires_at=excluded.expires_at WHERE viewer_management_lock.expires_at<=? RETURNING owner').bind(owner,t+120,t).first();
 if(row?.owner!==owner)fail(409,'別の更新処理が進行中です。再取得してください。');
 try{return await task(async()=>{const active=await db.prepare('SELECT owner FROM viewer_management_lock WHERE id=1 AND expires_at>?').bind(seconds()+15).first();if(active?.owner!==owner)conflict()})}
 finally{await db.prepare('DELETE FROM viewer_management_lock WHERE id=1 AND owner=?').bind(owner).run()}
}
