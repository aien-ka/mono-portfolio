// CMS controls loaded only in the editor bundle.
let cmsModel=null,cmsEditing=null,cmsMenuDraft=null,cmsDirty=false,cmsBusy=false;
const cmsAboutFields=[['profile','Profile（プロフィール）'],['activities','制作内容'],['price','Price（制作費）'],['process','Process（制作の流れ）'],['information','Information（基本情報）']];
const cmsTypes=[['heading','見出し'],['text','文章'],['list','箇条書き'],['image','画像'],['link','リンク'],['divider','区切り線']];
function cmsTabs(current){return '<nav class="cms-tabs" aria-label="CMSメニュー"><button data-action="cms-works" '+(current==='works'?'aria-current="page"':'')+'>作品</button><button data-action="cms-pages" '+(current==='pages'?'aria-current="page"':'')+'>ページ</button><button data-action="cms-menu" '+(current==='menu'?'aria-current="page"':'')+'>メニュー</button><button data-action="cms-media" '+(current==='media'?'aria-current="page"':'')+'>メディア</button><button data-action="cms-site" '+(current==='settings'?'aria-current="page"':'')+'>設定</button></nav>'}
function cmsHeader(title){return '<header class="admin-head"><h1>'+esc(title)+'</h1><button class="secondary" data-action="logout">ログアウト</button></header>'}
function cmsFixed(id){return {id,slug:id,title:id.toUpperCase(),blocks:[],fields:id==='about'?Object.fromEntries(cmsAboutFields.map(([k])=>[k,pageSettings[k]])):{intro:'お仕事のご依頼・お問い合わせ',email:pageSettings.email,instagram:pageSettings.instagram},trashed:false}}
function cmsPages(){const draft=cmsModel?.draft.pages||[];return [...['about','contact'].map(id=>draft.find(p=>p.id===id)||cmsFixed(id)),...draft.filter(p=>!['about','contact'].includes(p.id))]}
function cmsPublishedPage(id){return cmsModel?.published.pages.find(p=>p.id===id)}
function cmsMessage(message){const el=$('#cms-error');if(el)el.textContent=message;else notify(message)}
async function cmsLeave(){
 if(cmsBusy)return false;
 if(cmsSettingsDirty&&!confirm('未保存のサイト設定を破棄しますか？'))return false;
 if(cmsDirty){
  if(!confirm('編集中の内容を復旧データに保存して、編集を終了しますか？'))return false;
  cmsBusy=true;const controls=[...app.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')];controls.forEach(x=>x.disabled=true);
  try{
   if(!await cmsSaveRecovery()&&!confirm('復旧保存に失敗しました。今回の未送信の変更を破棄して戻りますか？'))return false;
  }finally{cmsBusy=false;controls.forEach(x=>x.disabled=false)}
 }
 if(view==='cms-backup')backupReset();cmsResetRecovery();cmsDirty=false;cmsEditing=null;cmsMenuDraft=null;cmsSettingsDraft=null;cmsSettingsDirty=false;return true;
}
async function cmsLoad(){const r=await apiJSON('/cms');if(!Number.isInteger(r.revision)||!r.draft||!r.published)throw Error('CMSデータの読み込みに失敗しました。');cmsModel=r;cmsSetPublic(r.published);return r}
async function cmsOpen(target){if(!admin||!adminToken||!await cmsLeave())return;cmsBusy=true;try{await cmsLoad();if(target==='menu'){cmsMenuDraft=clone(cmsModel.draft.menu||cmsModel.published.menu||cmsDefaultMenu());cmsRenderMenu()}else if(target==='settings'){cmsSettingsDraft={...CMS_SITE_DEFAULTS,...cmsModel.draft.settings};cmsRenderSettings()}else cmsRenderPages()}catch(e){renderAdmin();notify(e.message)}finally{cmsBusy=false}}
function cmsRenderPages(){
 view='cms-pages';const list=cmsPages(),active=list.filter(p=>!p.trashed),trash=list.filter(p=>p.trashed);
 const row=p=>{const pub=cmsPublishedPage(p.id),fixed=['about','contact'].includes(p.id),state=fixed&&!pub?'公開中':pub?(JSON.stringify(pub)===JSON.stringify(p)?'公開中':'公開中・未反映の変更あり'):'下書き';return '<button class="cms-page-row" data-cms-action="edit" data-id="'+esc(p.id)+'"><span><strong>'+esc(p.title)+'</strong><small>/ ?page='+esc(p.slug)+'</small></span><span class="cms-state">'+esc(state)+'</span><span class="row-chevron" aria-hidden="true"></span></button>'};
 app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('ページ管理')+cmsTabs('pages')+'<div class="ux-work-head"><button class="primary admin-add" data-cms-action="new">＋ ページを追加</button><button class="secondary" data-cms-action="recovery">編集中データの復旧</button></div><div id="cms-error" class="form-error" role="alert"></div><div class="cms-page-list">'+active.map(row).join('')+'</div>'+(trash.length?'<details class="admin-tools"><summary>ゴミ箱（'+trash.length+'）</summary>'+trash.map(p=>'<div class="cms-trash-row"><span>'+esc(p.title)+'</span><button class="secondary" data-cms-action="restore" data-id="'+esc(p.id)+'">復元</button></div>').join('')+'</details>':'')+'</section>';
}
function cmsNew(){cmsEditing={id:crypto.randomUUID(),slug:'',title:'',fields:{},blocks:[],trashed:false};cmsDirty=false;cmsRenderEdit()}
function cmsField(label,key,value,opts={}){return '<label class="field">'+esc(label)+(opts.area?'<textarea rows="'+(opts.rows||5)+'" data-cms-field="'+esc(key)+'" maxlength="'+(opts.max||12000)+'">'+esc(value||'')+'</textarea>':'<input data-cms-field="'+esc(key)+'" type="'+(opts.type||'text')+'" maxlength="'+(opts.max||2048)+'" value="'+esc(value||'')+'" '+(opts.readonly?'readonly':'')+'>')+'</label>'}
function cmsBlockMarkup(b,i){
 const f=(key,label,area=false)=>'<label class="field">'+esc(label)+(area?'<textarea rows="4" data-cms-block="'+i+'" data-key="'+key+'">'+esc(b[key]||'')+'</textarea>':'<input data-cms-block="'+i+'" data-key="'+key+'" value="'+esc(b[key]||'')+'">')+'</label>';
 let inner='';
 if(b.type==='heading')inner='<label class="field">見出しレベル<select data-cms-block="'+i+'" data-key="level"><option value="2" '+(b.level!==3?'selected':'')+'>H2</option><option value="3" '+(b.level===3?'selected':'')+'>H3</option></select></label>'+f('text','見出し');
 if(b.type==='text')inner=f('text','本文（Markdown：太字・斜体）',true);
 if(b.type==='list')inner=f('text','1行につき1項目',true);
 if(b.type==='link')inner=f('text','リンク名')+f('url','URL');
 if(b.type==='image')inner=(b.asset?'<div class="cms-image-preview">'+artMarkup({asset:b.asset},b.alt||'')+'</div>':'')+'<label class="upload-picker"><span>'+ (b.asset?'画像を変更':'＋ 画像を追加')+'</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-cms-upload="'+i+'"></label><button class="secondary cms-full" data-cms-action="pick-image" data-index="'+i+'">メディアから選択</button>'+f('alt','代替テキスト')+f('caption','説明文',true);
 return '<article class="cms-block"><header><strong>'+esc(cmsTypes.find(x=>x[0]===b.type)?.[1]||b.type)+'</strong><div class="cms-block-tools"><button data-cms-action="up" data-index="'+i+'" aria-label="上へ移動" '+(i===0?'disabled':'')+'>↑</button><button data-cms-action="down" data-index="'+i+'" aria-label="下へ移動" '+(i===cmsEditing.blocks.length-1?'disabled':'')+'>↓</button><button data-cms-action="remove-block" data-index="'+i+'" aria-label="ブロックを削除">×</button></div></header>'+inner+'</article>';
}
function cmsRenderEdit(){
 view='cms-edit';const p=cmsEditing,fixed=['about','contact'].includes(p.id),pub=cmsPublishedPage(p.id),old=cmsModel.draft.pages.some(x=>x.id===p.id);
 let fields=p.id==='about'?cmsAboutFields.map(([k,label])=>cmsField(label,'field:'+k,p.fields[k],{area:true,max:8000})).join(''):p.id==='contact'?cmsField('お問い合わせの説明','field:intro',p.fields.intro,{area:true,max:4000})+cmsField('メールアドレス','field:email',p.fields.email,{type:'email',max:254})+cmsField('Instagram URL','field:instagram',p.fields.instagram,{type:'url'}):'';
 app.innerHTML='<section class="shell editor-shell cms-shell"><header class="admin-head"><h1>'+ (old||fixed?'ページを編集':'ページを追加')+'</h1><button class="secondary" data-cms-action="back">戻る</button></header><div class="cms-ops">'+(old?'<button class="secondary" data-cms-action="history-page">変更履歴</button>':'')+'<span id="cms-autosave" role="status"></span></div><section class="edit-section">'+cmsField('ページ名','title',p.title,{max:120})+cmsField('URL（半角英数字とハイフン）','slug',p.slug,{max:64,readonly:fixed}) +fields+cmsPageSEOFields(p)+'</section><section class="edit-section"><h2>'+ (fixed?'追加コンテンツ':'コンテンツ')+'</h2><div class="cms-blocks">'+p.blocks.map(cmsBlockMarkup).join('')+'</div><label class="field">ブロックを追加<select id="cms-add-type">'+cmsTypes.map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')+'</select></label><button type="button" class="secondary cms-full" data-cms-action="add-block">＋ ブロックを追加</button></section><div id="cms-error" class="form-error" role="alert"></div><div class="cms-savebar"><button class="secondary" data-cms-action="preview">プレビュー</button><button class="secondary" data-cms-action="save">下書き保存</button><button class="primary" data-cms-action="publish">公開する</button></div>'+(!fixed&&old?'<div class="cms-danger">'+(pub?'<button class="secondary" data-cms-action="unpublish">非公開にする</button>':'<button class="secondary" data-cms-action="trash">ゴミ箱へ移動</button>')+'</div>':'')+'</section>';
}
function cmsRenderPreview(){view='cms-preview';const p=cmsEditing;app.innerHTML='<section class="shell editor-shell cms-shell"><header class="admin-head"><h1>プレビュー</h1><button class="secondary" data-cms-action="preview-back">編集に戻る</button></header><div class="info-content"><h1>'+esc(p.title)+'</h1>'+cmsPageBody(p.slug,p)+'</div></section>'}
function cmsRenderMenu(){
 view='cms-menu';const rows=cmsMenuDraft||[],pages=[{id:'home',title:'WORKS'},...cmsPages().filter(p=>!p.trashed)];
 app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('メニュー管理')+cmsTabs('menu')+'<div class="cms-ops"><button class="secondary" data-cms-action="history-menu">変更履歴</button><button class="secondary" data-cms-action="recovery">復旧データ</button><span id="cms-autosave" role="status"></span></div><div class="cms-menu-list">'+rows.map((m,i)=>'<article class="cms-block"><header><strong>'+esc(m.label||'メニュー項目')+'</strong><div class="cms-block-tools"><button data-cms-action="menu-up" data-index="'+i+'" aria-label="上へ移動" '+(i===0?'disabled':'')+'>↑</button><button data-cms-action="menu-down" data-index="'+i+'" aria-label="下へ移動" '+(i===rows.length-1?'disabled':'')+'>↓</button><button data-cms-action="menu-remove" data-index="'+i+'" aria-label="削除">×</button></div></header><label class="field">表示名<input data-cms-menu="'+i+'" data-key="label" maxlength="80" value="'+esc(m.label)+'"></label><label class="field">リンク種類<select data-cms-menu="'+i+'" data-key="type"><option value="page" '+(m.type==='page'?'selected':'')+'>ページ</option><option value="external" '+(m.type==='external'?'selected':'')+'>外部リンク</option></select></label>'+(m.type==='page'?'<label class="field">リンク先<select data-cms-menu="'+i+'" data-key="target">'+pages.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===m.target?'selected':'')+'>'+esc(p.title)+'</option>').join('')+'</select></label>':'<label class="field">URL<input data-cms-menu="'+i+'" data-key="url" value="'+esc(m.url||'')+'"></label>')+'</article>').join('')+'</div><button class="secondary cms-full" data-cms-action="menu-add">＋ メニュー項目を追加</button><p class="form-error" id="cms-error" role="alert"></p><div class="cms-savebar two"><button class="secondary" data-cms-action="menu-save">下書き保存</button><button class="primary" data-cms-action="menu-publish">公開する</button></div></section>';
}
function cmsMove(list,i,delta){const j=i+delta;if(i<0||j<0||i>=list.length||j>=list.length)return;[list[i],list[j]]=[list[j],list[i]];cmsDirty=true;cmsScheduleRecovery()}
async function cmsCommit(action,extra={}){
 if(cmsBusy)return false;cmsBusy=true;const buttons=[...app.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])')];buttons.forEach(b=>b.disabled=true);
 try{clearTimeout(cmsRecoveryTimer);await cmsRecoveryQueue;const result=await apiJSON('/cms',{method:'PUT',data:{revision:cmsModel.revision,action,...extra}});if(!Number.isInteger(result.revision)||!result.draft||!result.published)throw Error('保存結果を確認できません。公開版と下書きを確認してください。');cmsModel=result;cmsSetPublic(result.published);cmsDirty=false;await cmsClearRecovery();notify(action.includes('publish')&&action!=='unpublish-page'?'公開しました':'保存しました');return true}catch(e){if(cmsDirty)cmsScheduleRecovery();cmsMessage(e.message);return false}finally{cmsBusy=false;buttons.forEach(b=>b.disabled=false)}
}
app.addEventListener('input',e=>{
 const el=e.target;if(view==='cms-edit'&&cmsEditing){if(el.dataset.cmsField){const k=el.dataset.cmsField;if(k.startsWith('field:'))cmsEditing.fields[k.slice(6)]=el.value;else if(k.startsWith('seo:'))cmsEditing.seo={title:'',description:'',...cmsEditing.seo,[k.slice(4)]:el.value};else cmsEditing[k]=el.value;cmsDirty=true;cmsScheduleRecovery()}
 if(el.dataset.cmsBlock!==undefined){const b=cmsEditing.blocks[Number(el.dataset.cmsBlock)];if(b){b[el.dataset.key]=el.dataset.key==='level'?Number(el.value):el.value;cmsDirty=true;cmsScheduleRecovery()}}}
 if(view==='cms-menu'&&el.dataset.cmsMenu!==undefined){const m=cmsMenuDraft[Number(el.dataset.cmsMenu)];if(m){m[el.dataset.key]=el.value;cmsDirty=true;cmsScheduleRecovery();if(el.dataset.key==='type'){if(m.type==='page')m.target='home';else m.url='';cmsRenderMenu()}}}
});
app.addEventListener('change',async e=>{
 const el=e.target;if(view!=='cms-edit'||el.dataset.cmsUpload===undefined||!el.files?.length||cmsBusy)return;
 const file=el.files[0],p=cmsEditing,b=p.blocks[Number(el.dataset.cmsUpload)];if(!b||b.type!=='image')return;
 cmsBusy=true;el.disabled=true;const buttons=[...app.querySelectorAll('button:not([disabled])')];buttons.forEach(x=>x.disabled=true);
 try{const r=await fileToImage(file,false);if(cmsEditing===p){b.asset=r.asset;cmsDirty=true;cmsScheduleRecovery();cmsRenderEdit()}}catch(ex){cmsMessage(ex.message)}finally{cmsBusy=false;el.disabled=false;buttons.forEach(x=>x.disabled=false)}
});
app.addEventListener('click',async e=>{
 const button=e.target.closest('button[data-cms-action]');if(!button||button.disabled||cmsBusy||!admin)return;const action=button.dataset.cmsAction,i=Number(button.dataset.index),id=button.dataset.id;
 if(action==='pick-image'){cmsSelectMedia(a=>{const b=cmsEditing.blocks[i];if(b?.type!=='image')return;b.asset=a.id;if(!b.alt)b.alt=a.alt;cmsDirty=true;cmsScheduleRecovery();cmsRenderEdit()});return}
 if(action==='recovery'){await cmsShowRecoveries();return}
 if(action==='history-page'||action==='history-menu'){await cmsShowHistory(action==='history-page'?'page':'menu');return}
 if(action==='new'){cmsNew();return}
 if(action==='edit'){cmsEditing=clone(cmsPages().find(p=>p.id===id));cmsDirty=false;cmsRenderEdit();return}
 if(action==='back'){if(await cmsLeave())cmsRenderPages();return}
 if(action==='add-block'){const type=$('#cms-add-type').value;const b=type==='heading'?{type,level:2,text:''}:type==='image'?{type,asset:'',alt:'',caption:''}:type==='link'?{type,url:'',text:''}:type==='divider'?{type}:{type,text:''};cmsEditing.blocks.push(b);cmsDirty=true;cmsScheduleRecovery();cmsRenderEdit();return}
 if(action==='up'||action==='down'){cmsMove(cmsEditing.blocks,i,action==='up'?-1:1);cmsRenderEdit();return}
 if(action==='remove-block'){if(confirm('このブロックを削除しますか？')){cmsEditing.blocks.splice(i,1);cmsDirty=true;cmsScheduleRecovery();cmsRenderEdit()}return}
 if(action==='preview'){cmsRenderPreview();return}
 if(action==='preview-back'){cmsRenderEdit();return}
 if(action==='save'||action==='publish'){if(await cmsCommit(action==='save'?'save-page':'publish-page',{page:cmsEditing})){cmsEditing=null;cmsRenderPages()}return}
 if(action==='unpublish'||action==='trash'){if(cmsDirty){cmsMessage('先に下書きを保存してください。');return}if(confirm(action==='trash'?'ページをゴミ箱へ移動しますか？':'ページを非公開にしますか？')&&await cmsCommit(action==='trash'?'trash-page':'unpublish-page',{id:cmsEditing.id})){cmsEditing=null;cmsRenderPages()}return}
 if(action==='restore'){if(await cmsCommit('restore-page',{id}))cmsRenderPages();return}
 if(action==='menu-add'){cmsMenuDraft.push({type:'page',label:'',target:'home'});cmsDirty=true;cmsScheduleRecovery();cmsRenderMenu();return}
 if(action==='menu-up'||action==='menu-down'){cmsMove(cmsMenuDraft,i,action==='menu-up'?-1:1);cmsRenderMenu();return}
 if(action==='menu-remove'){if(!confirm('このメニュー項目を削除しますか？'))return;cmsMenuDraft.splice(i,1);cmsDirty=true;cmsScheduleRecovery();cmsRenderMenu();return}
 if(action==='menu-save'||action==='menu-publish'){if(await cmsCommit(action==='menu-save'?'save-menu':'publish-menu',{menu:cmsMenuDraft}))cmsRenderMenu();return}
});
window.addEventListener('beforeunload',e=>{if(cmsDirty||cmsSettingsDirty||cmsBusy){e.preventDefault();e.returnValue=''}});

/* Operations: recovery is separate from validated draft/public content. */
let cmsRecoverySlot=null,cmsRecoveryTimer=null,cmsRecoveryQueue=Promise.resolve(),cmsRecoveryBase=null,cmsRecoveryGeneration=0,cmsRecoverySaved=-1;
function cmsResetRecovery(){clearTimeout(cmsRecoveryTimer);cmsRecoverySlot=null;cmsRecoveryBase=null;cmsRecoveryGeneration=0;cmsRecoverySaved=-1}
function cmsScheduleRecovery(){if(!cmsDirty||!cmsModel)return;cmsRecoveryGeneration++;if(!cmsRecoverySlot){cmsRecoverySlot=crypto.randomUUID();cmsRecoveryBase=cmsModel.revision}clearTimeout(cmsRecoveryTimer);const el=$('#cms-autosave');if(el)el.textContent='自動保存待ち';cmsRecoveryTimer=setTimeout(cmsSaveRecovery,1200)}
function cmsSaveRecovery(){
 clearTimeout(cmsRecoveryTimer);if(!cmsDirty)return Promise.resolve(true);
 if(!cmsRecoverySlot){cmsRecoverySlot=crypto.randomUUID();cmsRecoveryBase=cmsModel.revision}
 const kind=cmsEditing?'page':'menu',payload=clone(cmsEditing||cmsMenuDraft);if(!payload)return Promise.resolve(false);
 const data={action:'save',slot:cmsRecoverySlot,kind,target:kind==='page'?payload.id:'menu',base_revision:cmsRecoveryBase,payload};
 const generation=cmsRecoveryGeneration,token=adminToken;
 cmsRecoveryQueue=cmsRecoveryQueue.catch(()=>false).then(async()=>{
  if(!admin||adminToken!==token||cmsRecoverySlot!==data.slot)return false;
  if(cmsRecoverySaved>=generation)return true;
  const status=$('#cms-autosave');if(status&&cmsRecoveryGeneration===generation)status.textContent='復旧データを保存中…';
  try{
   const response=await apiJSON('/cms/recovery',{method:'PUT',data});if(response?.ok!==true)throw Error('復旧保存結果を確認できません。');
   if(cmsRecoverySlot===data.slot){cmsRecoverySaved=generation;const el=$('#cms-autosave');if(el&&cmsRecoveryGeneration===generation)el.textContent='復旧データを保存済み'}
   return true;
  }catch(e){const el=$('#cms-autosave');if(el&&cmsRecoverySlot===data.slot&&cmsRecoveryGeneration===generation)el.textContent='自動保存失敗：下書きを保存してください';return false}
 });
 return cmsRecoveryQueue;
}
async function cmsClearRecovery(){const slot=cmsRecoverySlot;cmsResetRecovery();if(slot)try{await apiJSON('/cms/recovery',{method:'PUT',data:{action:'clear',slot}})}catch{notify('保存済みですが、復旧データの削除に失敗しました。')}}
const cmsDate=t=>new Date(t*1000).toLocaleString('ja-JP');
async function cmsShowRecoveries(){try{await cmsRecoveryQueue;const {items}=await apiJSON('/cms/recovery');showDialog('<div class="cms-dialog"><h2>編集中データの復旧</h2><p>自動保存された入力内容です。公開はされません。復旧を行うと独立した編集データが作成されます。元の復旧データは確認後に削除できます。</p>'+items.map(r=>'<div class="cms-ops-row"><span>'+esc(r.kind==='menu'?'メニュー':cmsPages().find(p=>p.id===r.target)?.title||'新規ページ')+'<small>'+esc(cmsDate(r.updated_at))+' / rev '+r.base_revision+'</small></span><button data-ops="recover" data-slot="'+esc(r.slot)+'" class="secondary">復旧</button><button data-ops="discard" data-slot="'+esc(r.slot)+'" class="secondary">削除</button></div>').join('')+(items.length?'':'<p>復旧データはありません。</p>')+'</div>')}catch(e){cmsMessage(e.message)}}
async function cmsShowHistory(kind){try{const id=kind==='page'?cmsEditing.id:'',r=await apiJSON('/cms/history?kind='+kind+'&id='+encodeURIComponent(id));showDialog('<div class="cms-dialog"><h2>変更履歴</h2><p>最大30リビジョン。下書きのみ復元します。</p>'+r.items.map(x=>'<div class="cms-ops-row"><span>rev '+x.revision+'<small>'+esc(cmsDate(x.updated_at))+' / '+esc(x.last_action)+'</small></span><button class="secondary" data-ops="restore-version" data-kind="'+kind+'" data-id="'+esc(id)+'" data-version="'+x.revision+'">復元</button></div>').join('')+(r.items.length?'':'<p>まだ履歴はありません。</p>')+'</div>')}catch(e){cmsMessage(e.message)}}
let cmsMediaOffset=0,cmsArchived=false,cmsMediaItems=[],cmsPicker=null,cmsMediaRequest=0,cmsPickerRequest=0;
function cmsMediaCards(items,picker=false){return '<div class="cms-media-grid">'+items.map(a=>'<article class="cms-media-item">'+(picker?'<button data-ops="pick" data-id="'+esc(a.id)+'" class="cms-media-image" aria-label="画像を選択 '+esc(a.name||a.id)+'">'+artMarkup({asset:a.id},a.alt)+'</button>':'<div class="cms-media-image">'+artMarkup({asset:a.id},a.alt)+'</div>')+'<small>'+esc(a.name||'名称未設定')+'</small><small>'+a.width+' × '+a.height+' / '+esc(a.mime.split('/')[1])+'</small>'+(!picker?'<button class="secondary" data-cms-action="media-meta" data-id="'+esc(a.id)+'">詳細・設定</button>':'')+'</article>').join('')+'</div>'}
async function cmsOpenMedia(){if(!admin||!await cmsLeave())return;cmsMediaOffset=0;cmsArchived=false;await cmsRenderMedia()}
async function cmsRenderMedia(){view='cms-media';const request=++cmsMediaRequest,token=adminToken;try{const r=await apiJSON('/media?offset='+cmsMediaOffset+'&archived='+(cmsArchived?1:0));if(request!==cmsMediaRequest||view!=='cms-media'||!admin||token!==adminToken)return;cmsMediaItems=r.items;app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('メディア管理')+cmsTabs('media')+'<label class="upload-picker"><span>＋ 画像をまとめて登録</span><input id="cms-media-upload" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif"></label><div class="cms-ops"><button class="secondary" data-cms-action="media-archive-toggle">'+(cmsArchived?'通常の画像':'アーカイブ')+'</button><span id="cms-error" role="status"></span></div>'+cmsMediaCards(r.items)+(r.items.length?'':'<p>画像はありません。</p>')+'<div class="cms-ops">'+(cmsMediaOffset?'<button class="secondary" data-cms-action="media-prev">前へ</button>':'')+(r.more?'<button class="secondary" data-cms-action="media-next">次へ</button>':'')+'</div></section>'}catch(e){notify(e.message)}}
async function cmsSelectMedia(onPick,offset=0){const request=++cmsPickerRequest,from=view,token=adminToken,source=draft||cmsEditing||cmsSettingsDraft;try{const r=await apiJSON('/media?offset='+offset);if(request!==cmsPickerRequest||from!==view||!admin||token!==adminToken||source!==(draft||cmsEditing||cmsSettingsDraft))return;cmsPicker={onPick,items:r.items,offset};showDialog('<div class="cms-dialog"><h2>メディアから選択</h2>'+cmsMediaCards(r.items,true)+(r.items.length?'':'<p>登録画像はありません。</p>')+'<div class="cms-ops">'+(offset?'<button class="secondary" data-ops="picker-prev">前へ</button>':'')+(r.more?'<button class="secondary" data-ops="picker-next">次へ</button>':'')+'</div></div>')}catch(e){notify(e.message)}}
function cmsWorkMedia(){if(view!=='edit'||!draft||uploading||saving||sortMode)return;cmsSelectMedia(a=>{if(!draft||view!=='edit')return;const image={asset:a.id};ratioCache.set(a.id,isA4(a.width,a.height));const item=newImage(image,!coverItem&&isA4(a.width,a.height),a.alt);editingImages.push(item);if(!coverItem&&isA4(a.width,a.height))selectCover(item);dirty=true;workRecoveryMark();renderEditor(true)})}
app.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-cms-action],button[data-action="cms-work-media"]');if(!b||!admin||cmsBusy)return;const a=b.dataset.cmsAction;
 if(b.dataset.action==='cms-work-media'){cmsWorkMedia();return}
 if(a==='media-next'||a==='media-prev'||a==='media-archive-toggle'){if(a==='media-archive-toggle'){cmsArchived=!cmsArchived;cmsMediaOffset=0}else cmsMediaOffset=Math.max(0,cmsMediaOffset+(a==='media-next'?30:-30));await cmsRenderMedia()}
 if(a==='media-meta'){const m=cmsMediaItems.find(x=>x.id===b.dataset.id);if(!m)return;showDialog('<div class="cms-dialog"><h2>画像設定</h2><div class="cms-image-preview">'+artMarkup({asset:m.id},m.alt)+'</div><label class="field">名前<input id="media-name" maxlength="250" value="'+esc(m.name)+'"></label><label class="field">代替テキスト<input id="media-alt" maxlength="500" value="'+esc(m.alt)+'"></label><label><input type="checkbox" id="media-archived" '+(m.archived?'checked':'')+'> 選択一覧から非表示にする</label><p>'+ (m.used?'登録済み作品・ページで使用中です。':'現在の作品・ページでは未使用です。')+' 非表示でも既存画像は削除されません。</p><button class="primary cms-full" data-ops="save-media" data-id="'+esc(m.id)+'">保存</button><p id="ops-error" role="alert"></p></div>')}
});
app.addEventListener('change',async e=>{if(e.target.id!=='cms-media-upload'||cmsBusy)return;cmsBusy=true;e.target.disabled=true;let errors=[];try{for(const f of e.target.files){try{const a=await fileToImage(f,false);await apiJSON('/media',{method:'PUT',data:{id:a.asset,name:f.name.slice(0,250),alt:'',archived:false}})}catch(x){errors.push(f.name+'：'+x.message)}}cmsMediaOffset=0;cmsArchived=false;await cmsRenderMedia();if(errors.length)cmsMessage(errors.join(' / '))}finally{cmsBusy=false;e.target.disabled=false}});
modalBody.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-ops]');if(!b||b.disabled||!admin)return;const a=b.dataset.ops;b.disabled=true;
 try{
 if(a==='pick'){const m=cmsPicker?.items.find(x=>x.id===b.dataset.id);if(m){const fn=cmsPicker.onPick;cmsPicker=null;modal.close();fn(m)}}
 if(a==='picker-prev'||a==='picker-next')await cmsSelectMedia(cmsPicker.onPick,Math.max(0,cmsPicker.offset+(a==='picker-next'?30:-30)));
 if(a==='save-media'){await apiJSON('/media',{method:'PUT',data:{id:b.dataset.id,name:$('#media-name').value,alt:$('#media-alt').value,archived:$('#media-archived').checked}});modal.close();await cmsRenderMedia()}
 if(a==='discard'&&confirm('この復旧データを削除しますか？')){await apiJSON('/cms/recovery',{method:'PUT',data:{action:'clear',slot:b.dataset.slot}});await cmsShowRecoveries()}
 if(a==='recover'){const r=await apiJSON('/cms/recovery?slot='+encodeURIComponent(b.dataset.slot));if(!confirm((r.base_revision!==cmsModel.revision?'他の変更が存在します。復旧内容を現在の下書きに上書き保存する前に確認してください。\n':'')+'編集画面に復旧しますか？'))return;if(!await cmsLeave())return;await cmsLoad();if(r.kind==='page'){const p=r.payload;if(!p||typeof p.title!=='string'||typeof p.slug!=='string'||!p.fields||!Array.isArray(p.blocks)||p.blocks.some(x=>!x||!cmsTypes.some(t=>t[0]===x.type)))throw Error('復旧データの形式を確認してください。');cmsEditing=p}else{if(!Array.isArray(r.payload)||r.payload.some(m=>!m||!['page','external'].includes(m.type)))throw Error('復旧データの形式を確認してください。');cmsMenuDraft=r.payload}cmsRecoverySlot=crypto.randomUUID();cmsRecoveryBase=r.base_revision;cmsDirty=true;cmsScheduleRecovery();modal.close();r.kind==='page'?cmsRenderEdit():cmsRenderMenu()}
 if(a==='restore-version'){if(cmsDirty||cmsSettingsDirty){notify('先に現在の変更を保存してください。');return}if(!confirm('選択した履歴を下書きに復元しますか？ 公開中の内容は変わりません。'))return;const kind=b.dataset.kind;if(await cmsCommit('restore-'+kind+'-version',{id:b.dataset.id,version:Number(b.dataset.version)})){modal.close();if(kind==='page'){cmsEditing=clone(cmsPages().find(p=>p.id===b.dataset.id));cmsRenderEdit()}else if(kind==='settings'){cmsSettingsDraft={...CMS_SITE_DEFAULTS,...cmsModel.draft.settings};cmsRenderSettings()}else{cmsMenuDraft=clone(cmsModel.draft.menu);cmsRenderMenu()}}}
 }catch(x){const el=$('#ops-error');if(el)el.textContent=x.message;else notify(x.message)}finally{b.disabled=false}
});

/* Site-level settings: explicit save/publish, existing CMS revision and history. */
let cmsSettingsDraft=null,cmsSettingsDirty=false;
function cmsPageSEOFields(p){return '<details class="optional-fields"><summary>検索・SNS共有設定（任意）</summary>'+cmsField('検索タイトル','seo:title',p.seo?.title,{max:120})+cmsField('検索・共有用説明','seo:description',p.seo?.description,{area:true,rows:3,max:320})+'<p class="file-help">未入力の場合はサイト全体の設定を使用します。</p></details>'}
function cmsWorkSEOFields(){return '<details class="optional-fields"><summary>検索・SNS共有設定（任意）</summary><label class="field">検索タイトル<input data-meta="seoTitle" maxlength="120" value="'+esc(editingMeta.seoTitle||'')+'"></label><label class="field">検索・共有用説明<textarea rows="3" maxlength="320" data-meta="seoDescription">'+esc(editingMeta.seoDescription||'')+'</textarea></label><p class="file-help">未入力なら作品名・サイトの説明を使用します。共有画像は表紙画像です。</p></details>'}
function settingsField(name,key,max,area=false){return '<label class="field">'+esc(name)+(area?'<textarea rows="3" data-site-field="'+key+'" maxlength="'+max+'">'+esc(cmsSettingsDraft[key])+'</textarea>':'<input data-site-field="'+key+'" maxlength="'+max+'" value="'+esc(cmsSettingsDraft[key])+'">')+'</label>'}
function cmsRenderSettings(){
 view='cms-settings';const s=cmsSettingsDraft,publicSettings={...CMS_SITE_DEFAULTS,...cmsModel.published.settings},label=JSON.stringify(s)===JSON.stringify(publicSettings)?'公開版と一致':'公開版に未反映の変更あり';
 app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('サイト設定')+cmsTabs('settings')+'<div class="ux-settings-links"><button class="secondary" data-backup-action="open">バックアップ・復元</button><button class="secondary" data-ux-action="tools">運用・認証</button><button class="secondary" data-action="cms-viewers">閲覧者管理</button></div><div class="cms-ops"><span>'+esc(label)+'</span><button class="secondary" data-site-action="history">変更履歴</button></div><section class="edit-section"><h2>基本情報</h2>'+settingsField('サイト名','siteName',80)+settingsField('コピーライト','copyright',120)+'</section><section class="edit-section"><h2>検索・SNS共有</h2>'+settingsField('サイトのタイトル','title',120)+settingsField('サイトの説明','description',320,true)+'<label class="field">共有画像</label>'+(s.shareImage?'<div class="cms-image-preview site-share-preview">'+artMarkup({asset:s.shareImage},s.shareAlt)+'</div><button class="secondary cms-full" data-site-action="remove-image">画像を解除</button>':'')+'<button class="secondary cms-full" data-site-action="choose-image">メディアから共有画像を選択</button>'+settingsField('共有画像の代替テキスト','shareAlt',200)+'<p class="file-help">この画像は設定を公開すると閲覧・共有用に公開されます。作品の共有画像には公開版の表紙を優先します。</p></section><section class="edit-section"><h2>検索公開</h2><label class="site-index-toggle"><input type="checkbox" data-site-field="indexable" '+(s.indexable?'checked':'')+'> 検索エンジンへの登録を許可する</label><p class="file-help">運用側の公開許可も必要です。Cloudflare Accessによるログイン制限中は検索エンジンやSNSの巡回が制限されます。</p></section><p class="form-error" id="cms-error" role="alert"></p><div class="cms-savebar two"><button class="secondary" data-site-action="save">下書き保存</button><button class="primary" data-site-action="publish">公開する</button></div></section>';
}
app.addEventListener('input',e=>{
 const f=e.target.dataset.siteField;if(view!=='cms-settings'||!cmsSettingsDraft||!f||!Object.hasOwn(CMS_SITE_DEFAULTS,f))return;
 cmsSettingsDraft[f]=f==='indexable'?e.target.checked:e.target.value;cmsSettingsDirty=true;
});
app.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-site-action]');if(!b||b.disabled||cmsBusy||!admin||view!=='cms-settings')return;const a=b.dataset.siteAction;
 if(a==='history'){await cmsShowHistory('settings');return}
 if(a==='choose-image'){await cmsSelectMedia(m=>{if(view!=='cms-settings')return;cmsSettingsDraft.shareImage=m.id;cmsSettingsDraft.shareAlt=m.alt||'';cmsSettingsDirty=true;cmsRenderSettings()});return}
 if(a==='remove-image'){cmsSettingsDraft.shareImage='';cmsSettingsDraft.shareAlt='';cmsSettingsDirty=true;cmsRenderSettings();return}
 if(a==='save'||a==='publish'){
  if(a==='publish'&&!confirm('サイト設定を公開しますか？ 共有画像も公開対象になります。'))return;
  if(await cmsCommit(a==='save'?'save-settings':'publish-settings',{settings:cmsSettingsDraft})){cmsSettingsDirty=false;cmsSettingsDraft={...CMS_SITE_DEFAULTS,...cmsModel.draft.settings};cmsRenderSettings()}
 }
});
