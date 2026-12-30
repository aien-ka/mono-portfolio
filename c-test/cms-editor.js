// CMS controls loaded only in the editor bundle.
let cmsModel=null,cmsEditing=null,cmsMenuDraft=null,cmsDirty=false,cmsBusy=false;
const cmsAboutFields=[['profile','Profile（プロフィール）'],['activities','制作内容'],['price','Price（制作費）'],['process','Process（制作の流れ）'],['information','Information（基本情報）']];
const cmsTypes=[['heading','見出し'],['text','文章'],['list','箇条書き'],['image','画像'],['link','リンク'],['divider','区切り線']];
function cmsTabs(current){return '<nav class="cms-tabs" aria-label="CMSメニュー"><button data-action="cms-works" '+(current==='works'?'aria-current="page"':'')+'>作品</button><button data-action="cms-pages" '+(current==='pages'?'aria-current="page"':'')+'>ページ</button><button data-action="cms-menu" '+(current==='menu'?'aria-current="page"':'')+'>メニュー</button></nav>'}
function cmsHeader(title){return '<header class="admin-head"><h1>'+esc(title)+'</h1><button class="secondary" data-action="logout">ログアウト</button></header>'}
function cmsFixed(id){return {id,slug:id,title:id.toUpperCase(),blocks:[],fields:id==='about'?Object.fromEntries(cmsAboutFields.map(([k])=>[k,pageSettings[k]])):{intro:'お仕事のご依頼・お問い合わせ',email:pageSettings.email,instagram:pageSettings.instagram},trashed:false}}
function cmsPages(){const draft=cmsModel?.draft.pages||[];return [...['about','contact'].map(id=>draft.find(p=>p.id===id)||cmsFixed(id)),...draft.filter(p=>!['about','contact'].includes(p.id))]}
function cmsPublishedPage(id){return cmsModel?.published.pages.find(p=>p.id===id)}
function cmsMessage(message){const el=$('#cms-error');if(el)el.textContent=message;else notify(message)}
function cmsLeave(){if(cmsBusy)return false;if(cmsDirty&&!confirm('未保存の変更を破棄しますか？'))return false;cmsDirty=false;cmsEditing=null;cmsMenuDraft=null;return true}
async function cmsLoad(){const r=await apiJSON('/cms');if(!Number.isInteger(r.revision)||!r.draft||!r.published)throw Error('CMSデータの読み込みに失敗しました。');cmsModel=r;cmsSetPublic(r.published);return r}
async function cmsOpen(target){if(!admin||!adminToken||!cmsLeave())return;try{await cmsLoad();if(target==='menu'){cmsMenuDraft=clone(cmsModel.draft.menu||cmsModel.published.menu||cmsDefaultMenu());cmsRenderMenu()}else cmsRenderPages()}catch(e){notify(e.message)}}
function cmsRenderPages(){
 view='cms-pages';const list=cmsPages(),active=list.filter(p=>!p.trashed),trash=list.filter(p=>p.trashed);
 const row=p=>{const pub=cmsPublishedPage(p.id),fixed=['about','contact'].includes(p.id),state=fixed&&!pub?'公開中':pub?(JSON.stringify(pub)===JSON.stringify(p)?'公開中':'公開中・未反映の変更あり'):'下書き';return '<button class="cms-page-row" data-cms-action="edit" data-id="'+esc(p.id)+'"><span><strong>'+esc(p.title)+'</strong><small>/ ?page='+esc(p.slug)+'</small></span><span class="cms-state">'+esc(state)+'</span><span class="row-chevron" aria-hidden="true"></span></button>'};
 app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('ページ管理')+cmsTabs('pages')+'<button class="primary admin-add" data-cms-action="new">＋ ページを追加</button><div id="cms-error" class="form-error" role="alert"></div><div class="cms-page-list">'+active.map(row).join('')+'</div>'+(trash.length?'<details class="admin-tools"><summary>ゴミ箱（'+trash.length+'）</summary>'+trash.map(p=>'<div class="cms-trash-row"><span>'+esc(p.title)+'</span><button class="secondary" data-cms-action="restore" data-id="'+esc(p.id)+'">復元</button></div>').join('')+'</details>':'')+'</section>';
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
 if(b.type==='image')inner=(b.asset?'<div class="cms-image-preview">'+artMarkup({asset:b.asset},b.alt||'')+'</div>':'')+'<label class="upload-picker"><span>'+ (b.asset?'画像を変更':'＋ 画像を追加')+'</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-cms-upload="'+i+'"></label>'+f('alt','代替テキスト')+f('caption','説明文',true);
 return '<article class="cms-block"><header><strong>'+esc(cmsTypes.find(x=>x[0]===b.type)?.[1]||b.type)+'</strong><div class="cms-block-tools"><button data-cms-action="up" data-index="'+i+'" aria-label="上へ移動" '+(i===0?'disabled':'')+'>↑</button><button data-cms-action="down" data-index="'+i+'" aria-label="下へ移動" '+(i===cmsEditing.blocks.length-1?'disabled':'')+'>↓</button><button data-cms-action="remove-block" data-index="'+i+'" aria-label="ブロックを削除">×</button></div></header>'+inner+'</article>';
}
function cmsRenderEdit(){
 view='cms-edit';const p=cmsEditing,fixed=['about','contact'].includes(p.id),pub=cmsPublishedPage(p.id),old=cmsModel.draft.pages.some(x=>x.id===p.id);
 let fields=p.id==='about'?cmsAboutFields.map(([k,label])=>cmsField(label,'field:'+k,p.fields[k],{area:true,max:8000})).join(''):p.id==='contact'?cmsField('お問い合わせの説明','field:intro',p.fields.intro,{area:true,max:4000})+cmsField('メールアドレス','field:email',p.fields.email,{type:'email',max:254})+cmsField('Instagram URL','field:instagram',p.fields.instagram,{type:'url'}):'';
 app.innerHTML='<section class="shell editor-shell cms-shell"><header class="admin-head"><h1>'+ (old||fixed?'ページを編集':'ページを追加')+'</h1><button class="secondary" data-cms-action="back">戻る</button></header><section class="edit-section">'+cmsField('ページ名','title',p.title,{max:120})+cmsField('URL（半角英数字とハイフン）','slug',p.slug,{max:64,readonly:fixed})+fields+'</section><section class="edit-section"><h2>'+ (fixed?'追加コンテンツ':'コンテンツ')+'</h2><div class="cms-blocks">'+p.blocks.map(cmsBlockMarkup).join('')+'</div><label class="field">ブロックを追加<select id="cms-add-type">'+cmsTypes.map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')+'</select></label><button type="button" class="secondary cms-full" data-cms-action="add-block">＋ ブロックを追加</button></section><div id="cms-error" class="form-error" role="alert"></div><div class="cms-savebar"><button class="secondary" data-cms-action="preview">プレビュー</button><button class="secondary" data-cms-action="save">下書き保存</button><button class="primary" data-cms-action="publish">公開する</button></div>'+(!fixed&&old?'<div class="cms-danger">'+(pub?'<button class="secondary" data-cms-action="unpublish">非公開にする</button>':'<button class="secondary" data-cms-action="trash">ゴミ箱へ移動</button>')+'</div>':'')+'</section>';
}
function cmsRenderPreview(){view='cms-preview';const p=cmsEditing;app.innerHTML='<section class="shell editor-shell cms-shell"><header class="admin-head"><h1>プレビュー</h1><button class="secondary" data-cms-action="preview-back">編集に戻る</button></header><div class="info-content"><h1>'+esc(p.title)+'</h1>'+cmsPageBody(p.slug,p)+'</div></section>'}
function cmsRenderMenu(){
 view='cms-menu';const rows=cmsMenuDraft||[],pages=[{id:'home',title:'WORKS'},...cmsPages().filter(p=>!p.trashed)];
 app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('メニュー管理')+cmsTabs('menu')+'<div class="cms-menu-list">'+rows.map((m,i)=>'<article class="cms-block"><header><strong>'+esc(m.label||'メニュー項目')+'</strong><div class="cms-block-tools"><button data-cms-action="menu-up" data-index="'+i+'" aria-label="上へ移動" '+(i===0?'disabled':'')+'>↑</button><button data-cms-action="menu-down" data-index="'+i+'" aria-label="下へ移動" '+(i===rows.length-1?'disabled':'')+'>↓</button><button data-cms-action="menu-remove" data-index="'+i+'" aria-label="削除">×</button></div></header><label class="field">表示名<input data-cms-menu="'+i+'" data-key="label" maxlength="80" value="'+esc(m.label)+'"></label><label class="field">リンク種類<select data-cms-menu="'+i+'" data-key="type"><option value="page" '+(m.type==='page'?'selected':'')+'>ページ</option><option value="external" '+(m.type==='external'?'selected':'')+'>外部リンク</option></select></label>'+(m.type==='page'?'<label class="field">リンク先<select data-cms-menu="'+i+'" data-key="target">'+pages.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===m.target?'selected':'')+'>'+esc(p.title)+'</option>').join('')+'</select></label>':'<label class="field">URL<input data-cms-menu="'+i+'" data-key="url" value="'+esc(m.url||'')+'"></label>')+'</article>').join('')+'</div><button class="secondary cms-full" data-cms-action="menu-add">＋ メニュー項目を追加</button><p class="form-error" id="cms-error" role="alert"></p><div class="cms-savebar two"><button class="secondary" data-cms-action="menu-save">下書き保存</button><button class="primary" data-cms-action="menu-publish">公開する</button></div></section>';
}
function cmsMove(list,i,delta){const j=i+delta;if(i<0||j<0||i>=list.length||j>=list.length)return;[list[i],list[j]]=[list[j],list[i]];cmsDirty=true}
async function cmsCommit(action,extra={}){
 if(cmsBusy)return false;cmsBusy=true;const buttons=[...app.querySelectorAll('button:not([disabled])')];buttons.forEach(b=>b.disabled=true);
 try{const result=await apiJSON('/cms',{method:'PUT',data:{revision:cmsModel.revision,action,...extra}});cmsModel=result;cmsSetPublic(result.published);cmsDirty=false;notify(action.includes('publish')&&action!=='unpublish-page'?'公開しました':'保存しました');return true}catch(e){cmsMessage(e.message);return false}finally{cmsBusy=false;buttons.forEach(b=>b.disabled=false)}
}
app.addEventListener('input',e=>{
 const el=e.target;if(view==='cms-edit'&&cmsEditing){if(el.dataset.cmsField){const k=el.dataset.cmsField;if(k.startsWith('field:'))cmsEditing.fields[k.slice(6)]=el.value;else cmsEditing[k]=el.value;cmsDirty=true}
 if(el.dataset.cmsBlock!==undefined){const b=cmsEditing.blocks[Number(el.dataset.cmsBlock)];if(b){b[el.dataset.key]=el.dataset.key==='level'?Number(el.value):el.value;cmsDirty=true}}}
 if(view==='cms-menu'&&el.dataset.cmsMenu!==undefined){const m=cmsMenuDraft[Number(el.dataset.cmsMenu)];if(m){m[el.dataset.key]=el.value;cmsDirty=true;if(el.dataset.key==='type'){if(m.type==='page')m.target='home';else m.url='';cmsRenderMenu()}}}
});
app.addEventListener('change',async e=>{
 const el=e.target;if(view!=='cms-edit'||el.dataset.cmsUpload===undefined||!el.files?.length||cmsBusy)return;
 const file=el.files[0],p=cmsEditing,b=p.blocks[Number(el.dataset.cmsUpload)];if(!b||b.type!=='image')return;
 cmsBusy=true;el.disabled=true;const buttons=[...app.querySelectorAll('button:not([disabled])')];buttons.forEach(x=>x.disabled=true);
 try{if(file.size>8*1024*1024)throw Error('画像は8MBまでです。');const r=await apiJSON('/upload',{method:'POST',raw:file,mime:file.type});if(cmsEditing===p){b.asset=r.asset;cmsDirty=true;cmsRenderEdit()}}catch(ex){cmsMessage(ex.message)}finally{cmsBusy=false;el.disabled=false;buttons.forEach(x=>x.disabled=false)}
});
app.addEventListener('click',async e=>{
 const button=e.target.closest('button[data-cms-action]');if(!button||button.disabled||cmsBusy||!admin)return;const action=button.dataset.cmsAction,i=Number(button.dataset.index),id=button.dataset.id;
 if(action==='new'){cmsNew();return}
 if(action==='edit'){cmsEditing=clone(cmsPages().find(p=>p.id===id));cmsDirty=false;cmsRenderEdit();return}
 if(action==='back'){if(cmsLeave())cmsRenderPages();return}
 if(action==='add-block'){const type=$('#cms-add-type').value;const b=type==='heading'?{type,level:2,text:''}:type==='image'?{type,asset:'',alt:'',caption:''}:type==='link'?{type,url:'',text:''}:type==='divider'?{type}:{type,text:''};cmsEditing.blocks.push(b);cmsDirty=true;cmsRenderEdit();return}
 if(action==='up'||action==='down'){cmsMove(cmsEditing.blocks,i,action==='up'?-1:1);cmsRenderEdit();return}
 if(action==='remove-block'){if(confirm('このブロックを削除しますか？')){cmsEditing.blocks.splice(i,1);cmsDirty=true;cmsRenderEdit()}return}
 if(action==='preview'){cmsRenderPreview();return}
 if(action==='preview-back'){cmsRenderEdit();return}
 if(action==='save'||action==='publish'){if(await cmsCommit(action==='save'?'save-page':'publish-page',{page:cmsEditing})){cmsEditing=null;cmsRenderPages()}return}
 if(action==='unpublish'||action==='trash'){if(cmsDirty){cmsMessage('先に下書きを保存してください。');return}if(confirm(action==='trash'?'ページをゴミ箱へ移動しますか？':'ページを非公開にしますか？')&&await cmsCommit(action==='trash'?'trash-page':'unpublish-page',{id:cmsEditing.id})){cmsEditing=null;cmsRenderPages()}return}
 if(action==='restore'){if(await cmsCommit('restore-page',{id}))cmsRenderPages();return}
 if(action==='menu-add'){cmsMenuDraft.push({type:'page',label:'',target:'home'});cmsDirty=true;cmsRenderMenu();return}
 if(action==='menu-up'||action==='menu-down'){cmsMove(cmsMenuDraft,i,action==='menu-up'?-1:1);cmsRenderMenu();return}
 if(action==='menu-remove'){cmsMenuDraft.splice(i,1);cmsDirty=true;cmsRenderMenu();return}
 if(action==='menu-save'||action==='menu-publish'){if(await cmsCommit(action==='menu-save'?'save-menu':'publish-menu',{menu:cmsMenuDraft}))cmsRenderMenu();return}
});
window.addEventListener('beforeunload',e=>{if(cmsDirty||cmsBusy){e.preventDefault();e.returnValue=''}});
