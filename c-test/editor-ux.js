// Editor-only layout and navigation. Public bundle does not include this module.
function uxStatus(w){return workPublicCopy(w.id)?(w.status==='published'?'live':'changed'):'draft'}
function uxWorkRow(w,i,sorting){
 return '<button type="button" class="admin-row" data-action="'+(sorting?'work-sort-row':'edit')+'" data-id="'+esc(w.id)+'" aria-label="'+esc(w.title+(sorting?'、並べ替え':'、編集'))+'">'+thumbMarkup(w)+'<span class="row-info"><b>'+esc(w.title)+'</b><small>'+workBadge(w)+'<span class="row-tags">'+esc(w.tags.join(' / '))+'</span></small></span>'+(sorting?'<span class="row-order">'+(i+1)+'</span><span class="row-grip" aria-hidden="true">≡</span>':'<span class="row-chevron" aria-hidden="true"></span>')+'</button>';
}
function renderAdmin(){
 if(menu)setMenu(false);if(!admin){gate('admin');return}view='admin';
 const sorting=!!workSort,list=workSort||works;
 const filters=[['all','すべて'],['live','公開中'],['changed','変更あり'],['draft','下書き']];
 app.innerHTML='<section class="shell admin-shell ux-dashboard '+(sorting?'work-sorting':'')+'"><header class="admin-head"><h1>作品管理</h1>'+(sorting?'<button class="secondary" data-action="work-sort-cancel">キャンセル</button>':'<button class="secondary" data-action="logout">ログアウト</button>')+'</header>'+
 (sorting?'<div class="work-sort-toolbar"><span>長押しして掲載順を変更</span><button class="primary" data-action="work-sort-done">公開順を保存</button></div>':cmsTabs('works')+
 '<div class="ux-work-head"><button class="primary admin-add" data-action="new">＋ 作品を追加</button><button class="secondary work-recovery-list" data-action="work-recovery-list">編集中データの復旧</button></div>'+
 '<div class="ux-search"><label for="ux-work-search" class="sr-only">作品を検索</label><input id="ux-work-search" type="search" placeholder="作品名・カテゴリー・Client" autocomplete="off"><button type="button" class="secondary" data-ux-action="clear-search" aria-label="検索をクリア" hidden>×</button></div><div class="ux-filters" role="group" aria-label="公開状態で絞り込む">'+filters.map(([key,label])=>'<button type="button" data-ux-filter="'+key+'" aria-pressed="'+(key==='all')+'">'+label+'<span>'+works.filter(w=>key==='all'||uxStatus(w)===key).length+'</span></button>').join('')+'</div>'+
 '<div class="work-list-head"><span id="ux-work-count" role="status">'+works.length+' 件</span>'+(works.length>1?'<button class="secondary" data-action="work-sort-start">掲載順を変更</button>':'')+'</div>')+
 '<section id="work-list">'+list.map((w,i)=>uxWorkRow(w,i,sorting)).join('')+'</section>'+(sorting?'':'<p class="empty ux-empty" id="ux-work-empty" '+(list.length?'hidden':'')+'>'+(list.length?'該当する作品がありません。':'作品はまだありません。')+'</p>')+'</section>';
}
function uxFilterWorks(){
 if(view!=='admin'||workSort)return;
 const search=$('#ux-work-search');if(!search)return;
 const query=search.value.trim().normalize('NFKC').toLocaleLowerCase(),terms=query.split(/\s+/).filter(Boolean),filter=app.querySelector('[data-ux-filter][aria-pressed="true"]')?.dataset.uxFilter||'all';let count=0;
 const byId=new Map(works.map(w=>[w.id,w]));
 for(const row of app.querySelectorAll('#work-list .admin-row')){
  const w=byId.get(row.dataset.id),hay=[w.title,w.client,...w.tags].join(' ').normalize('NFKC').toLocaleLowerCase();
  row.hidden=!((filter==='all'||uxStatus(w)===filter)&&terms.every(q=>hay.includes(q)));if(!row.hidden)count++;
 }
 $('#ux-work-count').textContent=count+' / '+works.length+' 件';
 const empty=$('#ux-work-empty');empty.hidden=count!==0;empty.textContent=works.length?'該当する作品がありません。':'作品はまだありません。';
 const clear=app.querySelector('[data-ux-action="clear-search"]');if(clear)clear.hidden=!search.value;
}
function uxRenderTools(){
 view='cms-tools';app.innerHTML='<section class="shell admin-shell cms-shell ux-tools">'+cmsHeader('運用・認証')+cmsTabs('settings')+'<section class="edit-section"><h2>管理者認証</h2><div class="ux-tool-list"><button class="secondary" data-action="passkey-register">パスキーを登録</button><button class="secondary" data-action="passkey-manage">パスキーの管理</button><button class="secondary" data-action="editor-sessions">ログイン中の端末</button><button class="secondary" data-action="recovery-rotate">回復コードを再発行</button></div></section><section class="edit-section"><h2>運用資料</h2><div class="ux-tool-list"><button type="button" class="secondary" data-ux-action="handbook">運用マニュアル</button></div></section><section class="edit-section"><h2>データ管理</h2><div class="ux-tool-list"><button class="secondary" data-backup-action="open">バックアップ・復元</button><button class="secondary" data-action="export">作品情報を書き出す（JSON）</button><button class="secondary" data-action="import-local">旧テスト版の端末データを移行</button></div></section><button class="secondary cms-full" data-action="cms-site">サイト設定に戻る</button></section>';
}
async function uxOpenHandbook(){
 if(!admin||!adminToken||view!=='cms-tools'||cmsBusy)return;
 const token=adminToken;cmsBusy=true;
 try{
  const guide=await apiJSON('/editor/handbook');
  if(!admin||token!==adminToken||view!=='cms-tools')return;
  if(!Array.isArray(guide.sections)||guide.sections.some(s=>typeof s.title!=='string'||!Array.isArray(s.items)||s.items.some(x=>typeof x!=='string')))throw Error('運用資料の形式を確認できません。');
  view='cms-handbook';
  app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('運用マニュアル')+cmsTabs('settings')+'<p class="file-help">編集サイト専用 / version '+esc(guide.version)+'</p>'+guide.sections.map(s=>'<section class="edit-section"><h2>'+esc(s.title)+'</h2><ul>'+s.items.map(x=>'<li><p>'+esc(x)+'</p></li>').join('')+'</ul></section>').join('')+'<button type="button" class="secondary cms-full" data-ux-action="handbook-back">運用・認証に戻る</button></section>';
  const title=app.querySelector('h1');title?.setAttribute('tabindex','-1');title?.focus({preventScroll:true});window.scrollTo(0,0);
 }catch(e){notify(e.message||'運用資料を読み込めませんでした。')}finally{cmsBusy=false}
}
function uxWorkReadiness(){
 return [['cover','表紙',!!coverItem],['title','作品名',!!draft?.title?.trim()],['tags','カテゴリー',!!draft?.tags?.length]];
}
function uxRequiredMarkup(){
 return '<div class="ux-required" aria-label="必須項目の入力状況">'+uxWorkReadiness().map(([k,label,ok])=>'<button type="button" data-ux-jump="'+k+'" data-ready="'+ok+'" aria-label="'+label+'：'+(ok?'入力済み':'未入力')+'">'+label+'<span aria-hidden="true">'+(ok?'✓':'未入力')+'</span></button>').join('')+'</div>';
}
function uxRefreshRequired(){
 if(view!=='edit'||!draft)return;
 for(const [key,label,ok] of uxWorkReadiness()){
  const b=app.querySelector('[data-ux-jump="'+key+'"]');if(!b)continue;
  b.dataset.ready=String(ok);b.setAttribute('aria-label',label+'：'+(ok?'入力済み':'未入力'));b.querySelector('span').textContent=ok?'✓':'未入力';
 }
}
function uxJumpTo(key){
 const el=key==='cover'?$('#batch-file'):key==='title'?app.querySelector('[data-field="title"]'):app.querySelector('.quick-choices');
 if(!el)return;const target=key==='cover'?el.closest('label'):key==='tags'?el:el.closest('label');
 target?.scrollIntoView({block:'center',behavior:'instant'});
 if(key==='title')el.focus({preventScroll:true});if(key==='tags')el.querySelector('input')?.focus({preventScroll:true});
}
function uxValidationError(msg){
 const el=$('#save-error');if(el){el.textContent=msg;el.setAttribute('tabindex','-1');el.focus({preventScroll:true});el.scrollIntoView({block:'center',behavior:'instant'})}
 notify(msg);
}
app.addEventListener('input',e=>{if(e.target.id==='ux-work-search')uxFilterWorks();else uxRefreshRequired()});
app.addEventListener('change',uxRefreshRequired);
app.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-ux-action],button[data-ux-filter],button[data-ux-jump]');if(!b||b.disabled||!admin||saving||uploading||cmsBusy)return;
 if(b.dataset.uxFilter&&view==='admin'){for(const f of app.querySelectorAll('[data-ux-filter]'))f.setAttribute('aria-pressed',String(f===b));uxFilterWorks()}
 if(b.dataset.uxAction==='clear-search'&&view==='admin'){$('#ux-work-search').value='';uxFilterWorks();$('#ux-work-search').focus()}
 if(b.dataset.uxAction==='tools'&&view==='cms-settings'&&await cmsLeave())uxRenderTools();
 if(b.dataset.uxAction==='handbook'&&view==='cms-tools')await uxOpenHandbook();
 if(b.dataset.uxAction==='handbook-back'&&view==='cms-handbook'){uxRenderTools();app.querySelector('[data-ux-action="handbook"]')?.focus()}
 if(b.dataset.uxJump&&view==='edit'&&!sortMode)uxJumpTo(b.dataset.uxJump);
});
