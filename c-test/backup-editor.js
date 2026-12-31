// Editor-only portable archive. No credentials or authentication records are exported.
const backupMagic=new TextEncoder().encode('PORTFOLIO-BACKUP-1\n'),backupLimit=128*1024*1024,backupHeaderLimit=6*1024*1024;
const backupMime=new Set(['image/jpeg','image/png','image/webp','image/gif']);
let backupURL='',backupFile=null,backupInfo=null;
const backupHash=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
function backupReset(){if(backupURL)URL.revokeObjectURL(backupURL);backupURL='';backupFile=null;backupInfo=null}
function backupStatus(t){const el=document.getElementById('backup-status');if(el)el.textContent=t}
function backupRender(){
 view='cms-backup';app.innerHTML='<section class="shell admin-shell cms-shell">'+cmsHeader('バックアップ')+cmsTabs('settings')+'<section class="edit-section"><h2>保存</h2><p class="file-help">保存済みの作品・ページ・メニュー・設定と画像を1ファイルに保存します。非公開作品も含むため安全な場所に保管してください。</p><button class="primary cms-full" data-backup-action="create">バックアップを作成</button><p id="backup-download"></p></section><section class="edit-section"><h2>復元</h2><p class="file-help">選んだ版を下書きへ復元します。同じIDの下書きは置き換わり、その他の作品・ページは残ります。現在の公開版は変更しません。</p><label class="field">バックアップファイル<input id="backup-file" type="file" accept=".pfbackup"></label><div id="backup-summary"></div><label class="field">復元する版<select id="backup-version"><option value="draft">保存済み下書き版</option><option value="published">公開版</option></select></label><button class="secondary cms-full" id="backup-restore" data-backup-action="restore" disabled>下書きへ復元</button></section><p class="file-help">上限：128 MB、画像1,000件。認証情報、変更履歴、編集中の自動保存は対象外です。</p><p id="backup-status" role="status" aria-live="polite"></p></section>';
}
async function backupCreate(){
 const m=await apiJSON('/backup'),parts=[];let size=0;
 for(const [i,a] of m.assets.entries()){
  backupStatus('画像を保存中 '+(i+1)+' / '+m.assets.length);
  const r=await api('/assets/'+a.id),blob=await r.blob();
  if(!backupMime.has(a.mime)||blob.type!==a.mime||!blob.size||blob.size>8*1024*1024)throw Error('画像の形式または容量を確認してください。');
  size+=blob.size;if(size>backupLimit)throw Error('バックアップの容量上限を超えています。');
  a.size=blob.size;a.sha256=await backupHash(blob);parts.push(blob);
 }
 const manifest=new Blob([JSON.stringify(m)]),length=new Uint8Array(4);
 if(manifest.size>backupHeaderLimit)throw Error('バックアップ情報が大きすぎます。');
 new DataView(length.buffer).setUint32(0,manifest.size,true);
 const archive=new Blob([backupMagic,length,await backupHash(manifest),manifest,...parts],{type:'application/octet-stream'});
 if(archive.size>backupLimit)throw Error('バックアップの容量上限を超えています。');
 if(backupURL)URL.revokeObjectURL(backupURL);backupURL=URL.createObjectURL(archive);
 const link=document.createElement('a');link.href=backupURL;link.download='portfolio-'+m.createdAt.slice(0,10)+'.pfbackup';link.textContent='バックアップをダウンロード';link.className='secondary';document.getElementById('backup-download').replaceChildren(link);
 backupStatus('バックアップ作成完了。ファイルをダウンロードしてください。');
}
async function backupInspect(file){
 const start=backupMagic.length+4+64;
 if(!file||file.size<start||file.size>backupLimit)throw Error('ファイルのサイズを確認してください。');
 const header=new Uint8Array(await file.slice(0,start).arrayBuffer());
 if(!backupMagic.every((x,i)=>header[i]===x))throw Error('対応していないバックアップ形式です。');
 const length=new DataView(header.buffer).getUint32(backupMagic.length,true);
 if(length<2||length>backupHeaderLimit||start+length>file.size)throw Error('バックアップ情報が破損しています。');
 const manifest=file.slice(start,start+length);
 if(await backupHash(manifest)!==new TextDecoder().decode(header.slice(backupMagic.length+4)))throw Error('バックアップ情報が破損しています。');
 const m=JSON.parse(await manifest.text());
 if(m.version!==1||!Array.isArray(m.assets)||m.assets.length>1000||!['draft','published'].every(k=>Array.isArray(m.works?.[k])&&m.works[k].length<=200&&Array.isArray(m.cms?.[k]?.pages)&&m.cms[k].pages.length<=50))throw Error('バックアップ情報の形式が不正です。');
 let offset=start+length;const ids=new Set();
 for(const [i,a] of m.assets.entries()){
  if(!a||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(a.id)||ids.has(a.id)||!backupMime.has(a.mime)||!Number.isSafeInteger(a.size)||a.size<1||a.size>8*1024*1024||!/^([a-f0-9]{64})$/.test(a.sha256)||offset+a.size>file.size)throw Error('画像情報が不正です。');
  ids.add(a.id);a.offset=offset;offset+=a.size;
  backupStatus('画像を検証中 '+(i+1)+' / '+m.assets.length);
  if(await backupHash(file.slice(a.offset,offset))!==a.sha256)throw Error('画像が破損しています。復元できません。');
 }
 if(offset!==file.size)throw Error('バックアップのファイルサイズが一致しません。');
 return m;
}
async function backupRestore(){
 if(!backupInfo||!backupFile)return;
 const kind=document.getElementById('backup-version').value;
 if(!confirm('選択した版を下書きへ復元します。同じIDの下書きと画像管理情報は置き換わります。現在の公開版は変更しません。よろしいですか？'))return;
 const [catalog,site]=await Promise.all([apiJSON('/catalog'),apiJSON('/cms')]),current={workRevision:catalog.revision,cmsRevision:site.revision},map=new Map(),media=[];
 const m=backupInfo;
 for(const [i,a] of m.assets.entries()){
  backupStatus('画像を復元中 '+(i+1)+' / '+m.assets.length);
  let id=a.id,reuse=false;
  try{const existing=await (await api('/assets/'+id)).blob();reuse=existing.type===a.mime&&existing.size===a.size&&await backupHash(existing)===a.sha256}catch(e){if(e.status!==404)throw e}
  if(!reuse){const blob=backupFile.slice(a.offset,a.offset+a.size,a.mime);id=(await apiJSON('/upload',{method:'POST',raw:await blob.arrayBuffer(),mime:a.mime})).asset}
  map.set(a.id,id);media.push({id,name:a.name,alt:a.alt,archived:a.archived});
 }
 const remap=id=>{if(!map.has(id))throw Error('バックアップに必要な画像が不足しています。');return map.get(id)};
 const restoredWorks=JSON.parse(JSON.stringify(m.works[kind])),restoredCMS=JSON.parse(JSON.stringify(m.cms[kind]));
 for(const w of restoredWorks){if(w.thumb?.asset)w.thumb.asset=remap(w.thumb.asset);for(const b of w.blocks||[])if(b.image?.asset)b.image.asset=remap(b.image.asset)}
 for(const p of restoredCMS.pages)for(const b of p.blocks||[])if(b.type==='image')b.asset=remap(b.asset);
 if(restoredCMS.settings?.shareImage)restoredCMS.settings.shareImage=remap(restoredCMS.settings.shareImage);
 const result=await apiJSON('/backup',{method:'PUT',data:{version:1,workRevision:current.workRevision,cmsRevision:current.cmsRevision,works:restoredWorks,cms:restoredCMS,media}});
 backupStatus('復元完了：作品 '+result.works+'件、ページ '+result.pages+'件。公開版は変更していません。');
 try{works=await dbRead();await cmsLoad()}catch{backupStatus('復元は完了しました。編集サイトを再読み込みしてください。')}
}
async function backupRun(fn){
 if(cmsBusy)return;cmsBusy=true;const controls=[...app.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled])')];controls.forEach(x=>x.disabled=true);
 try{await fn()}catch(e){backupStatus(e.message||'処理に失敗しました。')}finally{cmsBusy=false;controls.forEach(x=>x.disabled=false);const restore=document.getElementById('backup-restore');if(restore)restore.disabled=!backupInfo}
}
app.addEventListener('click',async e=>{const b=e.target.closest('button[data-backup-action]');if(!b||b.disabled||!admin||cmsBusy)return;const action=b.dataset.backupAction;
 if(action==='open'){if(await cmsLeave()){backupReset();backupRender()}return}
 if(view!=='cms-backup')return;
 if(action==='create')backupRun(backupCreate);if(action==='restore')backupRun(backupRestore);
});
app.addEventListener('change',e=>{if(view!=='cms-backup'||e.target.id!=='backup-file'||cmsBusy)return;backupFile=e.target.files[0];backupInfo=null;document.getElementById('backup-summary').textContent='';document.getElementById('backup-restore').disabled=true;if(!backupFile)return;
 backupRun(async()=>{backupInfo=await backupInspect(backupFile);const m=backupInfo;document.getElementById('backup-summary').textContent='下書き：作品 '+m.works.draft.length+'件、ページ '+m.cms.draft.pages.length+'件 ／ 公開：作品 '+m.works.published.length+'件、ページ '+m.cms.published.pages.length+'件 ／ 画像 '+m.assets.length+'件';backupStatus('ファイルの検証が完了しました。')});
});
