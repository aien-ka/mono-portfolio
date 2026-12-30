/* Editor-only publication controls, appended after the legacy editor bundle. */
let workPublished=[];
function workPublicCopy(id){return workPublished.find(w=>w.id===id)}
function workStatus(w){return workPublicCopy(w.id)?(w.status==='published'?'公開中':'公開中・変更未反映'):'下書き'}
function workBadge(w){return '<span class="badge '+(workPublicCopy(w.id)?'live':'')+'">'+esc(workStatus(w))+'</span>'}
function workActions(w,existing){
 const pub=workPublicCopy(w.id);
 return '<div class="work-publish-state"><span>'+esc(workStatus(w))+'</span>'+ (pub?'<button class="secondary" data-action="work-preview-live">公開版を確認</button>':'')+'</div>';
}
function workManagePanel(w,existing){
 if(!existing)return '';const pub=workPublicCopy(w.id);
 return '<details class="admin-tools delete-tools"><summary>公開状態・削除</summary><div class="work-control-list">'+(pub?'<button class="secondary" data-action="work-unpublish">非公開にする</button>'+(w.status==='draft'?'<button class="secondary" data-action="work-revert">公開版に戻す</button>':''):'<button class="danger" data-action="delete">作品を削除</button>')+'</div></details>';
}
async function workCommit(action,extra={}){
 if(!admin||!adminToken)throw Error('管理者としてログインしてください。');
 const r=await apiJSON('/catalog',{method:'PUT',data:{revision,action,...extra}});
 if(!Array.isArray(r.works)||!Array.isArray(r.publishedWorks)||!Number.isInteger(r.revision))throw Error('保存結果を確認できませんでした。');
 revision=r.revision;workPublished=r.publishedWorks;works=splitCatalog(r.works);return r;
}
async function workSave(status){
 if(uploading||!draft)return;syncEdit();
 if(editingImages.some(x=>!x.image)){$('#save-error').textContent='未登録の詳細画像を選択または削除してください。';return}
 const msg=validation(draft);if(msg){$('#save-error').textContent=msg;return}
 const copy=clone(draft);copy.title=copy.title.trim();
 const controls=[...app.querySelectorAll('input:not(:disabled),textarea:not(:disabled),select:not(:disabled),button:not(:disabled)')];controls.forEach(x=>x.disabled=true);
 try{await workCommit(status==='published'?'publish':'save',{work:copy});dirty=false;draft=null;renderAdmin();notify(status==='published'?'公開しました':workPublicCopy(copy.id)?'下書きを保存しました。公開版は変更されません。':'下書きを保存しました')}
 catch(ex){$('#save-error').textContent=ex.message||'保存できませんでした。'}finally{controls.forEach(x=>x.disabled=false)}
}
async function workManage(action){
 if(uploading||saving||sortMode||!draft)return;
 if(dirty){notify('先に入力中の変更を下書き保存してください。');return}
 const labels={unpublish:'この作品を非公開にしますか？ 下書きは保持されます。',revert:'保存済みの下書きを公開版に戻しますか？',delete:'非公開の作品を削除しますか？ 画像ファイルは保持されます。'};
 if(!confirm(labels[action]))return;
 saving=true;const controls=[...app.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')];controls.forEach(x=>x.disabled=true);
 try{await workCommit(action,{id:draft.id});draft=null;dirty=false;renderAdmin();notify(action==='unpublish'?'非公開にしました':action==='revert'?'公開版に戻しました':'作品を削除しました')}
 catch(ex){notify(ex.message||'処理できませんでした。')}finally{saving=false;controls.forEach(x=>x.disabled=false)}
}
