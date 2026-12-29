const preview=document.querySelector('#preview'), detail=document.querySelector('#detail');
let featured=0;
const storyEscape=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
let storyView='list',storyTag='',storyScroll={};
const storyItems=()=>storyTag?storyWorks.filter(w=>w.cat===storyTag):storyWorks;
const storyCurrent=()=>storyItems()[featured];
const storyListKey=(tag)=>tag||'all';
function rememberStoryScroll(){const el=preview.querySelector('.story-home');if(el)storyScroll[storyListKey(storyTag)]=el.scrollTop}
function readStoryRoute(){
 const u=new URL(location.href),tag=u.searchParams.get('tag'),key=u.searchParams.get('work');
 storyTag=storyCategories.includes(tag)?tag:'';
 const n=storyItems().findIndex(w=>w.key===key);
 storyView=n>=0?'viewer':'list';featured=n>=0?n:0;
}
function writeStoryRoute(replace=false){
 const u=new URL(location.href);u.searchParams.delete('concept');u.searchParams.delete('solo');
 if(storyTag)u.searchParams.set('tag',storyTag);else u.searchParams.delete('tag');
 if(storyView==='viewer'&&storyCurrent())u.searchParams.set('work',storyCurrent().key);else u.searchParams.delete('work');
 u.hash='';history[replace?'replaceState':'pushState'](null,'',u);
}
function goStory(view,tag='',key='',replace=false,restore=false){
 rememberStoryScroll();resetStoryGesture();if(detail.open)detail.close();
 storyTag=storyCategories.includes(tag)?tag:'';
 storyView=view;featured=Math.max(0,storyItems().findIndex(w=>w.key===key));
 writeStoryRoute(replace);render();
 const list=preview.querySelector('.story-home');
 if(list&&restore)list.scrollTop=storyScroll[storyListKey(storyTag)]||0;
 const focus=preview.querySelector(storyView==='viewer'?'.story-stage':'.story-home-heading h1');
 if(focus){focus.focus({preventScroll:true})}
}
function storyEventPoster(){
 const e=storyEvent;
 if(e.posterImage)return '<img class="story-event-image" src="'+storyEscape(e.posterImage)+'" alt="'+storyEscape(e.title)+'">';
 return '<span class="story-event-poster"><span class="story-event-copy"><span>NAME / EVENT</span><span class="story-event-title">Works<br>on paper.</span><span>EXHIBITION SAMPLE</span></span>'+art(catalogWorks[4])+'</span>';
}
function storyListMarkup(){
 const tag=storyTag,items=storyItems();
 return '<section class="exhibition" aria-label="作品一覧"><div class="story-frame story-home"><header class="story-home-header"><button class="story-home-logo" data-story-home aria-label="トップページ">NAME<small>ART & DESIGN</small></button><button class="story-home-about" data-story-about>About</button></header><div class="story-home-inner" id="works">'+(!tag&&storyEvent.active?'<button class="story-event" data-story-event aria-label="イベント情報">'+storyEventPoster()+'<span class="story-event-note"><span>'+(storyEvent.demo?'イベント掲載例':storyEscape(storyEvent.date||storyEvent.title))+'</span><span>詳細</span></span></button>':'')+'<div class="'+(tag?'story-home-tag-heading':'')+'">'+(tag?'<button class="story-home-back" data-story-home>‹ All works</button>':'')+'<div class="story-home-heading"><h1 tabindex="-1">'+(tag||'Works')+'</h1><span class="story-home-count">'+items.length+' works</span></div></div><nav class="story-home-tags" aria-label="作品カテゴリー">'+['All',...storyCategories].map(c=>'<button data-story-category="'+(c==='All'?'':c)+'" class="'+((tag||'All')===c?'active':'')+'" aria-current="'+((tag||'All')===c?'page':'false')+'">'+c+'</button>').join('')+'</nav><div class="story-home-grid">'+items.map(w=>'<button class="work" data-story-open="'+w.key+'">'+art(w)+'<strong>'+w.title+'</strong><small>'+w.cat+'</small></button>').join('')+'</div><footer class="story-home-footer"><span>© NAME</span><button data-story-about>Contact</button></footer></div></div></section>';
}

let storyDrag=null,storyBusy=false,storyTimer=null;
const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function storyMarkup(direction=0){
 const items=storyItems(),w=items[featured],count=items.length,style=direction>0?' story-in-next':direction<0?' story-in-prev':'';
 return '<section class="exhibition" aria-label="スワイプで作品を閲覧"><div class="story-frame"><div class="story-stage" id="works" tabindex="0" role="group" aria-label="'+w.title+'。左右スワイプで移動、中央タップで詳細。"><div class="story-backdrop" aria-hidden="true"></div><div class="story-card'+style+'">'+art(w)+'</div><div class="story-text"><h1>'+w.title+'</h1><div class="story-tag-row"><button class="story-tag" data-story-category="'+w.cat+'"># '+w.cat+'</button><div class="story-nav"><button class="story-round" data-story-dir="-1" aria-label="前の作品" '+(count<2?'disabled':'')+'>‹</button><button class="story-round" data-story-dir="1" aria-label="次の作品" '+(count<2?'disabled':'')+'>›</button></div></div><div class="story-help"><span>'+(count>1?'左右にスワイプ':'このカテゴリーの作品')+'</span><span>'+String(featured+1).padStart(2,'0')+' / '+String(count).padStart(2,'0')+'</span></div></div></div><div class="story-chrome"><div class="story-progress" role="progressbar" aria-label="作品の閲覧位置" aria-valuemin="1" aria-valuemax="'+count+'" aria-valuenow="'+(featured+1)+'">'+items.map((_,i)=>'<span class="'+(i===featured?'active':i<featured?'seen':'')+'"></span>').join('')+'</div><div class="story-header"><button class="story-context" data-story-back>‹ '+(storyTag||'Works')+'</button><div class="story-header-actions"><button class="story-mini" data-story-info>Info</button></div></div></div><span class="skip" aria-live="polite">'+(featured+1)+' / '+count+' '+w.title+'</span></div></section>';
}
function updateStory(direction=0,restoreFocus=false){
 if(storyView!=='viewer')return;
 preview.innerHTML=storyMarkup(direction);
 writeStoryRoute(true);
 if(restoreFocus&&direction)preview.querySelector('[data-story-dir="'+direction+'"]').focus({preventScroll:true})
}
function storyGo(delta,animateExit=false,restoreFocus=false){
 if(storyView!=='viewer'||storyBusy||storyItems().length<2)return;storyDrag=null;
 const card=preview.querySelector('.story-card');
 const commit=()=>{storyBusy=false;storyTimer=null;if(storyView!=='viewer')return;const n=storyItems().length;featured=(featured+delta+n)%n;updateStory(delta,restoreFocus)};
 if(animateExit&&card&&!reduceMotion()){storyBusy=true;card.style.transition='transform .18s ease-in, opacity .18s ease-in';card.style.transform='translate3d('+(-delta*115)+'%,0,0) rotate('+(-delta*8)+'deg)';card.style.opacity='.25';storyTimer=setTimeout(commit,185)}else commit();
}
function prepareStoryDialog(){detail.classList.add('story-dialog')}
function openStoryAbout(){
 prepareStoryDialog();document.querySelector('#detail-content').innerHTML='<section class="modal-body"><p class="caption">ART & DESIGN</p><h2 id="detail-title">About NAME</h2><p>作家のプロフィール、得意分野、制作に対する考え方を掲載します。</p><h2>Contact</h2><p>制作のご相談・お問い合わせ先を掲載予定。</p><p class="caption">掲載作品・名前・連絡先は仮の内容です。</p></section>';detail.showModal()
}
function openStoryInfo(){
 if(storyView!=='viewer'||!storyCurrent())return;
 const w=storyCurrent(),info=cWorkDetails[w.key]||{};prepareStoryDialog();
 document.querySelector('#detail-content').innerHTML=art(w,'modal-art')+'<section class="modal-body"><p class="caption">WORK INFO</p><h2 id="detail-title">'+w.title+'</h2><p>'+storyEscape(info.description||w.jp+'。制作背景・コンセプトなどを掲載するためのサンプルです。')+'</p><dl class="story-info-meta"><div><dt>カテゴリー</dt><dd>'+w.cat+'</dd></div><div><dt>制作年</dt><dd>'+storyEscape(info.year||'掲載予定')+'</dd></div><div><dt>制作・仕様</dt><dd>'+storyEscape(info.spec||'掲載予定')+'</dd></div></dl></section>';
 detail.showModal()
}
function openStoryEvent(){
 if(!storyEvent.active)return;
 prepareStoryDialog();document.querySelector('#detail-content').innerHTML=storyEventPoster()+'<section class="modal-body"><p class="caption">'+(storyEvent.demo?'イベント掲載例':'EVENT')+'</p><h2 id="detail-title">'+storyEscape(storyEvent.title)+'</h2><p>'+storyEscape(storyEvent.date)+'</p><p>'+storyEscape(storyEvent.description)+'</p></section>';detail.showModal()
}
function resetStoryGesture(){storyDrag=null;storyBusy=false;clearTimeout(storyTimer);storyTimer=null}
preview.addEventListener('pointerdown',e=>{if(storyView!=='viewer'||storyBusy||e.button!==0||e.target.closest('button'))return;const stage=e.target.closest('.story-stage');if(!stage)return;const card=stage.querySelector('.story-card');if(!card)return;storyDrag={id:e.pointerId,x:e.clientX,y:e.clientY,stage,card,back:stage.querySelector('.story-backdrop'),dir:0};card.classList.remove('story-in-next','story-in-prev');card.style.transition='none';stage.classList.add('dragging');stage.setPointerCapture(e.pointerId)});
preview.addEventListener('pointermove',e=>{const d=storyDrag;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)>Math.abs(dy)*.78){const dir=dx<0?1:-1;if(Math.abs(dx)>10){if(d.dir!==dir){d.dir=dir;d.back.innerHTML=art(storyItems()[(featured+dir+storyItems().length)%storyItems().length]);}d.back.classList.add('visible')}else d.back.classList.remove('visible');d.card.style.transform='translate3d('+dx+'px,0,0) rotate('+Math.max(-13,Math.min(13,dx/18))+'deg)'}else{d.back.classList.remove('visible');d.card.style.transform='translate3d(0,'+Math.min(0,dy*.25)+'px,0)'}});
function finishStoryPointer(e,cancel=false){const d=storyDrag;if(!d||d.id!==e.pointerId)return;storyDrag=null;d.stage.classList.remove('dragging');if(d.stage.hasPointerCapture(e.pointerId))d.stage.releasePointerCapture(e.pointerId);const dx=e.clientX-d.x,dy=e.clientY-d.y;const threshold=Math.max(48,d.stage.clientWidth*.16);if(!cancel&&storyItems().length>1&&Math.abs(dx)>threshold&&Math.abs(dx)>Math.abs(dy)*.8){storyGo(dx<0?1:-1,true);return}d.card.style.transition='transform .18s ease-out';d.card.style.transform='';d.back.classList.remove('visible');if(cancel)return;if(dy<-65&&Math.abs(dy)>Math.abs(dx)){openStoryInfo();return}if(Math.abs(dx)<9&&Math.abs(dy)<9){const r=d.stage.getBoundingClientRect(),pos=(e.clientX-r.left)/r.width;if(pos<.29)storyGo(-1);else if(pos>.71)storyGo(1);else openStoryInfo()}}
preview.addEventListener('pointerup',e=>finishStoryPointer(e));preview.addEventListener('pointercancel',e=>finishStoryPointer(e,true));
document.addEventListener('keydown',e=>{if(storyView!=='viewer'||detail.open||e.target.closest('button'))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();storyGo(e.key==='ArrowRight'?1:-1)}else if((e.key==='Enter'||e.key===' ')&&e.target.closest('.story-stage')){e.preventDefault();openStoryInfo()}});
const art=(w,extra='')=>'<div class="art '+w.key+' '+extra+'" role="img" aria-label="'+w.title+' 仮素材"><span class="placeholder">IMAGE PLACEHOLDER</span></div>';
function render(){preview.innerHTML=storyView==='viewer'?storyMarkup():storyListMarkup()}
window.addEventListener('popstate',()=>{
 resetStoryGesture();if(detail.open)detail.close();readStoryRoute();render();
 const list=preview.querySelector('.story-home');if(list)list.scrollTop=storyScroll[storyListKey(storyTag)]||0;
});
preview.addEventListener('click',e=>{
 const dir=e.target.closest('[data-story-dir]');if(dir){storyGo(Number(dir.dataset.storyDir),false,e.detail===0);return}
 const category=e.target.closest('[data-story-category]');if(category){goStory('list',category.dataset.storyCategory);return}
 const open=e.target.closest('[data-story-open]');if(open){goStory('viewer',storyTag,open.dataset.storyOpen);return}
 if(e.target.closest('[data-story-info]')){openStoryInfo();return}
 if(e.target.closest('[data-story-back]')){goStory('list',storyTag,'',true,true);return}
 if(e.target.closest('[data-story-home]')){goStory('list','','',true,false);return}
 if(e.target.closest('[data-story-about]')){openStoryAbout();return}
 if(e.target.closest('[data-story-event]')){openStoryEvent();return}
 return;
 });
detail.querySelector('.close').addEventListener('click',()=>detail.close());detail.addEventListener('click',e=>{if(e.target===detail)detail.close()});
readStoryRoute();render();
const image=new Image();image.onload=()=>{document.documentElement.style.setProperty('--art-image','url("artwork.webp")');document.body.classList.add('with-art')};image.src='artwork.webp';
const extraImage=new Image();extraImage.onload=()=>{document.documentElement.style.setProperty('--art-image2','url("archive-artwork.webp")');document.body.classList.add('with-extra-art')};extraImage.src='archive-artwork.webp';
