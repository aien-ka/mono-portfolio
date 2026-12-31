/* Editor-only publication controls, appended after the legacy editor bundle. */
let workPublished=[];
function workPublicCopy(id){return workPublished.find(w=>w.id===id)}
function workStatus(w){return workPublicCopy(w.id)?(w.status==='published'?'公開中':'公開中・変更未反映'):'下書き'}
function workBadge(w){return '<span class="badge '+(workPublicCopy(w.id)?'live':'')+'">'+esc(workStatus(w))+'</span>'}
function workActions(w,existing){
 const pub=workPublicCopy(w.id);
 return '<div class="work-publish-state"><span>'+esc(workStatus(w))+'</span>'+ (pub?'<button class="secondary" data-action="work-preview-live">公開版を確認</button>':'')+'</div>'+workRecoveryMarkup()+uxRequiredMarkup();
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
 if(editingImages.some(x=>!x.image)){uxValidationError('未登録の詳細画像を選択または削除してください。');return}
 const msg=validation(draft);if(msg){uxValidationError(msg);return}
 const copy=clone(draft);copy.title=copy.title.trim();
 const controls=[...app.querySelectorAll('input:not(:disabled),textarea:not(:disabled),select:not(:disabled),button:not(:disabled)')];controls.forEach(x=>x.disabled=true);
 try{await workRecoveryBeforeCommit();await workCommit(status==='published'?'publish':'save',{work:copy});dirty=false;await workRecoveryAfterCommit();draft=null;renderAdmin();notify(status==='published'?'公開しました':workPublicCopy(copy.id)?'下書きを保存しました。公開版は変更されません。':'下書きを保存しました')}
 catch(ex){uxValidationError(ex.message||'保存できませんでした。');workRecoveryMark()}finally{controls.forEach(x=>x.disabled=false)}
}
async function workManage(action){
 if(uploading||saving||sortMode||!draft)return;
 if(dirty){notify('先に入力中の変更を下書き保存してください。');return}
 const labels={unpublish:'この作品を非公開にしますか？ 下書きは保持されます。',revert:'保存済みの下書きを公開版に戻しますか？',delete:'非公開の作品を削除しますか？ 画像ファイルは保持されます。'};
 if(!confirm(labels[action]))return;
 saving=true;const controls=[...app.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')];controls.forEach(x=>x.disabled=true);
 try{await workCommit(action,{id:draft.id});workRecoveryReset();draft=null;dirty=false;renderAdmin();notify(action==='unpublish'?'非公開にしました':action==='revert'?'公開版に戻しました':'作品を削除しました')}
 catch(ex){notify(ex.message||'処理できませんでした。')}finally{saving=false;controls.forEach(x=>x.disabled=false)}
}

/* Private, server-side recovery. Each editor has an independent slot and CAS version. */
let workRecoverySession=null,workRecoveryTimer=null,workRecoveryQueue=Promise.resolve();
function workRecoveryReset(){clearTimeout(workRecoveryTimer);workRecoverySession=null}
function workRecoveryBegin(w){workRecoveryReset();workRecoverySession={slot:crypto.randomUUID(),target:w.id,baseRevision:revision,baseExists:works.some(x=>x.id===w.id),version:0,generation:0,savedGeneration:0,state:'',source:null}}
function workRecoveryMarkup(){const state=workRecoverySession?.state||'';return '<div class="work-recovery-bar"><span id="work-recovery-status" role="status">'+esc(state)+'</span><button class="secondary" data-action="work-recovery-now" '+(workRecoverySession?.state?.startsWith('自動保存失敗')?'':'hidden')+'>再試行</button></div>'}
function workRecoveryState(session,state){session.state=state;if(workRecoverySession!==session)return;const el=$('#work-recovery-status');if(el)el.textContent=state;const button=app.querySelector('[data-action="work-recovery-now"]');if(button)button.hidden=!state.startsWith('自動保存失敗')}
function workRecoveryMark(){
 if(view!=='edit'||!draft||!dirty||!admin)return;
 if(!workRecoverySession)workRecoveryBegin(draft);
 const s=workRecoverySession;s.generation++;workRecoveryState(s,'自動保存待ち');clearTimeout(workRecoveryTimer);
 workRecoveryTimer=setTimeout(()=>{workRecoveryFlush()},1200);
}
function workRecoveryCapture(){
 syncEdit();const i=editingImages.indexOf(coverItem);
 return {work:clone(draft),coverIndex:i<0?null:i};
}
function workRecoveryFlush(){
 clearTimeout(workRecoveryTimer);const s=workRecoverySession;
 if(!s||!draft||!dirty)return Promise.resolve(true);
 if(s.generation===0)s.generation=1;
 if(s.version>0&&s.savedGeneration===s.generation)return Promise.resolve(true);
 const generation=s.generation,token=adminToken;let payload;try{payload=workRecoveryCapture()}catch(e){workRecoveryState(s,'自動保存失敗：'+(e.message||'入力内容を確認してください。'));return Promise.resolve(false)}
 workRecoveryState(s,'復旧データを保存中…');
 workRecoveryQueue=workRecoveryQueue.catch(()=>false).then(async()=>{
  if(!admin||token!==adminToken||workRecoverySession!==s)return false;
  if(s.version>0&&s.savedGeneration>=generation)return true;
  const send=()=>apiJSON('/work-recovery',{method:'PUT',data:{action:'save',slot:s.slot,version:s.version,base_revision:s.baseRevision,base_exists:s.baseExists,payload}});
  try{
   let r;try{r=await send()}catch(e){if(e.status!==409)throw e;
    // A different tab claimed or changed this slot. Preserve both versions.
    s.slot=crypto.randomUUID();s.version=0;r=await send();
   }
   if(!Number.isInteger(r.version)||r.version<1)throw Error('復旧保存結果を確認できません。');
   s.version=r.version;s.savedGeneration=generation;
   if(s.generation===generation)workRecoveryState(s,'復旧データを保存済み');
   return true;
  }catch(e){workRecoveryState(s,'自動保存失敗：'+(e.message||'通信を確認してください。'));return false}
 });
 return workRecoveryQueue;
}
async function workRecoveryBeforeCommit(){clearTimeout(workRecoveryTimer);await workRecoveryQueue}
async function workRecoveryAfterCommit(){
 const s=workRecoverySession;workRecoveryReset();if(!s)return;
 const slots=[...(s.version?[{slot:s.slot,version:s.version}]:[]),...(s.source?[s.source]:[])];
 for(const x of slots)try{await apiJSON('/work-recovery',{method:'PUT',data:{action:'clear',...x}})}catch{notify('作品は保存済みです。復旧データは一覧から整理してください。')}
}
async function workRecoveryLeave(){
 if(uploading||saving||sortMode||!draft)return;
 if(!dirty){workRecoveryReset();draft=null;renderAdmin();return}
 if(!confirm('編集中の内容を復旧データに保存して、管理画面に戻りますか？'))return;
 saving=true;const controls=[...app.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')];controls.forEach(x=>x.disabled=true);
 try{if(!await workRecoveryFlush()){
  if(!confirm('復旧保存に失敗しました。今回の未送信の変更を破棄して戻りますか？'))return;
 }
 workRecoveryReset();draft=null;dirty=false;renderAdmin();
 }finally{saving=false;controls.forEach(x=>x.disabled=false)}
}
async function workShowRecoveryList(){
 try{await workRecoveryQueue;const r=await apiJSON('/work-recovery');
 showDialog('<div class="cms-dialog"><h2>作品の復旧データ</h2><p>編集中の内容です。公開サイトには反映されません。</p>'+r.items.map(x=>'<div class="cms-ops-row"><span>'+esc(x.title.trim()||'無題の作品')+'<small>'+esc(cmsDate(x.updated_at))+'</small></span><button class="secondary" data-work-recovery="resume" data-slot="'+esc(x.slot)+'">復旧</button><button class="secondary" data-work-recovery="clear" data-slot="'+esc(x.slot)+'" data-version="'+x.version+'">削除</button></div>').join('')+(r.items.length?'':'<p>復旧データはありません。</p>')+'</div>');
 }catch(e){notify(e.message)}
}
async function workResumeRecovery(slot){
 const r=await apiJSON('/work-recovery?slot='+encodeURIComponent(slot));const w=r.payload.work;
 // Re-read catalog before restoring so a stale recovery never silently overwrites a newer revision.
 works=await dbRead();const current=works.find(x=>x.id===r.target),changed=r.base_revision!==revision;
 let copy=clone(w),newCopy=Boolean(r.base_exists&&!current);
 const note=newCopy?'元の作品が削除されています。別の新規作品として復旧しますか？':changed?'保存後に他の変更があります。復旧内容を確認してから下書き保存してください。編集画面へ復旧しますか？':'編集画面に復旧しますか？';
 if(!confirm(note))return;
 if(newCopy){copy.id=crypto.randomUUID();copy.status='draft'}
 modal.close();startEdit(copy);
 const s=workRecoverySession;
 if(!newCopy){s.slot=r.slot;s.version=r.version;s.generation=1;s.savedGeneration=1}
 else{s.source={slot:r.slot,version:r.version}}
 s.baseRevision=revision;s.baseExists=!newCopy&&!!current;
 const i=r.payload.coverIndex;
 if(Number.isInteger(i)&&editingImages[i]&&imageEqual(editingImages[i].image,copy.thumb))coverItem=editingImages[i];
 dirty=true;workRecoveryState(s,'復旧済み・下書き未保存');renderEditor();
 workRecoveryMark();
}
modalBody.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-work-recovery]');if(!b||b.disabled||!admin)return;b.disabled=true;
 try{if(b.dataset.workRecovery==='resume')await workResumeRecovery(b.dataset.slot);
 else if(b.dataset.workRecovery==='clear'&&confirm('この復旧データを削除しますか？')){await apiJSON('/work-recovery',{method:'PUT',data:{action:'clear',slot:b.dataset.slot,version:Number(b.dataset.version)}});await workShowRecoveryList()}}
 catch(e){notify(e.message)}finally{b.disabled=false}
});
