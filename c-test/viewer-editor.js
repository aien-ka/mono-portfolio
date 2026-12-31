// Editor only: Cloudflare remains the source of truth.
let viewerListState=null,viewerBusy=false,viewerRequest=0;
async function viewerOpen(){
 if(!admin||!adminToken||!await cmsLeave())return;
 viewerListState=null;view='cms-viewers';viewerRender();
 await viewerRefresh();
}
function viewerRender(message='',error=false){
 if(view!=='cms-viewers')return;
 const s=viewerListState;
 app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('閲覧者管理')+cmsTabs('settings')+
 '<p class="viewer-note">公開サイトのメール認証を許可するアドレスを管理します。</p>'+
 '<div class="viewer-status '+(error?'form-error':'')+'" role="'+(error?'alert':'status')+'">'+esc(message)+'</div>'+
 (s?'<form class="viewer-controls form" id="viewer-add"><label class="field">メールアドレス<input name="email" type="email" inputmode="email" autocomplete="off" maxlength="254" required></label><button type="submit" class="primary">＋ 追加</button></form>':'')+
 '<div class="viewer-head"><h2>許可済み'+(s?'（'+s.emails.length+'）':'')+'</h2><button type="button" class="secondary viewer-reload" id="viewer-refresh">再取得</button></div>'+
 (s?'<div class="viewer-list">'+s.emails.map((email,i)=>'<div class="viewer-row"><span>'+esc(email)+'</span><button class="secondary" type="button" data-viewer-remove="'+i+'" '+(s.emails.length===1?'disabled':'')+'>削除</button></div>').join('')+'</div><p class="viewer-note">削除後も取得済みの認証セッションが残る場合があります。現在のセッション期間：'+esc(s.sessionDuration)+'。即時失効は保証しません。</p>':'')+
 '<button class="secondary cms-full" data-action="cms-site">サイト設定に戻る</button></section>';
 $('#viewer-refresh').onclick=viewerRefresh;
 const form=$('#viewer-add');if(form)form.onsubmit=e=>{e.preventDefault();const email=String(new FormData(form).get('email')||'').trim();viewerUpdate('add',email)};
 for(const button of app.querySelectorAll('[data-viewer-remove]'))button.onclick=()=>viewerUpdate('remove',s.emails[Number(button.dataset.viewerRemove)]);
 if(viewerBusy)for(const el of app.querySelectorAll('button,input'))el.disabled=true;
}
async function viewerRefresh(){
 if(viewerBusy||view!=='cms-viewers')return;
 const id=++viewerRequest;viewerBusy=true;viewerListState=null;viewerRender('読み込み中…');
 try{const s=await apiJSON('/editor/viewers');if(view==='cms-viewers'&&id===viewerRequest)viewerListState=s}
 catch(e){if(view==='cms-viewers'&&id===viewerRequest){viewerBusy=false;viewerRender(e.message,true)}return}
 finally{viewerBusy=false}
 if(view==='cms-viewers'&&id===viewerRequest)viewerRender();
}
async function viewerUpdate(operation,email){
 if(viewerBusy||!viewerListState||view!=='cms-viewers')return;
 if(!confirm(email+' を'+(operation==='add'?'追加':'削除')+'しますか？'))return;
 const target={operation,email,revision:viewerListState.revision};viewerBusy=true;viewerRender('再認証してください。');
 let submitted=false;
 try{
  const grant=await editorStepUp('viewer-change',target);
  if(view!=='cms-viewers')return;
  submitted=true;viewerRender('Cloudflareに反映中…');
  viewerListState=await apiJSON('/editor/viewers',{method:'POST',data:target,grant});viewerBusy=false;viewerRender('反映を確認しました。');
 }catch(e){
  if(submitted)viewerListState=null;
  viewerBusy=false;viewerRender(e.message,true);
  const form=$('#viewer-add');if(form&&operation==='add')form.elements.email.value=email;
 }finally{viewerBusy=false}
}
