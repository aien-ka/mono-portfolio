// Dedicated notification Worker. No HTTP endpoints or editor login secrets.
const now=()=>Math.floor(Date.now()/1000);
const randomToken=()=>crypto.randomUUID();
const SECURITY_NOTIFICATION_LABELS=Object.freeze({mfa_enrolled:'認証アプリの初回登録',mfa_recovered:'管理者認証の復旧',recovery_codes_rotated:'回復コードの再発行',passkey_enrolled:'パスキーの登録',passkey_removed:'パスキーの削除',viewer_password_changed:'閲覧パスワードの変更'});
function notificationConfig(env){
 const addr=v=>typeof v==='string'&&v.length<=254&&/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(v);
 const to=[env.SECURITY_NOTIFY_EMAIL_1,env.SECURITY_NOTIFY_EMAIL_2],from=env.SECURITY_NOTIFY_FROM;
 if(!env.SECURITY_EMAIL?.send||!addr(from)||!to.every(addr)||to[0].toLowerCase()===to[1].toLowerCase())return null;
 return {to,from};
}
async function drainSecurityNotifications(env){
 const config=notificationConfig(env);if(!config||!env.DB)return;
 const t=now(),rows=(await env.DB.prepare('SELECT n.event_id,n.recipient_slot,n.attempts,e.event,e.created_at FROM security_notification_outbox n JOIN security_events e ON e.id=n.event_id WHERE n.delivered_at IS NULL AND n.next_attempt_at<=? AND n.lease_until<=? ORDER BY n.event_id,n.recipient_slot LIMIT 12').bind(t,t).all()).results||[];
 for(const row of rows){
  const label=SECURITY_NOTIFICATION_LABELS[row.event];if(!label)continue;
  const claim=randomToken(),claimTime=now(),lease=claimTime+300;
  const updated=await env.DB.prepare('UPDATE security_notification_outbox SET claim_id=?,lease_until=?,attempts=attempts+1 WHERE event_id=? AND recipient_slot=? AND delivered_at IS NULL AND next_attempt_at<=? AND lease_until<=?').bind(claim,lease,row.event_id,row.recipient_slot,claimTime,claimTime).run();
  if(updated.meta.changes!==1)continue;
  try{
   const date=new Date(row.created_at*1000).toISOString();
   const result=await env.SECURITY_EMAIL.send({to:config.to[row.recipient_slot-1],from:config.from,subject:'[WORKS] セキュリティ通知：'+label,text:'WORKSで次のセキュリティ操作が記録されました。\n\n操作：'+label+'\n時刻 (UTC)：'+date+'\n通知番号：'+row.event_id+'\n\nこの操作に心当たりがない場合は、既知の管理手段から管理者アカウントの保護と認証情報の確認を行ってください。パスワードや回復コードをメールで返信しないでください。'});
   if(!result||typeof result.messageId!=='string'||!result.messageId)throw Error('delivery not accepted');
   await env.DB.prepare('UPDATE security_notification_outbox SET delivered_at=?,lease_until=0,claim_id=NULL WHERE event_id=? AND recipient_slot=? AND claim_id=?').bind(now(),row.event_id,row.recipient_slot,claim).run();
  }catch{
   const delay=Math.min(3600,30*2**Math.min(row.attempts,7));
   await env.DB.prepare('UPDATE security_notification_outbox SET next_attempt_at=?,lease_until=0,claim_id=NULL WHERE event_id=? AND recipient_slot=? AND claim_id=? AND delivered_at IS NULL').bind(now()+delay,row.event_id,row.recipient_slot,claim).run();
  }
 }
}
async function maintainSecurityRecords(env){
 if(!env.DB)return;
 if(env.EDITOR_AUTH_MODE==='1'){await env.DB.prepare('DELETE FROM editor_action_grants WHERE expires_at<=?').bind(now()).run();await env.DB.prepare('DELETE FROM editor_sessions WHERE expires_at<=?').bind(now()).run()}
 const cutoff=now()-90*86400;
 await env.DB.prepare('DELETE FROM security_auth_failures WHERE minute_bucket<?').bind(cutoff).run();
 await env.DB.prepare('DELETE FROM security_notification_outbox WHERE delivered_at IS NOT NULL AND delivered_at<?').bind(cutoff).run();
 await env.DB.prepare('DELETE FROM security_events WHERE created_at<? AND NOT EXISTS(SELECT 1 FROM security_notification_outbox n WHERE n.event_id=security_events.id)').bind(cutoff).run();
}
export default {
 async fetch(){return new Response(null,{status:404,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})},
 async scheduled(_controller,env){
  if(!notificationConfig(env)||!env.DB)throw Error('Notification bindings or recipient settings missing');
  await drainSecurityNotifications(env);
  await maintainSecurityRecords({...env,EDITOR_AUTH_MODE:'1'});
 }
};
