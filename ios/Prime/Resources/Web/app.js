(()=>{
const artworkContract=globalThis.primeArtworkContract;
const root=document.getElementById('prime-square-campaigns'),screen=root.querySelector('#ps-screen');

// The dedicated campaign-code button uses the native bridge, not DOM copy.
for(const event of ['copy','cut','contextmenu','dragstart']){
 document.addEventListener(event,e=>e.preventDefault(),true);
}

// A WebKit compatibility click may arrive even after a touch was cancelled.
// Keep the original contact until a click consumes it or a new contact replaces it.
let lastControlTouch;
document.addEventListener('touchstart',e=>{
 const control=e.target.closest('button,a[href]');
 lastControlTouch=e.touches.length===1&&control?{control,started:e.timeStamp}:null;
},{capture:true,passive:true});
document.addEventListener('touchend',e=>{
 if(lastControlTouch)lastControlTouch.ended=e.timeStamp;
},{capture:true,passive:true});
document.addEventListener('keydown',()=>{lastControlTouch=null;},true);
document.addEventListener('click',e=>{
 const touch=lastControlTouch;
 lastControlTouch=null;
 if(!touch||e.target.closest('button,a[href]')!==touch.control||
    (touch.ended??e.timeStamp)-touch.started<500)return;
 e.preventDefault();
 e.stopImmediatePropagation();
},true);

// Own single-finger navigation taps before WKWebView can interpret a second
// touch as smart zoom. Keep keyboard/VoiceOver clicks on the normal route.
function installNavigationTouchGuard(nav){
 if(!nav)return;
 let tap=null;
 nav.addEventListener('touchstart',e=>{
  tap=null;
  if(e.touches.length!==1||!e.cancelable)return;
  const t=e.touches[0];
  tap={id:t.identifier,x:t.clientX,y:t.clientY,button:e.target.closest('button[data-view]')};
  e.preventDefault();
 },{passive:false});
 nav.addEventListener('touchmove',e=>{
  if(!tap)return;
  const t=Array.from(e.touches).find(t=>t.identifier===tap.id);
  if(!t||e.touches.length!==1||Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>10)tap=null;
 },{passive:true});
 nav.addEventListener('touchcancel',()=>{tap=null;},{passive:true});
 nav.addEventListener('touchend',e=>{
  const start=tap;tap=null;
  if(!start)return;
  if(e.cancelable)e.preventDefault();
  const t=Array.from(e.changedTouches).find(t=>t.identifier===start.id);
  if(!t||e.touches.length||Math.hypot(t.clientX-start.x,t.clientY-start.y)>10)return;
  const end=document.elementFromPoint(t.clientX,t.clientY)?.closest('button[data-view]');
  if(start.button&&end===start.button&&nav.contains(end)&&!end.disabled&&!nav.inert)end.click();
 },{passive:false});
}
installNavigationTouchGuard(root.querySelector('.ps-nav'));

// Cancel only stationary single-finger filter taps. Starting or moving a
// touch remains native so the sheet can scroll and drag to dismiss.
function installFilterTouchGuard(host){
 let tap=null;
 host.addEventListener('touchstart',e=>{
  tap=null;
  if(e.touches.length!==1)return;
  const t=e.touches[0];
  tap={id:t.identifier,x:t.clientX,y:t.clientY,button:e.target.closest('button')};
 },{passive:true});
 host.addEventListener('touchmove',e=>{
  if(!tap)return;
  const t=Array.from(e.touches).find(t=>t.identifier===tap.id);
  if(!t||e.touches.length!==1||Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>10)tap=null;
 },{passive:true});
 host.addEventListener('touchcancel',()=>{tap=null;},{passive:true});
 host.addEventListener('touchend',e=>{
  const start=tap;tap=null;
  if(!start||!e.cancelable)return;
  const t=Array.from(e.changedTouches).find(t=>t.identifier===start.id);
  if(!t||e.touches.length||Math.hypot(t.clientX-start.x,t.clientY-start.y)>10)return;
  e.preventDefault();
  const end=document.elementFromPoint(t.clientX,t.clientY)?.closest('button');
  if(start.button&&end===start.button&&host.contains(end)&&!end.disabled&&!host.inert)end.click();
 },{passive:false});
}

// Shared card ordering: stable while browsing, fresh for each app launch.
function campaignRank(value,seed){let n=2166136261;for(const ch of String(seed)+'|'+value)n=Math.imul(n^ch.charCodeAt(0),16777619);return n>>>0;}
const campaignSessionSeed=Math.random();
function spreadCampaigns(items,scope='cards',seed=campaignSessionSeed){
 const groups=new Map();
 for(const item of items){const name=String(item.brand||item.name||'').trim().toLocaleLowerCase('tr');if(!groups.has(name))groups.set(name,[]);groups.get(name).push(item);}
 const buckets=[...groups].map(([brand,rows])=>({brand,rows:rows.slice().sort((a,b)=>campaignRank(scope+'|'+a.id,seed)-campaignRank(scope+'|'+b.id,seed)),rank:campaignRank(scope+'|'+brand,seed),last:-1}));
 const largest=Math.max(0,...buckets.map(b=>b.rows.length));
 const spacing=Math.max(1,Math.min(buckets.length,Math.floor(items.length/Math.max(1,largest))));
 for(const b of buckets){const others=items.length-b.rows.length;b.rows=b.rows.slice(0,others+1);}
 const ordered=[];let previous='';
 while(true){
  const candidates=buckets.filter(b=>b.rows.length&&b.brand!==previous).sort((a,b)=>b.rows.length-a.rows.length||a.last-b.last||a.rank-b.rank);
  if(!candidates.length)break;
  const feasible=candidates.filter(candidate=>{const rest=buckets.map(b=>({brand:b.brand,count:b.rows.length-(b===candidate?1:0)}));const total=rest.reduce((n,b)=>n+b.count,0);return rest.every(b=>b.count<=(b.brand===candidate.brand?Math.floor(total/2):Math.ceil(total/2)));});
  const safe=feasible.length?feasible:candidates;const distant=safe.filter(b=>b.last<0||ordered.length-b.last+1>=spacing);
  const next=(distant.length?distant:safe)[0];ordered.push(next.rows.shift());next.last=ordered.length;previous=next.brand;
 }
 // When one brand outnumbers all separators, its remaining cards rotate into
 // later launches. They stay available in that brand's explicit campaign list.
 return ordered;
}

let loaded=false,loadError=false,revealBusy=false,deleteBusy=false;
function readLocal(k,f){try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}}
function writeLocal(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}}
// A campaign refresh and a code reveal can encounter the same expired session.
let sessionRenewal=null,sessionRevision=0;
async function server(path,body){
 const bridge=window.webkit?.messageHandlers?.primeAPI;
 if(!bridge)throw Error('Mobil bağlantı başlatılamadı.');
 const analyticsRevision=analyticsEpoch;
 const send=()=>{
  let payload=body;
  if(path==='reveal'&&body?.analytics&&(!analyticsAllowed||analyticsRevision!==analyticsEpoch)){
   const {analytics,...offer}=body;
   payload=offer;
  }
  return bridge.postMessage({path,body:payload||null});
 };
 const epoch=campaignEpoch,revision=sessionRevision;
 let response=await send();
 const cleanup=path==='push/sync'&&body===pushDefaults;
 if(response.status===401&&(path==='campaigns'||path==='reveal'||path==='feedback'||path==='push/sync')&&epoch===campaignEpoch&&(!deleteBusy||cleanup)){
  if(revision===sessionRevision){
   if(!sessionRenewal){
    sessionRenewal=server('access',{}).then(()=>{sessionRevision++;}).finally(()=>{sessionRenewal=null;});
   }
   await sessionRenewal;
  }
  if(epoch===campaignEpoch&&(!deleteBusy||cleanup))response=await send();
 }
 if(response.status<200||response.status>=300)throw Error(response.data?.error||'İşlem tamamlanamadı.');
 return response.data;
}
const officialEnd=o=>o?.expiryEstimated?0:Number(o?.expires)||0;
const expired=o=>officialEnd(o)>0&&officialEnd(o)*1000<=Date.now();
const endDateFormats=new Map();
function campaignEnd(c){
 const official=officialEnd(c);
 const estimate=Number(c.estimatedExpires)||(c.expiryEstimated?Number(c.expires):0);
 const displayed=official||estimate;
 const dateOnly=!!official&&c.expiryPrecision==="day";
 if(displayed>0&&!endDateFormats.has(dateOnly))endDateFormats.set(dateOnly,new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",dateStyle:"long",...(dateOnly?{}:{timeStyle:"short"})}));
 return {expiryLabel:!official&&estimate?"Tahmini kampanya bitişi":"Kampanya bitiş tarihi",expiry:displayed>0?endDateFormats.get(dateOnly).format(displayed*1000):"Bitiş tarihi belirtilmedi"};
}
function asset(value){const v=String(value||'');if(/^[\w.-]+\.(png|jpg|jpeg|webp|svg)$/.test(v))return 'assets/'+v;if(/^assets\/[\w.\/-]+$/.test(v))return v;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
function website(value){try{const u=new URL(String(value||''));return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
function showError(message){if(window.primeShareMode)screen.querySelectorAll('.ps-copyerror').forEach(n=>n.remove());const note=document.createElement('p');note.className='ps-copyerror';note.setAttribute('role','alert');note.textContent=message;(screen.querySelector('.ps-copydialog')||screen.querySelector('.ps-slidefooter')||screen).append(note);}
async function revealCode(){
 if(revealBusy||codeSheetOpen||!current?.hasCode||expired(current))return;
 const campaign=current,request={campaign};
 couponRequest=request;
 revealBusy=true;
 const analytics=analyticsContext();
 const response=server('reveal',analytics?{id:campaign.id,analytics}:{id:campaign.id});
 screen.querySelector('.ps-realtrack')?.setAttribute('aria-busy','true');
 screen.querySelector('[data-reveal-code]')?.setAttribute('aria-disabled','true');
 let code='',error='';
 try{
  const result=await response;
  if(result.expired||couponUnavailable(current)||!sameCouponOffer(campaign.raw,current?.raw))throw Error('Kampanya artık kullanılamıyor.');
  code=String(result.code||'');
  if(!code.trim())throw Error('Kampanya kodu bulunamadı.');
 }catch(failure){
  error=failure.message||'Kampanya kodu alınamadı.';
 }
 if(couponRequest!==request)return;
 revealBusy=false;
 codeCopied=false;
 couponError=error;
 current.code=error?'':code;
 codeSheetOpen=true;
 if(error)trackAnalytics('reveal_error',campaign.id);
 const copying=error?null:copyCurrentCode();
 syncCouponPanel();
 await copying;
}
function inferBenefits(c){if(Array.isArray(c.benefitCategories))return c.benefitCategories;const text=(c.offer+' '+c.description+' '+c.conditions).toLocaleLowerCase('tr');const rules=[['Sepette İndirim',/sepette.{0,30}indirim|sepet.{0,25}tl indirim/],['Ürün İndirimleri',/%\s*\d+.{0,15}indirim/],['İkinci Ürüne İndirim',/ikinci ürün|2\. ürün/],['Çoklu Alım ve Setler',/\bset|çoklu alım|\d+ alana/],['Hediyeli Alışveriş',/hediye/],['İlk Alışveriş',/ilk (alışveriş|sipariş)/],['Puan ve Para İadesi',/puan|para iadesi|cashback/],['Kargo Avantajı',/ücretsiz kargo|kargo bedava/],['Üyelere Özel',/üyelere özel|yeni üye/],['Ödeme Avantajları',/havale|taksit/]];return rules.filter(([,r])=>r.test(text)).map(([name])=>name);}
function isRetiredMarketplace(c){
 const channel=String(c.channel||'').trim();
 if(/^amazon(?:\s*·|$)/i.test(channel)||/^amazon$/i.test(String(c.name||'').trim()))return true;
 return [c.campaignPage,channel].some(value=>{
  const url=website(value);
  return url&&/(^|\.)amazon\.(com\.tr|com)\.?$/i.test(new URL(url).hostname);
 });
}
function hydrate(rows){
 // Rebuild the lookup tables from the same snapshot as the visible catalogue.
 for(const index of [logos,campaignArt,codeBannerArt,lastDayArt,discountRates]){
  for(const key of Object.keys(index))delete index[key];
 }
 offers=rows.filter(c=>!c.demo&&c.active!==0&&!expired(c)&&!isRetiredMarketplace(c)&&!c.productCategories?.includes('makeup')).map(c=>({id:String(c.id),brand:String(c.name||''),title:String(c.offer||''),sub:String(c.description||''),terms:[c.description,c.conditions].filter(Boolean).join('\n\n'),category:'',productCategories:[...new Set(Array.isArray(c.productCategories)?c.productCategories.filter(id=>productCategoryOptions.some(([value])=>value===id)):[])],hasCode:!!Number(c.hasCode),code:'',source:website(c.campaignPage)||website(c.channel),alternateSource:website(c.channel),sourceReferences:c.sourceReferences,expires:officialEnd(c),publishedAt:Number(c.publishedAt)||0,...campaignEnd(c),benefitCategories:inferBenefits(c),artworkReady:['large','compact','square','detail'].every(slot=>!!asset(c.cardArtwork?.[slot])),raw:c}));brandNames=[...new Set(offers.map(o=>o.brand))];for(const o of offers){const c=o.raw;const art=c.cardArtwork||{};if(!Object.hasOwn(logos,o.brand)||!logos[o.brand])logos[o.brand]=asset(c.asset);campaignArt[o.id]={large:asset(art.large),compact:asset(art.compact),square:asset(art.square),detail:asset(art.detail)};codeBannerArt[o.id]=asset(art.code);lastDayArt[o.id]=asset(art.lastDay);const rate=c.discountPercent==null?String(c.offer||'').match(/%\s*(\d+(?:[.,]\d+)?)/)?.[1]:c.discountPercent;discountRates[o.id]=Number(String(rate??'').replace(',','.'))||0;}}
function offerTicket(o){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 1200 400"><rect width="1200" height="400" rx="36" fill="#171719"/><text x="46" y="90" font-family="Arial" font-size="34" fill="#ff7276">KAMPANYA KODU</text><text x="46" y="166" font-family="Arial" font-size="40" fill="white">${esc(o.brand)}</text><text x="46" y="245" font-family="Arial" font-size="46" fill="white">${esc(o.title).slice(0,70)}</text><text x="46" y="340" font-family="Arial" font-size="28" fill="#ff7276">Kodu açmak için dokun</text></svg>`);}
// Refresh only while visible, deduplicate foreground events and retain the last
// successful feed on transport errors. Never reset the user's page or filters.
const campaignRefreshInterval=15000;
let campaignRefreshPending=null,lastCampaignAttempt=0,campaignEpoch=0;
let campaignSignature='',deferredCampaignRows=null;
function sameCouponOffer(a,b){
 return a&&b&&['name','offer','description','conditions','channel','campaignPage','expires','expiryPrecision','expiryEstimated','hasCode'].every(key=>a[key]===b[key])
  &&['seller','campaign','product','brandHome'].every(key=>a.sourceReferences?.[key]===b.sourceReferences?.[key]);
}
function couponUnavailable(campaign){
 if(!campaign||!campaign.hasCode||expired(campaign))return true;
 if(!deferredCampaignRows)return false;
 const fresh=deferredCampaignRows.find(row=>String(row.id)===campaign.id);
 return !fresh||fresh.active===0||!fresh.hasCode||expired(fresh)
  ||!sameCouponOffer(fresh,campaign.raw);
}
function handleCouponUpdate(){
 if(!codeSheetOpen||!current||couponError||!couponUnavailable(current))return;
 current.code='';
 revealBusy=false;
 couponError='Kampanya artık kullanılamıyor.';
 updateCouponContent();
}
let scanFeedAt=0;
function applyCampaignRows(rows){
 scanFeedAt=Date.now();
 const signature=JSON.stringify(rows);
 if(codeSheetOpen){deferredCampaignRows=signature===campaignSignature?null:rows;handleCouponUpdate();return false;}
 const hasExpired=offers.some(expired);
 if(signature===campaignSignature&&!hasExpired)return false;
 // Source timestamps appear only on detail. Keep mounted lists and in-flight
 // image loads alive when the agent merely rechecked an unchanged campaign.
 if(!hasExpired&&view!=='detail'&&rows.length===offers.length&&rows.every((row,i)=>{
  const raw=offers[i].raw;
  if(!raw||raw.id!==row.id)return false;
  const {lastSourceScannedAt:a,lastSourceVerifiedAt:b,...oldFields}=raw;
  const {lastSourceScannedAt:c,lastSourceVerifiedAt:d,...newFields}=row;
  return JSON.stringify(oldFields)===JSON.stringify(newFields);
 })){
  rows.forEach((row,i)=>{offers[i].raw=row;});
  campaignSignature=signature;
  return true;
 }
 const position=capturePage(),previous=new Map(offers.map(o=>[o.id,o]));
 const sameOffer=(a,b)=>JSON.stringify(a,(key,value)=>['lastSourceVerifiedAt','lastSourceScannedAt'].includes(key)?undefined:value)===JSON.stringify(b,(key,value)=>['lastSourceVerifiedAt','lastSourceScannedAt'].includes(key)?undefined:value);
 hydrate(rows);campaignSignature=signature;lastDayMembership=timedMembership();
 const fresh=new Map(offers.map(o=>[o.id,o]));
 for(const offer of offers){const old=previous.get(offer.id);if(old&&sameOffer(old.raw,offer.raw))offer.code=old.code;}
 const reconcile=page=>{if(!page.current)return;page.current=fresh.get(page.current.id)||null;if(page.view==='detail'&&!page.current)page.view='home';};
 for(const page of navigation)reconcile(page);
 reconcile(position);
 if(view!=='inbox'&&settingsViews.includes(view)){current=position.current;return true;}
 // A native capture can outlive an automatic feed refresh.
 if((view==='scan'&&scanBusy)||(window.primeShareMode&&view==='home')){current=position.current;return true;}
 if(position.view===view&&refreshFocusedSearch())return true;
 const detailScroll=screen.querySelector('.ps-detail-scroll');
 const detailOffset=detailScroll?.scrollTop;
 const sourcesOpen=detailScroll?.querySelector('.ps-sheetsource')?.open;
 restorePage(position);
 const refreshedDetail=screen.querySelector('.ps-detail-scroll');
 if(refreshedDetail&&detailOffset!==undefined){
  if(sourcesOpen)refreshedDetail.querySelector('.ps-sheetsource')?.setAttribute('open','');
  refreshedDetail.scrollTop=detailOffset;
 }
 return true;
}
async function refreshCampaigns(foreground=false){
 if((window.primeShareMode&&view!=='detail')||!loaded||deleteBusy||document.hidden||campaignRefreshPending)return;
 const now=Date.now(),interval=foreground?5000:campaignRefreshInterval;
 if(now-lastCampaignAttempt<interval)return;
 lastCampaignAttempt=now;const epoch=campaignEpoch;
 campaignRefreshPending=(async()=>{try{
  const result=await server('campaigns');
  if(epoch!==campaignEpoch||!loaded||deleteBusy)return;
  if(!Array.isArray(result.campaigns))throw Error('Geçersiz kampanya yanıtı.');
  applyCampaignRows(result.campaigns);
 }catch{/* Keep the usable feed; retry at the next throttled opportunity. */}})();
 try{await campaignRefreshPending;}finally{campaignRefreshPending=null;}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshCampaigns(true);});
document.addEventListener('prime-foreground',()=>void refreshCampaigns(true));
setInterval(()=>void refreshCampaigns(),campaignRefreshInterval);
let startupPending=false;
let widgetScanPending=false;
let widgetCamera=false;
function openWidgetScan(camera=widgetCamera){
 widgetCamera=camera;
 if(!loaded){widgetScanPending=true;return;}
 widgetScanPending=false;
 if(deleteBusy||scanBusy)return;
 if(codeSheetOpen||revealBusy)closeCopySheet();
 filterOpen=false;
 clearLaunchDialogs();
 void scanAction(view==='scan'?'again':'open');
 widgetCamera=false;
 if(camera)void scanAction('camera');
}
window.primeWidgetScan=openWidgetScan;
async function start(freshSession=false){
 if(startupPending)return;
 startupPending=true;
 const epoch=++campaignEpoch;
 loaded=false;loadError=false;render();
 try{
  if(freshSession)await server('access',{});
  const result=await server('campaigns');
  if(epoch!==campaignEpoch)return;
  if(!Array.isArray(result.campaigns))throw Error('Geçersiz kampanya yanıtı.');
  hydrate(result.campaigns);scanFeedAt=Date.now();
  campaignSignature=JSON.stringify(result.campaigns);
  lastCampaignAttempt=Date.now();
  lastDayMembership=timedMembership();
  loaded=true;view='home';navigation.length=0;
  if(window.primeShareMode){screen.innerHTML='';screen.hidden=true;void beginShare();return;}
  if(widgetScanPending)openWidgetScan();
  else{render();void openPushCampaign().then(introduce);}
  void syncPushPreferences();
 }catch{
  if(epoch===campaignEpoch){
   loadError=true;render();
   if(window.primeShareMode){
    const cancel=document.createElement('button');cancel.className='ps-bc-alt';
    cancel.textContent='Vazgeç';cancel.onclick=()=>server('share/close');
    screen.querySelector('.ps-nativeempty')?.appendChild(cancel);
   }
  }
 }finally{startupPending=false;}
}
async function deleteData(){if(deleteBusy)return;deleteBusy=true;campaignEpoch++;try{await pushSync?.catch(()=>{});await sessionRenewal?.catch(()=>{});if(pushPreferences.enabled||readLocal('lmprime-push-subscribed',false)){
 const stopped=await server('push/sync',pushDefaults);
 if(stopped.registered!==false)throw Error('Bildirim kaydı kaldırılamadı.');
 pushPreferences=pushDefaults;writeLocal('lmprime-push-v1',pushDefaults);writeLocal('lmprime-push-subscribed',false);
}
const result=await server('delete-account',{});if(result.deleted!==true)throw Error('Silme işlemi doğrulanamadı.');inbox=[];inboxOnly=false;scanTranscript=null;++scanRevision;scanBusy=false;writeLocal(inboxReadKey,[]);setAnalyticsAllowed(false);favorites.clear();persistFavorites();profilePhotoEpoch++;profilePhotoBusy=false;settingsPhoto=null;settingsName='';profileNameDraft='';feedbackDraft={type:feedbackTypes[0],message:'',email:''};feedbackRequest=null;feedbackSuccess=false;profileMessage='';profileError='';writeLocal('lmprime-photo',null);writeLocal('lmprime-name','');pushPreferences=pushDefaults;pushPermission='';pushMessage='';writeLocal('lmprime-push-v1',pushDefaults);writeLocal('lmprime-push-subscribed',false);campaignFilters=emptyCampaignFilters();selectedCategories=[];navigation.length=0;await start(true);}catch(e){showError('Veriler silinemedi. Tekrar dene.');}finally{deleteBusy=false;}}
root.addEventListener('click',async e=>{const a=e.target.closest('a[href]');if(!a)return;e.preventDefault();if(window.primeShareMode){e.stopImmediatePropagation();if(a.dataset.opening)return;screen.querySelectorAll('.ps-copyerror').forEach(n=>n.remove());}if(a.closest('.ps-copydialog')&&current&&couponUnavailable(current)){handleCouponUpdate();return;}const url=website(a.getAttribute('href'));if(!url){showError('Mağaza bağlantısı bulunmuyor.');return;}const id=view==='detail'&&current&&a.closest('[data-detail-id]')?current.id:null;if(id)trackAnalytics('store_click',id);if(window.primeShareMode)a.dataset.opening='1';try{const fallback=website(a.dataset.homeFallback);await server('open-external',fallback?{url,fallback}:{url});if(id)trackAnalytics('store_open',id);}catch(e){if(id)trackAnalytics('store_error',id);showError(e.message);}finally{if(window.primeShareMode)delete a.dataset.opening;}},true);
setInterval(()=>{if(!loaded||document.hidden)return;if(codeSheetOpen){handleCouponUpdate();return;}if(!offers.some(expired))return;const active=offers.filter(o=>!expired(o));applyCampaignRows(active.map(o=>o.raw));},1000);

let offers=[];
const campaignArt={};
let view='home',type='Tümü',brand='' ,query='',current=null,returnView='home',favorites=new Set();
const storageKey='lmprime-favorites';
try{const saved=JSON.parse(localStorage.getItem(storageKey));if(Array.isArray(saved))favorites=new Set(saved);}catch{}
function persistFavorites(){return writeLocal(storageKey,[...favorites]);}
function toggleFavorite(id){const next=new Set(favorites);next.has(id)?next.delete(id):next.add(id);if(!writeLocal(storageKey,[...next])){showError('Favori tercihin kaydedilemedi. Cihazında boş alan açıp tekrar dene.');return false;}favorites=next;trackAnalytics(next.has(id)?'favorite_add':'favorite_remove',id);return true;}
const navigation=[];
function capturePage(){return {view,type,brand,query,current,returnView,discountThreshold,campaignBrand,campaignGroup,campaignOrigin,y:screen.scrollTop,rails:[...screen.querySelectorAll('.ps-carousel,.ps-coderail,.ps-lastdayrail,.ps-marketplacerail,.ps-rounds,.ps-brandrounds,.ps-nativerail')].map(e=>e.scrollLeft)};}
function restorePage(p){if(p.photoSearchFilters){campaignFilters=p.photoSearchFilters;selectedCategories=p.photoSearchCategories;}({view,type,brand,query,current,returnView,discountThreshold,campaignBrand,campaignGroup,campaignOrigin}=p);render();screen.scrollTop=p.y;screen.querySelectorAll('.ps-carousel,.ps-coderail,.ps-lastdayrail,.ps-marketplacerail,.ps-rounds,.ps-brandrounds,.ps-nativerail').forEach((e,i)=>e.scrollLeft=p.rails[i]||0);}
async function copyCurrentCode(){
 const campaign=current,request=couponRequest;
 if(copyBusy||view!=='detail'||!codeSheetOpen||!campaign?.code||couponUnavailable(campaign))return;
 copyBusy=true;
 let copySucceeded=false;
 try{
  await server('copy',{text:campaign.code});
  copySucceeded=true;
  trackAnalytics('copy_success',campaign.id);
 }catch{
  trackAnalytics('copy_error',campaign.id);
 }finally{copyBusy=false;}
 if(couponRequest!==request||!codeSheetOpen||view!=='detail'||current?.id!==campaign.id||!current.code||couponUnavailable(current))return;
 codeCopied=copySucceeded;
 const dialog=screen.querySelector('.ps-copydialog');
 const status=dialog?.querySelector('.ps-coupon-status');
 if(status)status.textContent=codeCopied?'Kod kopyalandı':'Kod panoya kopyalanamadı. Tekrar deneyebilirsin.';
 const retry=dialog?.querySelector('[data-copy-preview]');
 if(retry)retry.hidden=codeCopied;
 if(codeCopied&&document.activeElement===retry)dialog?.querySelector('a, [data-close-copy]')?.focus();
}
const icon=n=>iconMarkup[n]||iconMarkup.tag||'';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const categoryAtlas='assets/support-7a77bc53df45be.webp';
const cats=[["Tümü","sparkles"],["Kampanya Kodu","ticket-percent"],["Son Gün","calendar-clock"],["Sepette İndirim","shopping-cart"],["Ürün İndirimleri","badge-percent"],["İkinci Ürüne İndirim","tags"],["Çoklu Alım ve Setler","shopping-basket"],["Hediyeli Alışveriş","gift"],["İlk Alışveriş","shopping-bag"],["Puan ve Para İadesi","coins"],["Kargo Avantajı","truck"],["Üyelere Özel","badge-check"],["Ödeme Avantajları","credit-card"]];
const categoryAtlasNames=["Kampanya Kodu","Sepette İndirim","Ürün İndirimleri","İkinci Ürüne İndirim","Çoklu Alım ve Setler","Hediyeli Alışveriş","İlk Alışveriş","Puan ve Para İadesi","Kargo Avantajı","Üyelere Özel","Ödeme Avantajları","Son Gün"];
function isLastDay(o,now=Date.now()){const end=Number(o.expires)*1000;return end>now&&end-now<86400000;}
function categoriesFor(o){const list=(o.benefitCategories||[]).filter(n=>n!=='Son Gün'&&n!=='Kampanya Kodu');if(o.hasCode)list.unshift('Kampanya Kodu');if(isLastDay(o))list.push('Son Gün');return [...new Set(list)];}

// A photo identifies the brand. Campaign eligibility remains in the campaign terms.
const photoBrandNames=['Bioderma','CeraVe','Clinique','Aveda','Etat Pur','Institut Esthederm','La Roche Posay','Lancôme','Cosmed Cosmeceuticals','Vichy'];
const scanWords=value=>String(value||'').replace(/[İı]/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const scanKey=value=>scanWords(value).replace(/ /g,'');
const photoBrandAliases={
 celenesbysweden:['celenes'],cerave:['cera ve'],cosmedcosmeceuticals:['cosmed'],
 institutesthederm:['esthederm'],larocheposay:['la rocheposay','laroche posay','larocheposay']
};
function identifyPhoto(text,catalog){
 const words=' '+scanWords(text)+' ';
 const names=new Map([...photoBrandNames,...catalog.map(offer=>offer.brand)].map(name=>[scanKey(name),name]));
 const matches=[...names].filter(([key,name])=>key.length>=3&&
  [scanWords(name),key,[...key].join(' '),...(photoBrandAliases[key]||[])].some(alias=>words.includes(' '+alias+' ')));
 const brands=matches.filter(([key])=>!matches.some(([other])=>other!==key&&
  (photoBrandAliases[other]||[]).some(alias=>scanKey(alias)===key)));
 return brands.length===1?brands[0][1]:'';
}
const photoIcon=path=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
const cameraGlyph=photoIcon('<path d="M3 6.5h4L9 3.5h6l2 3h4a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7.5a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>');
const galleryGlyph=photoIcon('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="m4 18 5-5 3 3 5-6 4 5"/>');
const scanEntry='<button type="button" class="ps-bc-entry" data-scan="open" aria-label="Fotoğrafla Ara">'+cameraGlyph+'</button>';
let scanTranscript=null,scanState='intro',scannedBrand=null,scanBusy=false,scanRevision=0;
function scanPage(){
 const button=(op,label,alt=false,glyph='')=>'<button type="button" class="'+(alt?'ps-bc-alt':'ps-cta')+'" data-scan="'+op+'">'+glyph+label+'</button>';
 const gallery=button('gallery','Galeriden seç',true,galleryGlyph);
 const panel=(title,copy)=>'<div class="ps-nativeempty">'+cameraGlyph+'<h2>'+title+'</h2><p role="status">'+esc(copy)+'</p></div>';
 const empty=scanState==='result';
 let content;
 if(empty){
  const copy=scannedBrand?'Bu markanın şu an aktif kampanyası bulunmuyor, diğer marka kampanyalarını aşağıdan keşfet.':'Marka adı net görünecek şekilde tekrar çek veya galeriden başka bir fotoğraf seç.';
  content=panel('Kampanya bulunamadı',copy)
   +'<div class="ps-bc-retry">'+button('camera','Tekrar çek',false,cameraGlyph)+gallery+'</div>'
   +'<div class="ps-home">'+homeBrandCampaigns(spreadCampaigns(offers,'discovery'))+'</div>';
 }else if(scanState==='offline')content=panel('Bağlantı kurulamadı','Güncel kampanyalar kontrol edilemedi.')+button('retry','Tekrar dene')+button('again','Yeni fotoğraf tara',true);
 else if(scanState==='denied')content=panel('Kamera erişimi kapalı','Galerinden bir ürün fotoğrafı seçebilir veya Ayarlar’dan kamera erişimine izin verebilirsin.')+button('gallery','Galeriden seç',false,galleryGlyph)+button('settings','Ayarları aç',true);
 else if(scanState==='unavailable')content=panel('Görüntü alınamadı','Kamerayı tekrar aç veya başka bir fotoğraf seç.')+button('camera','Kamerayı aç',false,cameraGlyph)+gallery;
 else content=panel('Ürün fotoğrafını çek','Marka adı görünecek şekilde ürünün fotoğrafını çek veya galeriden bir görsel seç.')+button('camera','Kamerayı aç',false,cameraGlyph)+gallery;
 return '<main class="ps-realdetail ps-bc" data-scan-state="'+scanState+'"><header class="ps-detailtop"><button data-scan="back" aria-label="Geri">'+icon('chevron-left')+'</button><strong role="heading" aria-level="1" tabindex="-1">Fotoğrafla Ara</strong></header><div class="ps-bc-body'+(empty?' balanced':'')+'">'+content+'</div></main>';
}
function showScan(state){
 scanState=state;render();screen.scrollTop=0;
 const body=screen.querySelector('.ps-bc-body');if(body)body.scrollTop=0;
 screen.querySelector('.ps-detailtop strong')?.focus({preventScroll:true});
}
async function scanAction(op){
 if(op==='open'){navigation.push(capturePage());view='scan';scanTranscript=null;scannedBrand=null;showScan('intro');return;}
 if(view!=='scan')return;
 if(op==='back'||op==='again'){
  ++scanRevision;scanBusy=false;scanTranscript=null;scannedBrand=null;
  if(scanState!=='intro'||op==='again'){showScan('intro');return;}
  const previous=navigation.pop();if(previous)restorePage(previous);else{view='home';render();}return;
 }
 if(scanBusy)return;
 if(op==='settings'){try{await server('scan/settings');if(view==='scan'&&scanState==='denied')showScan('intro');}catch{if(view==='scan')showScan('denied');}return;}
 if(!['camera','gallery','retry'].includes(op))return;
 const seq=++scanRevision,epoch=campaignEpoch;
 const valid=()=>seq===scanRevision&&view==='scan'&&epoch===campaignEpoch;
 scanBusy=true;
 const target=screen.querySelector('[data-scan="'+op+'"]');
 target?.setAttribute('aria-busy','true');
 try{
  if(op!=='retry'){
   const result=await server('scan/'+op);
   if(!valid()||result.state==='cancel')return;
   if(result.state!=='read'){showScan(result.state==='denied'?'denied':'unavailable');return;}
   scanTranscript=scanWords(result.text);
  }
  if(scanTranscript===null)return;
  if(op==='retry'||Date.now()-scanFeedAt>campaignRefreshInterval){
   try{
    const previousFeed=scanFeedAt;
    if(campaignRefreshPending)await campaignRefreshPending;
    if(!valid())return;
    if(previousFeed===scanFeedAt){
     const feed=await server('campaigns');
     if(!valid())return;
     if(!Array.isArray(feed.campaigns))throw Error();
     applyCampaignRows(feed.campaigns);
    }
   }catch{if(valid())showScan('offline');return;}
  }
  if(!valid())return;
  scannedBrand=identifyPhoto(scanTranscript,offers);
  scanTranscript=null;
  const match=scannedBrand&&offers.find(offer=>scanKey(offer.brand)===scanKey(scannedBrand)&&!expired(offer));
  if(!match){showScan('result');return;}
  navigation.push({...capturePage(),photoSearchFilters:campaignFilters,photoSearchCategories:selectedCategories});
  brand=match.brand;
  query='';type='Tümü';campaignFilters=emptyCampaignFilters();selectedCategories=[];
  scanState='intro';scanTranscript=null;scannedBrand=null;
  view='brand';render();screen.scrollTop=0;
 }catch{if(valid())showScan('unavailable');}
 finally{if(seq===scanRevision){scanBusy=false;target?.removeAttribute('aria-busy');}}
}
function header(){
 return `<header class="ps-homeheader">
  <div class="ps-homebrand"><span class="ps-wordmark">Prime</span>${scanEntry}<button type="button" data-view="settings" aria-label="Profili aç" ${unreadCount()?'aria-describedby="ps-profile-unread"':''}>${icon('user-round')}${inboxBadge(true)}</button></div>
  <button type="button" class="ps-homehero" data-home-all="1">
   <strong>Öne çıkan Prime fırsatları</strong>
   <span>Seçili markaların kampanyalarını keşfet.</span>
   <b>Tüm fırsatları gör ${icon('chevron-right')}</b>
  </button>
  <div class="ps-homequick" aria-label="Kısayollar">
   <button type="button" data-home-categories="1"><i>${icon('ticket-percent')}</i>Kampanya Kategorileri</button>
   <button type="button" data-home-products="1"><i>${icon('shopping-bag')}</i>Ürün Kategorisi</button>
   <button type="button" data-view="brands"><i>${icon('layout-grid')}</i>Tüm Markalar</button>
  </div>
 </header>`;
}
function tag(o){const assigned=categoriesFor(o);const label=type!=='Tümü'&&assigned.includes(type)?type:assigned[0]||o.category;const glyph=cats.find(c=>c[0]===label)?.[1]||'tag';return `<div class="ps-tagrow"><span class="ps-tag">${icon(glyph)}${label}</span></div>`}
function card(o){return poster(o,'feedcard')}
function matchesSearch(o){return matchesQuery(o,query);}
const foldTurkishI=value=>value.normalize('NFC').toLocaleLowerCase('tr').replaceAll('ı','i');
const searchKey=value=>foldTurkishI(value).normalize('NFD').replace(/\p{M}/gu,'');
const searchIndex=new WeakMap();
let lastSearch='',searchTerms=[];
function matchesQuery(o,searchQuery){
 const queryText=searchQuery.trim();
 if(!queryText)return true;
 if(queryText!==lastSearch){
  lastSearch=queryText;
  searchTerms=searchKey(queryText).split(/\s+/u);
 }
 let entry=searchIndex.get(o);
 if(!entry||entry.brand!==o.brand||entry.title!==o.title||entry.sub!==o.sub){
  entry={brand:o.brand,title:o.title,sub:o.sub,text:searchKey([o.brand,o.title,o.sub].join(' '))};
  searchIndex.set(o,entry);
 }
 return searchTerms.every(term=>entry.text.includes(term));
}
function matchingBrands(){return [...new Set(offers.filter(matchesSearch).map(o=>o.brand))];}
function matches(o){return (type==='Tümü'||categoriesFor(o).includes(type))&&matchesSearch(o)}
function feed(arr){arr=arr.filter(matches);if(!arr.length)return '<div class="ps-empty">Bu kategoride kampanya yok.</div>';const ready=spreadCampaigns(arr.filter(o=>o.artworkReady),'feed');const pending=arr.filter(o=>!o.artworkReady);return (ready.length?`<div class="ps-feed">${ready.map(card).join('')}</div>`:'')+(pending.length?campaignRows(pending):'');}
function heading(title){return `<div class="ps-head"><h2>${title}</h2><button data-view="filter" class="ps-filter cursor-interaction">${icon('sliders-horizontal')}Filtrele</button></div>`}
let brandNames=[];
const palettes={"Celenes by Sweden":['#e9f0e7','#294c3d'],"Justin Beauty":['#f8e7ec','#663046'],"The Purest Solutions":['#e8edf6','#273b62'],"L'Occitane":['#fff2c9','#54431b'],"Caudalie":['#e7eee4','#345242'],"Flormar":['#fae3e7','#7d243a'],"Yves Rocher":['#edf0df','#45572c']};
const shortBrand=n=>n==='Celenes by Sweden'?'Celenes':n==='The Purest Solutions'?'The Purest':n;
const logos={};
function brandRounds(){const activeBrands=new Set(offers.filter(o=>!expired(o)).map(o=>o.brand));return `<section class="ps-homemarks"><div class="ps-sectionheading"><h2>Markalar</h2><button type="button" class="ps-seeall cursor-interaction" data-view="brands">Tümü${icon('chevron-right')}</button></div><div class="ps-brandrounds" aria-label="Markalar">${brandNames.filter(n=>activeBrands.has(n)).map(n=>`<button class="cursor-interaction" data-brand="${esc(n)}" aria-label="${esc(n)} kampanyalarını aç"><b><img loading="lazy" decoding="async" ${nativeImageSource(logos[n],true)} alt="${esc(n)} logosu"></b><span class="ps-brandlabel">${esc(n)}</span></button>`).join('')}</div></section>`}
const imageCache={};
const digitalColors={"Celenes by Sweden":['#006d68','#004a49'],"Justin Beauty":['#a92a59','#602c53'],"The Purest Solutions":['#5c56ac','#323c70'],"L'Occitane":['#eabf39','#665020'],"Caudalie":['#476d44','#253e37'],"Flormar":['#f03758','#8e193e'],"Yves Rocher":['#5b791e','#253b26']};
const brandType={"Celenes by Sweden":"Trebuchet MS,Arial,sans-serif","Justin Beauty":"Georgia,Times New Roman,serif","The Purest Solutions":"Verdana,Arial,sans-serif","L'Occitane":"Palatino Linotype,Book Antiqua,serif","Caudalie":"Baskerville,Times New Roman,serif","Flormar":"Arial Narrow,Helvetica Neue,Arial,sans-serif","Yves Rocher":"Gill Sans,Trebuchet MS,sans-serif"};
const referencePalettes={
"Celenes by Sweden":['#086f6d','#ffd767'],"Justin Beauty":['#b5234e','#f7ee63'],"The Purest Solutions":['#293db7','#d4f374'],"L'Occitane":['#a24b12','#ffe15b'],"Caudalie":['#4a235f','#d8ef78'],"Flormar":['#eb173f','#f2ed64'],"Yves Rocher":['#215b35','#ebef7a']
};
const posterHeadlines={
'celenes-sale':['%60 net','indirim'],
'justin-cart':['Sepette','200 TL indirim'],
'tps-tester':['Her siparişe','tester hediye'],
'loccitane-sale':['%30’a varan','indirim'],
'caudalie-shipping':['Ücretsiz','kargo'],
'yves-sale':['Cilt ve saç','bakımında','%40 net indirim'],
'flormar-code':['İlk alışverişe','%25 indirim'],
'justin-code':['İlk alışverişe','%15 indirim'],
'flormar-multi':['2 alana','2 hediye'],
'caudalie-gift':['Deneme boy','hediye'],
'loccitane-gift':['Verbena balm','hediye'],
'justin-club':['Her 1 TL’ye','1 puan']
};
function imagePoster(o,size="large"){const format=size==="square"?"square":size==="detail"?"detail":size==="large"?"large":"compact";return campaignArt[o.id]?.[format]||'';}
// Immutable files reviewed under the former artwork policy contain seller badges.
const artworkWithSellerBadges=new Set([
 'creative-r2-0a01fd81fbae0b9829f5c29de805bb0ee082172c2919e3d14361e7ad1901e36a-v1.webp',
 'creative-r2-472a9eb1f4e29bee150bdebfd7631df55a120dbaa8d23b1fbdd17e591f670826-v1.webp',
 'creative-r2-17ecc2ca521de75bd4cac72b7321fb3ca75366bdcd66cd267d2aff47b2b26578-v1.webp',
 'creative-r2-84f2802e9cdb95005aceba588c930ae1841d3af54ea4d9296471552fcdf27b1c-v1.webp',
 'creative-r2-003c23ad2ee0e173adc26ee46c25859c949f6b70bff1abe392938f41801c1a8d-v1.webp',
 'creative-r2-5f12894f0431940f8400122e59421e70798c601f116cf1af30e10566922265c8-v1.webp',
 'creative-r2-b7b153ff1a1d65fbe9f3dce54f61c00048654f61155f6c1b727e44f9e750cfed-v1.webp',
 'creative-r2-19511d70cc0d95eefb01dc29cbea9da749b52a1ba6b09ae4f490fd30689fb143-v1.webp',
 'creative-r2-d9ec0ce0fdbe38ea5b16dc3b8dac3632801997256309680987e075319dd69a6a-v1.webp',
 'creative-r2-90ad6e5600fff69644938dd7c8326af90b17070f4e554860a3d6dc818f81405e-v1.webp',
 'creative-r2-33ebf635122828bf399d20269d5a92d957ddc366a906aeda4b4f59f9258ce576-v1.webp',
 'creative-r2-7d5269d626cc667d3cdc501f1008d9b3deece4b129e93de057e2f46e25a5cf54-v1.webp',
 'creative-r2-e4636e9d0d83b11ab7ce3f245e67c8088fcd1382af31631e824b4497372b935e-v1.webp',
 'creative-r2-c6f3e67733135a4ea56f30b145aee1c26eadf81d3edf9454a756b674a28562a7-v1.webp',
 'creative-r2-966ff1a156a96b0513ae13265667c0839b9a212618e4f38344bb20ac155b0ebe-v1.webp',
 'creative-r2-1fb77cc8c06ab7f04e10fc612707849eee6e419eb1952b8080fb9f8858a0f32a-v1.webp',
 'creative-r2-6b1d716f5a79df3f77301f828d94af83ee085d98ea5d8e4a3e802c8c611e8a3f-v1.webp',
 'creative-r2-43b287c79185004396d27f4797aba35128c2142146769febe4ce71ec55017d55-v1.webp',
 'creative-r2-65dc113c856c3f54199b9f0004dfdc34ff4786146655d15e222d06754ce5b972-v1.webp',
 'creative-r2-de3c202b946cec22ebe5f29fe8a2bd9e937b7b62c01b5b30ce15af5361cc61aa-v1.webp',
 'creative-r2-84cb1cbda68c129b490cd6fbb5b587cb1d4630090a19ad27a9f084124d72cbfe-v1.webp',
 'creative-r2-881477711c302826fd37960bd623038b3587b63d860a438ef5fba07e6da33ba9-v1.webp',
 'creative-r2-9b8ca9d5e3d9ede44412cd645f3dd3f77eac286af683036bc95964f107faaa32-v1.webp',
 'creative-r2-a56d01bc500024301bcb5bbee04b0ffb7375c7b3913375ce5f0461c1d7af9d02-v1.webp',
 'creative-r2-ec5ee6da6e2406e74e6771da1f16797281479e3268bdeb5f4420bfb1c299a854-v1.webp',
 'creative-r2-bf5c4d4c08016fe41209ec0ddd76d8e86fae4568e94bf2a4cde142246fba0542-v1.webp',
 'creative-r2-0b6dae443369207bc6642f4ea9ed9712d80829f8168035e358a27941dbe89fde-v1.webp',
 'creative-r2-f5cdce79c74417257024738bccdb61a3cf47b58fe2d1258b4a21e240fa69cdda-v1.webp',
 'creative-r2-d4eeea305e25629a605227ab1b80644bd8c246925214b22670bd3160f4d641ff-v1.webp',
 'creative-r2-d0b460228074e1437386ae1ae8faaef5c4e3eb1c286c31acda4d4834c82a7aed-v1.webp',
 'creative-r2-b9eed19e3f0c25a90ed69882a3b6f9d2f2ecf6b81113800ac2ec98225d5d578d-v1.webp',
 'creative-r2-cf3376e741b2c4652f9cfd628347e1eed357cd6993b32ba7bb4cc7a1ef6eef00-v1.webp',
 'creative-r2-3586be7b88570544111d431d49b235191ad4e872b3334f193579d6dc6f89775d-v1.webp',
 'creative-r2-9d5f90d7bed0e4833c97afd776a4cd60f877012a5eb4cda0d00031aba1c27491-v1.webp',
 'creative-r2-c8c2da43ba169f3feffb9f4e11296537288ba73bb096573f24581db84f6fd2f6-v1.webp',
 'creative-r2-6b6cd7ca4f9890ede7a153d79acf1a2263149b41bdd3bd7bbe463deca977e0dd-v1.webp',
 'creative-r2-16174271eef0ffd243ce21dc66f3f6b80218d8260f7d659ffd9c808efff094da-v1.webp',
 'creative-r2-011e2002a617eed1f1bc621c82106e368e4cc1bb7c608b1f3188848978ce9e8f-v1.webp',
 'creative-r2-5d6624aa291a111c0afefb0e435c1dcd9483362798613836b887b2c2ebf30d5e-v1.webp',
 'creative-r2-2ff3fe5a2f5d6e2d4a68748d6f876bcbe5f1d6273f2c54e5c1b7c4f4d261ba51-v1.webp',
 'creative-r2-a157b4404c8a89ab44b277b26b31ab10d7abd1375f492486b27f0a211bc98ead-v1.webp',
 'creative-r2-99181a22aec557302a80b47a15229742e7fe0fe084981c7c13da54bb74131828-v1.webp',
 'creative-r2-f3b2f12160a7143bd3bc8d1bf46b92d1224a554e01dd03219e3815cb74efcf9e-v1.webp',
 'creative-r2-81f5016b84aa740bda8e942fa53ddfaa4530a03124616a1d8fc2fdea89643a58-v1.webp',
 'creative-r2-aeabb6f25dd5454ef024a1d097cc74f8e5093250f7d573679595b933b5bc54c7-v1.webp',
 'creative-r2-82ce4fce9a47e03d0f12d633bcc92ffc8981e5de0036af7a2a0c6bbda67b8504-v1.webp',
 'creative-r2-ecf48b56a34569b470697153c57f76458eca4e436bbd7b372eede42d39a79555-v1.webp',
 'thelifeco-trendyol-30931485-compact-v1.webp',
 'thelifeco-trendyol-30931485-detail-v1.webp',
 'thelifeco-trendyol-30931485-large-v1.webp',
 'thelifeco-trendyol-31197362-compact-v1.webp',
 'thelifeco-trendyol-31197362-detail-v1.webp',
 'thelifeco-trendyol-31197362-large-v1.webp',
 'thelifeco-trendyol-31197363-compact-v1.webp',
 'thelifeco-trendyol-31197363-detail-v1.webp',
 'thelifeco-trendyol-31197363-large-v1.webp',
 'thelifeco-trendyol-31197364-compact-v1.webp',
 'thelifeco-trendyol-31197364-detail-v1.webp',
 'thelifeco-trendyol-31197364-large-v1.webp',
 'creative-sovital-31702571-compact-v1.webp',
 'creative-sovital-31702571-detail-v1.webp',
 'creative-sovital-31702571-large-v1.webp',
 'creative-sovital-31702571-lastday-v1.webp',
 'creative-sovital-31702571-square-v1.webp',
 'thelifeco-trendyol-31197363-lastday-v1.webp',
 'thelifeco-trendyol-31197363-square-v1.webp',
 'thelifeco-trendyol-31197364-lastday-v1.webp',
 'thelifeco-trendyol-31197364-square-v1.webp',
 'thelifeco-trendyol-30931485-lastday-v1.webp',
 'thelifeco-trendyol-30931485-square-v1.webp',
 'thelifeco-trendyol-31197362-lastday-v1.webp',
 'thelifeco-trendyol-31197362-square-v1.webp',
]);
function artworkForDisplay(o,source,slot){
 if(!source)return '';
 const standard=o.sourceReferences?.detailArtworkStandard;
 const hasLegacyBadge=artworkWithSellerBadges.has(source.split('/').at(-1))
  ||standard==='prime-seller-text-v1'||(standard==='prime-seller-pill-v2'&&slot!=='detail');
 return hasLegacyBadge&&campaignMarket(o)?'':source;
}
// These exact files failed the composition review. Replacement files automatically
// become eligible without pinning a campaign or a brand to the fallback.
const disputedArt=new Set([
 "creative-r2-e2b197aca5132ea5d3963214fc8191fa7e79f466f2cd09801541cc305e5c68e9-v1.webp",
 "creative-r2-2af930faf333f6e099f6318d6528bc23d8ad90b6b1e7e10147aacc7f0feb83be-v1.webp",
 "creative-r2-2338fa99bce733f334a550157032dd89d82b5db0c3da60d4f96a6a0a0f4c87db-v1.webp",
 "creative-r2-da32e18182c99927b8860c0ffc869e55737e105713d7bcf4967e34988f035a21-v1.webp",
 "creative-r2-3f027817ea5c7f93d35185d5b9344c1cc83e6e01baa54189820c14b7f767aae5-v1.webp",
 "creative-r2-c6f3cffdfc79db3b0905e2ec7096622f4717e69da62f63cfdc9f52db09accc11-v1.webp",
 "creative-r2-c166e4745e02f5387f84a36c301f94e8d84b8caae1971314369ffc3ef33d3c33-v1.webp",
 "creative-r2-5e75095a0e4d5ef1f65e370de786d80b9457f22d42a7c538fc90699c1ab7184a-v1.webp",
 "creative-r2-733b9e5f54182ffd3d06fbf496795d62c2ccab0ef3223c01fa93bd6ef355b184-v1.webp",
 "creative-r2-9d2e6a913779e362bdc4a9c70c6b8cafd14445fddf04cd709cd8370734bd23de-v1.webp",
 "creative-r2-bc47b6e687911de36cacd6439910da992e2cce5b9ecd700050352d8463396648-v1.webp",
 "creative-r2-a2978f4bb719b30dae2697c4c2bebfabde1f38ed2d9c8d10374f780f0ec5d29e-v1.webp",
 "creative-r2-66852837f2dd8fda1cb03c4095479e74adba399960d63eb4dd4840638b5769d0-v1.webp",
 "creative-r2-dca6080c95711140cfc487cf4ea0fdebed84676edf82105a6d58e01d06ad9ff6-v1.webp",
 "creative-r2-9b358558bf8e6d4138fef67395a28d2d15436266c340f3ee67f5a1f3add1d159-v1.webp",
 "creative-r2-2223e846df9efa046cc4b10821e348c9e89b3559063e2d9d6278c1a859c78518-v1.webp",
 "creative-origins-skincare-sets-60-detail-v1.webp",
 "creative-origins-skincare-sets-60-vertical-v1.webp",
 "creative-origins-skincare-sets-60-mobile-large-v1.webp",
 "creative-origins-skincare-sets-60-mobile-detail-v1.webp",
 "creative-r2-33649645ae4740fb029d15cab3efb8aa851d235e516e298f601fdcbef3e5792e-v1.webp",
 "creative-r2-993d6097581c5b005c8a98d44d5f17ae7ef2395d0fea2cd741dbc224b7f16ca8-v1.webp",
 "creative-r2-d806ba20b376960f95cf000442bb559a3f3fafad17234bf1c269cb46f8b96549-v1.webp",
 "creative-r2-1e60b55a2b8a85a45b8d33e6fa238506edfe253ab3120e3dfef3978cc5144a1d-v1.webp",
 "creative-r2-7551bfc6e732300ee13dbadb5558ede0f6768c0ed7946513872a365a69a061d7-v1.webp",
 "creative-r2-954362c2042e9389940f032f740ca2ebbcd3a07197ef0027b551ae2312059091-v1.webp",
 "creative-r2-a162e9698a383c1612bf81520df09360c906905afad0105779eeb42330e44276-v1.webp",
 "creative-r2-4899cde489908addf334f8260b0b53eb64e061cb8a24b0d5e48aacdd93d94750-v1.webp"
]);
// Avoid decoding entire off-screen carousels on every home or search render.
// Observe the frame, whose spacer reserves the final size even before the request.
const lazyArtwork=typeof IntersectionObserver==='function'&&typeof MutationObserver==='function'
 ?new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting)continue;
   lazyArtwork.unobserve(target);
   const img=target.querySelector('img[data-near]');
   if(!img||!img.isConnected)continue;
   img.src=img.dataset.near;delete img.dataset.near;
  }
 },{rootMargin:'240px 240px'}):null;
if(lazyArtwork){
 const observe=(node,add)=>{
  if(node.nodeType!==1)return;
  const track=img=>{if(!img.parentElement)return;
   if(add)lazyArtwork.observe(img.parentElement);
   else lazyArtwork.unobserve(img.parentElement);
  };
  if(node.matches('img[data-near]'))track(node);
  node.querySelectorAll('img[data-near]').forEach(track);
 };
 new MutationObserver(records=>{
  for(const r of records){
   for(const node of r.removedNodes)observe(node,false);
   for(const node of r.addedNodes)observe(node,true);
  }
 }).observe(screen,{childList:true,subtree:true});
}
function nativeImageSource(url,defer){
 return (defer&&lazyArtwork&&!window.primeShareMode&&offers.length>20?'data-near':'src')+'="'+esc(url)+'"';
}
function usableArt(source){
 const url=asset(source);
 return !url||disputedArt.has(url.split(/[?#]/)[0].split('/').pop())?'':url;
}
function mainArt(o,slot){
 // Main campaign photos are separate from the brand logo and the seller badge.
 // Never repurpose a portrait or square as a code or expiry banner.
 if(campaignMarket(o)||!['square','detail'].includes(slot))return '';
 const c=o.raw||{},u=usableArt(slot==='square'?c.squarePhoto:c.photo);
 if(slot==="detail"&&(!usableArt(c.squarePhoto)||u===asset(c.squarePhoto)||u===asset(c.verticalPhoto)))return "";
 return u&&u!==asset(c.asset)&&u!==logos[o.brand]?u:'';
}
function campaignImage(o,slot,extra=''){
 const m=artworkContract.slots[slot];
 const source=slot==='code'?codeBannerArt[o.id]:slot==='lastDay'?lastDayArt[o.id]:campaignArt[o.id]?.[slot];
 const primary=usableArt(artworkForDisplay(o,source,slot));
 const alternate=(slot==='square'||slot==='detail')?mainArt(o,slot):'';
 const url=primary||alternate;
 const spacer=`<svg class="ps-artwork-spacer" width="${m.width}" height="${m.height}" viewBox="0 0 ${m.width} ${m.height}" aria-hidden="true" focusable="false"></svg>`;
 const label=esc(o.brand+' · '+o.title);
 const fallback=`<span class="ps-artworkfallback ps-offercopy" role="img" aria-label="${label}"><b>${esc(o.brand)}</b><span>${esc(o.title)}</span></span>`;
 const backup=primary&&alternate&&alternate!==primary?` data-secondary="${esc(alternate)}"`:'';
 return `<span class="ps-artwork-frame ${extra}" data-artwork-slot="${slot}" data-artwork-state="${url?'pending':'unavailable'}">${spacer}${url?`<img width="${m.width}" height="${m.height}" loading="${slot==='detail'?'eager':'lazy'}" decoding="async" data-validate-artwork="${slot}"${primary?'':' data-main="1"'}${backup} ${nativeImageSource(url,view==='home'&&slot!=='detail'&&slot!=='square')} alt="${label}">`:''}${fallback}</span>`;
}
function poster(o,size){if(!o.artworkReady)return '';const slot=size==='large'?'large':size==='square'?'square':size==='detail'?'detail':'compact';return `<button type="button" class="ps-poster ${size} cursor-interaction" data-offer="${esc(o.id)}" data-card-brand="${esc(o.brand)}" aria-label="${esc(o.brand+': '+o.title)}">${campaignImage(o,slot)}</button>`}
function carousel(arr,size){return `<div class="ps-carousel ${size}" aria-label="${size==='large'?'Öne çıkan kampanyalar':'Diğer kampanyalar'}">${arr.map(o=>poster(o,size)).join('')}</div>`}
let categoryScroll=0;
let selectedCategories=[];
const selectedCategoryTitle=()=>selectedCategories.length===1?selectedCategories[0]:'Kampanyalar';
const categoryIconBoxes=[[12,28,86,61],[110,19,87,75],[213,14,65,86],[305,18,85,77],[14,116,83,72],[111,112,78,77],[212,112,76,77],[309,112,79,78],[7,211,93,69],[100,211,93,66],[205,207,84,75],[305,203,86,78]];
const polishedIconBoxes={'Kampanya Kodu':[28,235,405,335],'Son Gün':[449,195,376,390],'Sepette İndirim':[820,200,420,390],'Hediyeli Alışveriş':[32,635,393,410],'Üyelere Özel':[442,679,380,360],'Kargo Avantajı':[827,681,412,365]};
const categoryDisplayNames=['Kampanya Kodu','Son Gün',...categoryAtlasNames.filter(n=>n!=='Kampanya Kodu'&&n!=='Son Gün')];
const approvedCategoryArt={
 'Kampanya Kodu':'category-approved-coupon.webp',
 'Son Gün':'category-approved-last-day.webp',
 'Puan ve Para İadesi':'category-approved-cashback.webp',
 'Kargo Avantajı':'category-approved-shipping.webp',
 'İlk Alışveriş':'category-approved-first-shopping.webp',
 'Hediyeli Alışveriş':'category-approved-gift-shopping.webp',
 'Sepette İndirim':'category-approved-cart-final.webp',
 'Ürün İndirimleri':'category-approved-product-discounts-final.webp',
 'İkinci Ürüne İndirim':'category-approved-second-item.webp',
 'Çoklu Alım ve Setler':'category-approved-multi-buy.webp',
 'Üyelere Özel':'category-approved-members.webp',
 'Ödeme Avantajları':'category-approved-payment.webp'
};
function categoryIconStyle(name){
 const image=approvedCategoryArt[name];
 if(image)return `background-image:url('assets/${image}');background-size:100% 100%;background-position:center;`;
 const index=categoryAtlasNames.indexOf(name);
 return `background-position:${(index%4)*100/3}% ${Math.floor(index/4)*50}%;`;
}

function clockAngles(now=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));const seconds=Number(p.second)+now.getMilliseconds()/1000;const minutes=Number(p.minute)+seconds/60;return {hour:(Number(p.hour)%12+minutes/60)*30,minute:minutes*6};}
function liveClock(){const a=clockAngles();return `<span class="ps-liveclock" aria-hidden="true"><span class="ps-clockhand ps-clockhour" style="--clock-angle:${a.hour}deg"></span><span class="ps-clockhand ps-clockminute" style="--clock-angle:${a.minute}deg"></span><span class="ps-clockpin"></span></span>`;}
function categoryArtwork(n){return `<span class="ps-iconart"><span class="ps-atlasicon" aria-hidden="true" style="${categoryIconStyle(n)}"></span></span>`;}
function categoryRounds(){return `<section class="ps-categorysection" aria-label="Kategoriler"><div class="ps-sectionheading"><h2 tabindex="-1">Kategoriler</h2><button type="button" class="ps-seeall cursor-interaction" data-view="campaigns" aria-label="Kampanya kategorilerini keşfet">Keşfet${icon('chevron-right')}</button></div><div class="ps-rounds ps-categorygrid" aria-label="Kampanya türleri" ${query.trim()?'hidden':''}>${categoryDisplayNames.map(n=>`<button data-type="${n}" aria-pressed="${selectedCategories.includes(n)}" class="cursor-interaction ${selectedCategories.includes(n)?'active':''}"><b>${categoryArtwork(n)}</b><span class="ps-categorylabel">${n}</span></button>`).join('')}</div></section>`}
function home(){return `${header()}<main class="ps-main ps-home"><div id="ps-discovery">${discovery()}</div></main>`}
const codeBannerArt={};
let codeBannerIndex=0;
function codeFeature(arr){
const coded=spreadCampaigns(arr.filter(o=>o.hasCode&&!expired(o)),'codes');
if(!coded.length)return '';
return `<section class="ps-codefeature" aria-label="Kampanya kodlu fırsatlar"><div class="ps-sectionheading"><h2 class="ps-codeheading">Kampanya Kodu</h2><button type="button" class="ps-seeall cursor-interaction" data-type="Kampanya Kodu" aria-label="Kampanya kodlu tüm fırsatları gör">Tümü${icon('chevron-right')}</button></div><div class="ps-coderail" aria-roledescription="kampanya slaytları">${coded.map((o,index)=>`<button type="button" data-offer="${esc(o.id)}" data-card-brand="${esc(o.brand)}" class="ps-codebanner cursor-interaction ${o.brand==='Justin Beauty'?'justin':''}" aria-label="${esc(o.brand+': '+o.title)}">${campaignImage(o,'code')}<span class="ps-nativecount ps-codecount" aria-label="${index+1}. kampanya, toplam ${coded.length}">${index+1}/${coded.length}</span></button>`).join('')}</div></section>`;
}
function moveCodeBanner(i,behavior='smooth'){
const rail=root.querySelector('.ps-coderail');if(!rail||!rail.children.length)return;
codeBannerIndex=i>=rail.children.length?nextCardIndex(rail,i,codeBannerIndex):(i+rail.children.length)%rail.children.length;
rail.scrollTo({left:codeBannerIndex*rail.clientWidth,behavior});
}
root.addEventListener('scroll',e=>{
if(!e.target.classList?.contains('ps-coderail'))return;
const rail=e.target;const index=Math.round(rail.scrollLeft/Math.max(1,rail.clientWidth));if(index===codeBannerIndex)return;codeBannerIndex=index;
},true);

let cardMotionPauseUntil=0;
function pauseCardMotion(event){cardMotionPauseUntil=Date.now()+7000;const section=event?.target?.closest?.('.ps-codefeature');if(section)scheduleBanner(section.classList.contains('ps-lastdayfeature')?'lastDay':'code');}
for(const event of ['pointerdown','touchstart','keydown'])root.addEventListener(event,pauseCardMotion,{passive:true});
function nextCardIndex(rail,requested,current){
 const count=rail.children.length;let next=(requested+count)%count;
 if(next===current)return next;
 const brand=rail.children[current]?.dataset?.cardBrand;
 if(brand)for(let n=0;n<count-1&&rail.children[next]?.dataset?.cardBrand===brand;n++)next=(next+1)%count;
 return next;
}
const discoveryMotionTimer=setInterval(()=>{
 if(!root.isConnected){clearInterval(discoveryMotionTimer);return;}
 if(!loaded||window.primeShareMode||view!=='home'||document.hidden||root.querySelector('.ps-tour,.ps-push-intro')||Date.now()<cardMotionPauseUntil||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(const rail of root.querySelectorAll('.ps-carousel.large,.ps-carousel.small')){
  if(rail.children.length<2||rail.matches(':hover')||rail.contains(document.activeElement))continue;
  const r=rail.getBoundingClientRect(),v=screen.getBoundingClientRect();if(r.bottom<=v.top||r.top>=v.bottom)continue;
  const step=rail.children[1].offsetLeft-rail.children[0].offsetLeft;if(step<=0)continue;
  const current=Math.max(0,Math.min(rail.children.length-1,Math.round(rail.scrollLeft/step)));
  const next=nextCardIndex(rail,current+1,current);rail.scrollTo({left:rail.children[next].offsetLeft-rail.children[0].offsetLeft,behavior:'smooth'});
 }
},6000);

// Both banner rails restart a full seven-second interval after interaction.
const bannerTimers={};
function scheduleBanner(kind,delay=7000){clearTimeout(bannerTimers[kind]);if(root.isConnected)bannerTimers[kind]=setTimeout(()=>advanceBanner(kind),delay);}
function resetBannerTimers(){scheduleBanner('code');scheduleBanner('lastDay',10500);}
function advanceBanner(kind){
 if(!root.isConnected)return;
 if(loaded&&!window.primeShareMode&&view==='home'&&!document.hidden&&!root.querySelector('.ps-tour,.ps-push-intro')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
  const rail=root.querySelector(kind==='code'?'.ps-coderail':'.ps-lastdayrail');
  if(rail&&rail.children.length>1){const box=rail.getBoundingClientRect(),viewport=screen.getBoundingClientRect();if(box.bottom>viewport.top&&box.top<viewport.bottom){if(kind==='code')moveCodeBanner(codeBannerIndex+1);else moveLastDay(lastDayIndex+1);}}
 }
 scheduleBanner(kind);
}
resetBannerTimers();
const lastDayArt={};

let lastDayIndex=0;
function lastDayTicket(o){const xml=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 1200 400"><rect width="1200" height="400" rx="36" fill="#171719"/><path d="M890 0v400" stroke="#f6f0df" stroke-width="4" stroke-dasharray="12 12"/><circle cx="890" cy="0" r="26" fill="#fafafa"/><circle cx="890" cy="400" r="26" fill="#fafafa"/><rect x="44" y="34" width="152" height="44" rx="12" fill="#ff454b"/><text x="120" y="64" text-anchor="middle" font-family="Arial,sans-serif" font-size="25" font-weight="700" fill="#171719">SON GÜN</text><text x="44" y="130" font-family="Arial,sans-serif" font-size="36" fill="#f6f0df">${xml(o.brand)}</text><text x="44" y="217" font-family="Arial,sans-serif" font-size="52" font-weight="700" fill="#f6f0df">${xml(o.title)}</text><text x="44" y="286" font-family="Arial,sans-serif" font-size="30" fill="#f6f0df">${xml(o.sub)}</text><text x="44" y="351" font-family="Arial,sans-serif" font-size="25" fill="#ff7276">Bitmesine 24 saatten az kaldı</text><text x="1043" y="208" text-anchor="middle" font-family="Arial,sans-serif" font-size="72" font-weight="700" fill="#ff454b">24</text><text x="1043" y="250" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" fill="#f6f0df">SAATTEN AZ</text></svg>`);}
function lastDayFeature(arr){const last=spreadCampaigns(arr.filter(o=>isLastDay(o)),'last-day');if(!last.length)return '';
return `<section class="ps-codefeature ps-lastdayfeature" aria-label="Son gün kampanyaları"><h2 class="ps-codeheading">Son Gün</h2><div class="ps-lastdayrail" aria-roledescription="kampanya slaytları">${last.map((o,index)=>`<button type="button" data-offer="${esc(o.id)}" data-card-brand="${esc(o.brand)}" class="ps-codebanner cursor-interaction" aria-label="${esc(o.brand+': '+o.title)}">${campaignImage(o,'lastDay')}<span class="ps-nativecount ps-codecount" aria-label="${index+1}. kampanya, toplam ${last.length}">${index+1}/${last.length}</span></button>`).join('')}</div></section>`;}
const marketplaceConfig={
 trendyol:{name:'Trendyol',hosts:['trendyol.com','www.trendyol.com']},
 hepsiburada:{name:'Hepsiburada',hosts:['hepsiburada.com','www.hepsiburada.com']}
};
const marketplaceViews=Object.keys(marketplaceConfig);
const isMarketplace=scope=>Object.hasOwn(marketplaceConfig,scope);
function marketplaceOffers(scope,arr=offers){
 const config=marketplaceConfig[scope];if(!config)return [];
 return arr.filter(o=>{
  if(!o.artworkReady||!o.source||!['Yetkili Satıcı','Resmi Satıcı','Resmî Satıcı'].some(role=>String(o.raw.channel||'').trim()===(config.name+' · '+role)))return false;
  const source=new URL(o.source);
  return config.hosts.includes(source.hostname)&&!expired(o);
 });
}
function trendyolOffers(arr=offers){return marketplaceOffers('trendyol',arr);}
const trendyolBrandKey=name=>foldTurkishI(name.trim());
function marketplaceBrandCards(items,scope){
 const firstByBrand=new Map();
 for(const offer of items){const key=trendyolBrandKey(offer.brand);if(!firstByBrand.has(key))firstByBrand.set(key,offer);}
 const cards=[...firstByBrand.values()];
 return cards.map((o,index)=>`<button type="button" data-offer="${esc(o.id)}" class="ps-codebanner ps-marketplace-card ${scope==='trendyol'?'ps-trendyol-card':''} cursor-interaction" aria-label="${esc(o.brand+': '+o.title)}">${campaignImage(o,'lastDay')}<span class="ps-nativecount ps-codecount" aria-label="${index+1}. marka, toplam ${cards.length}">${index+1}/${cards.length}</span></button>`).join('');
}
function marketplaceFeature(scope,arr){
 const live=marketplaceOffers(scope,arr);
 if(!live.length)return '';
 const {name}=marketplaceConfig[scope];
 const cards=marketplaceBrandCards(live,scope);
 return `<section class="ps-codefeature ps-lastdayfeature ps-marketplacefeature ${scope==='trendyol'?'ps-trendyolfeature':''}" data-marketplace="${scope}" aria-label="${name} kampanyaları"><div class="ps-sectionheading"><h2>${name}</h2><button type="button" class="ps-seeall cursor-interaction" data-view="${scope}" aria-label="${name} kampanyalarının hepsini gör">Hepsini Gör${icon('chevron-right')}</button></div><div class="ps-marketplacerail ${scope==='trendyol'?'ps-trendyolrail':''}" aria-label="${name} kampanyaları">${cards}</div></section>`;
}
function trendyolFeature(arr){return marketplaceFeature('trendyol',arr);}
function moveLastDay(i,behavior='smooth'){const rail=root.querySelector('.ps-lastdayrail');if(!rail||!rail.children.length)return;lastDayIndex=i>=rail.children.length?nextCardIndex(rail,i,lastDayIndex):(i+rail.children.length)%rail.children.length;rail.scrollTo({left:lastDayIndex*rail.clientWidth,behavior});}
root.addEventListener('scroll',e=>{if(!e.target.classList?.contains('ps-lastdayrail'))return;lastDayIndex=Math.round(e.target.scrollLeft/Math.max(1,e.target.clientWidth));},true);

const newestWindow=7*86400;
function newestOffers(source=offers,time=Math.floor(Date.now()/1000)){return source.filter(o=>Number.isFinite(o.publishedAt)&&o.publishedAt>0&&o.publishedAt<=time&&o.publishedAt>=time-newestWindow&&!expired(o)).sort((a,b)=>b.publishedAt-a.publishedAt||a.id.localeCompare(b.id));}
function newestFeature(source){const arr=spreadCampaigns(newestOffers(source).filter(o=>o.artworkReady),'newest');return `<section class="ps-recentcampaigns"><div class="ps-sectionheading"><h2>En Yeni Kampanyalar</h2><button type="button" class="ps-seeall cursor-interaction" data-newest="1" aria-label="Son 7 günde yayınlanan kampanyaları keşfet">Keşfet${icon('chevron-right')}</button></div>${arr.length?carousel(arr,'small'):'<div class="ps-newestempty">Son 7 günde yayınlanan yeni bir kampanya bulunmuyor.</div>'}</section>`;}
function homeBrandCampaigns(arr){return `<section class="ps-brandcampaigns"><div class="ps-sectionheading"><h2>Marka Kampanyaları</h2><button type="button" class="ps-seeall cursor-interaction" data-home-all="1" aria-label="Tüm marka kampanyalarını gör">Tümünü Gör${icon('chevron-right')}</button></div>${carousel(arr.filter(o=>o.artworkReady&&!expired(o)).slice(0,20),'large')}</section>`;}
function discovery(){if(query.trim())return searchResults();const arr=spreadCampaigns(offers.filter(o=>!expired(o)),'discovery');return `${arr.length?'':`<div class="ps-empty" role="status">${query?'Aramana uygun kampanya bulunamadı.':'Yeni ayrıcalıklar yakında'}</div>`}${homeBrandCampaigns(arr)}${marketplaceViews.map(scope=>marketplaceFeature(scope,spreadCampaigns(marketplaceOffers(scope),scope))).join('')}${categoryRounds()}${codeFeature(arr)}${newestFeature(arr)}${lastDayFeature(arr)}${brandRounds()}${discountTiles()}`}

const discountRates={};
let discountThreshold='all';
const discountTileImages={"10":"assets/discountTileImages-10-art.webp","25":"assets/discountTileImages-25-art.webp","50":"assets/discountTileImages-50-art.webp","all":"assets/discountTileImages-all-art.webp"};
function discountTiles(){return '<h2 class="ps-discountheading">İndirim oranını seç, fırsatları kaçırma!</h2><div class="ps-discountgrid" aria-label="İndirim oranına göre keşfet">'+['10','25','50','all'].map(n=>'<button type="button" class="ps-discounttile cursor-interaction" data-discount="'+n+'" aria-label="'+(n==='all'?'Tüm indirimler':'%'+n+' ve üzeri')+'"><img src="'+discountTileImages[n]+'" alt="'+(n==='all'?'Tüm indirimler':'%'+n+' ve üzeri')+'"></button>').join('')+'</div>'}
function discountOffers(){return offers.filter(o=>discountThreshold==='all'?categoriesFor(o).some(c=>['Kampanya Kodu','Sepette İndirim','Ürün İndirimleri','İkinci Ürüne İndirim'].includes(c)):(discountRates[o.id]||0)>=Number(discountThreshold))}
function back(title){return `<div class="ps-back"><button data-action="back" class="ps-icon cursor-interaction" aria-label="Geri">${icon('chevron-left')}</button><span>${title}</span>${view==='detail'?`<button data-like="${esc(current.id)}" class="ps-icon cursor-interaction" aria-label="${favorites.has(current.id)?'Favorilerden çıkar':'Favorilere ekle'}" style="color:${favorites.has(current.id)?'#ff3131':'#74787f'}">${icon('bookmark')}</button>`:'<span class="ps-backspacer" aria-hidden="true"></span>'}</div>`}
let codeSheetOpen=false,codeCopied=false,copyBusy=false,couponRequest=null,couponError='';
async function shareCampaign(){
 if(view!=='detail'||!current||current.demo||expired(current)||codeSheetOpen)return;
 const campaign=current,url=website(campaign.source);
 if(!url){showError('Kampanya bağlantısı bulunamadı.');return;}
 try{await server('share-campaign',{text:campaign.brand+' · '+campaign.title,url});}
 catch{if(view==='detail'&&current===campaign)showError('Kampanya paylaşılamadı. Tekrar dene.');}
}

// Official homepages for marketplace brands; first-party campaigns use their own origin.
const marketplaceBrandHomes={
 'Aveda':'https://www.aveda.com.tr/',
 'CeraVe':'https://www.cerave.com.tr/',
 'Cosmed Cosmeceuticals':'https://cosmed.com.tr/',
 'Etat Pur':'https://www.etatpur.com.tr/',
 'Institut Esthederm':'https://esthederm.com.tr/',
 'La Roche Posay':'https://www.laroche-posay.com.tr/',
 'Lancôme':'https://www.lancome.com.tr/',
 'Lorexa Pharma':'https://lorexapharma.com.tr/',
 'Vichy':'https://www.vichy.com.tr/',
 'Wellcare':'https://www.wellcaretr.com/'
};
function marketplaceForUrl(url){
 if(!url)return null;
 const {hostname}=new URL(url);
 return Object.values(marketplaceConfig).find(market=>market.hosts.includes(hostname))||null;
}
function sellerHomepage(o,market){
 return [o.sourceReferences?.seller,o.source,o.alternateSource].map(website).find(candidate=>{
  if(!candidate)return false;
  const {hostname,pathname}=new URL(candidate);
  return market.hosts.includes(hostname)&&/^\/magaza\/[^/]+\/?$/i.test(pathname);
 });
}
function brandHomepage(o){
 const explicit=website(o.sourceReferences?.brandHome);
 const source=website(o.source)||website(o.alternateSource);
 const url=(explicit&&!marketplaceForUrl(explicit)?explicit:'')||marketplaceBrandHomes[o.brand]||(source&&!marketplaceForUrl(source)?source:'');
 return url?new URL(url).origin+'/':'';
}
function directCampaignUrl(candidate){
 const url=website(candidate);
 if(!url)return '';
 const {pathname,searchParams}=new URL(url);
 const path=pathname.replace(/\/+$/,'');
 if(!path||/^\/(?:tr(?:-tr)?|en(?:-us)?)$/i.test(path))return '';
 if(/^\/(?:magaza|magazalar|store|stores|seller)\/[^/]+$/i.test(path))return '';
 if(/(?:^|\/)(?:faq|sss|destek|help|sikca-sorulan-sorular[^/]*|firsat-kuponu-kazananlar)(?:\/|$)/i.test(path))return '';
 if(path==='/sr'&&searchParams.has('mid')&&[...searchParams.keys()].every(key=>['mid','os'].includes(key)||key.startsWith('utm_')))return '';
 return url;
}
// Verified destinations for legacy feed records lacking a usable campaign product URL.
const campaignRouting={
 'offer-344d34657251aae343c80f4d6b9fcc90':{"offer":"2.000 TL ve üzeri alışverişlerde ücretsiz kargo","catalog":"https://tr.caudalie.com/c/tum-urunler.html"},
 'offer-1cb475b931fab763f3f21221a5f00c6d':{"offer":"500 TL ve üzeri alışverişlerde ücretsiz kargo","catalog":"https://dynavit.com.tr/tum-urunler"},
 'offer-b902c96b9bf1bd09ffd0cbfb3954759f':{"offer":"%50’ye varan indirim ve üyelere ek %5","catalog":"https://dynavit.com.tr/tum-urunler"},
 'monitored-822b231874c520b48d876634056113a7':{"offer":"%10 indirim · 1.500 TL ve üzeri alışverişlerde","catalog":"https://dynavit.com.tr/tum-urunler"},
 'offer-0575f76f3c1e96b989e8bac81d4ddc37':{"offer":"Dyson Türkiye saç bakım ürünü siparişlerinde ücretsiz teslimat","catalog":"https://www.dyson.com.tr/products/hair-care/sac-bakim-urunleri"},
 'offer-ac0d8b4e02e8e6c47d36e80263cb5ac7':{"offer":"Seçili cilt bakım setlerinde %60’a varan fiyat avantajı","catalog":"https://www.origins.com.tr/products/15341/cilt-bakimi/cilt-bakim-setleri"},
 'offer-bda1c978525ded57671f64e7889fbd56':{"offer":"Aralık ayına özel tüm ürünlerde sepette %20 indirim","catalog":"https://www.origins.com.tr/products/15917/tum-urunler"},
 'offer-0099a08605b7ab2c9d6924460c990aea':{"offer":"Tüm alışverişlerde deneme boy ürün hediye","catalog":"https://www.origins.com.tr/products/15917/tum-urunler"},
 'offer-bd10266085f201812412df1ba552d571':{"offer":"800 TL ve üzeri siparişlerde ücretsiz kargo","catalog":"https://shop.wellcaretr.com/collections/all"},
 'offer-e7e745075b477f3505d72a8c53ea94e7':{"offer":"3.000 TL ve üzeri alışverişlerde 400 TL indirim","catalog":"https://shop.wellcaretr.com/collections/all"},
 'monitored-be66fc73fb1c89bc95637221a9c80cad':{"offer":"İlk alışverişe özel %10 indirim","catalog":"https://shop.wellcaretr.com/collections/all"},
 'offer-4b58a7640b057a6d98c0b6e279160972':{"offer":"Vitafenix üyelerine alışveriş tutarının %50’si kadar puan","catalog":"https://www.vitafenix.com/kategori/urunler"},
 'offer-6062013c6b8249286c1299f726b09d0b':{"offer":"Üyelere ücretsiz kargo","catalog":"https://www.vitafenix.com/kategori/urunler"},
 'offer-48f298108e51e0e66c7cc7ca9ccc8828':{"offer":"MYCAUDALIE üyelerine doğum gününde 30, VIP üyelere 100 puan","program":"https://tr.caudalie.com/rewards-and-benefits"},
 'offer-4742e234ca17bb5f4c4e6d6ce0dbd35f':{"offer":"Yeni MYCAUDALIE hesabına 20 hoş geldin puanı","program":"https://tr.caudalie.com/rewards-and-benefits"},
 'offer-e251f27ba908ff32f4f7e086ae47f90a':{"offer":"MYCAUDALIE çevrimiçi cilt analizine tek seferlik 20 puan","program":"https://tr.caudalie.com/rewards-and-benefits"},
 'offer-21e1281ac431d7cf9767e817ae89c4b0':{"offer":"MYCAUDALIE üyelerine onaylanan ürün değerlendirmesi başına 5 puan","program":"https://tr.caudalie.com/rewards-and-benefits"},
 'offer-1b4dc4410ebf7e63e445b3340b5e1c06':{"offer":"Yeni E-List üyelerine bir alışverişte %20 indirim (uygun cilt bakımı ürünleri dahil)","program":"https://www.esteelauder.com.tr/elist"},
 'offer-d4077fd272b9ae1736efda36d0d3ba40':{"offer":"Hardline 23. yılı: QR ile katılan her 23. kişiye aynı ürün hediye","catalog":"https://www.hardlinenutrition.com/urunler"}
};
function campaignDestination(o){
 const plan=campaignRouting[o.id];
 const matched=plan?.offer===o.title?plan:null;
 const home=brandHomepage(o);
 const url=[
  o.sourceReferences?.campaign,
  o.raw?.officialPromotionPage,
  o.sourceReferences?.product,
  matched?.catalog,
  matched?.program,
  o.source,
  o.alternateSource
 ].map(directCampaignUrl).find(Boolean);
 if(!url)return home?{url:home}:null;
 const origin=new URL(url).origin;
 const fallback=url===matched?.catalog?origin+'/':home;
 // The native bridge accepts a verified homepage on the same origin.
 return fallback===origin+'/'&&url!==fallback?{url,fallback}:{url};
}
function campaignMarket(o){return marketplaceForUrl(website(o.source))||marketplaceForUrl(website(o.alternateSource));}
function campaignLink(o,market=campaignMarket(o)){return market?{url:sellerHomepage(o,market)}:campaignDestination(o);}
function campaignPageAction(o){
 const market=campaignMarket(o);
 const label=market&&!o.hasCode?'Satıcı sayfasına git':'Kampanya sayfasına git';
 const destination=campaignLink(o,market);
 if(!destination?.url)return `<button type="button" class="ps-cta" disabled>${label}</button>`;
 const fallback=destination.fallback?` data-home-fallback="${esc(destination.fallback)}"`:'';
 return `<a class="ps-cta cursor-interaction" href="${esc(destination.url)}"${fallback} target="_blank" rel="noopener">${label}</a>`;
}
function detailAction(o){
 if(!o.hasCode)return campaignPageAction(o);
 return `<div class="ps-slide ps-realtrack"${revealBusy?' aria-busy="true"':''}><span class="ps-tracklabel" aria-hidden="true">Kodu görmek için sağa kaydır</span><button type="button" data-reveal-code="1" class="ps-code-thumb" aria-label="Kampanya kodunu göster"${revealBusy?' aria-disabled="true"':''}>${icon('chevron-right')}</button></div>`;
}
function couponContent(o){
 if(couponError)return `<p role="alert" tabindex="-1">${esc(couponError)}</p>`;
 return `<p>${o.demo?'Bu örnek kod gerçek alışverişte geçerli değildir.':'Kampanya kodunu alışveriş sırasında kullanabilirsin.'}</p><div class="ps-code" tabindex="-1">${esc(o.code)}</div><p class="ps-coupon-status" role="status">${codeCopied?'Kod kopyalandı':''}</p><button type="button" data-copy-preview="1" class="ps-copyretry cursor-interaction"${codeCopied||copyBusy?' hidden':''}>Kopyala</button>${o.demo?'':campaignPageAction(o)}`;
}
function updateCouponContent(){
 const content=screen.querySelector('.ps-coupon-content');
 if(content)content.innerHTML=couponContent(current);
}
function couponSheet(o){
 return `<div class="ps-copyoverlay"><section class="ps-copydialog" role="dialog" aria-modal="true" aria-label="Kampanya kodu"><button type="button" data-close-copy="1" class="ps-copyhandle cursor-interaction" aria-label="Kod penceresini kapat"><span></span></button><h2>Kampanya kodu</h2><div class="ps-coupon-content">${couponContent(o)}</div></section></div>`;
}
// Keep the detail image and scroll position in place when the code panel changes.
function syncCouponPanel(){
 const detail=screen.querySelector('.ps-realdetail');
 if(!detail){render();return;}
 for(const child of detail.children){
  if(!child.classList.contains('ps-copyoverlay'))child.toggleAttribute('inert',codeSheetOpen);
 }
 if(codeSheetOpen){
  detail.insertAdjacentHTML('beforeend',couponSheet(current));
  const panel=detail.querySelector('.ps-copydialog');
  if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   panel.animate?.([{translate:'0 12px'},{translate:'0 0'}],{duration:90,easing:'ease-out'});
  }
  panel.querySelector('.ps-code,[role=alert]').focus({preventScroll:true});
 }else{
  detail.querySelector('.ps-copyoverlay')?.remove();
  detail.querySelector('.ps-realtrack')?.removeAttribute('aria-busy');
  const opener=detail.querySelector('[data-reveal-code]');
  if(opener){
   opener.removeAttribute('aria-disabled');
   opener.classList.remove('ps-code-settling');
   moveCodeThumb(opener,0);
   opener.focus({preventScroll:true});
  }
 }
 syncLaunchSurface();
}
function sellerReference(o){
 const record=String(o.raw?.channel||'').trim();
 const source=website(o.source);
 if(!source)return null;
 const host=new URL(source).hostname;
 const market=Object.values(marketplaceConfig).find(config=>config.hosts.includes(host));
 if(!market)return null;
 const prefix=market.name+' · ';
 if(!record.startsWith(prefix))return null;
 const role=record.slice(prefix.length);
 if(!['Yetkili Satıcı','Resmi Satıcı','Resmî Satıcı'].includes(role))return null;
 const url=sellerHomepage(o,market);
 return {url,label:`${market.name}’da ${role.replace('Resmî','Resmi')}`};
}
const sourceScanDate=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'long'});
const sourceScanTime=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function detailSource(o){
 if(o.demo)return '';
 const home=brandHomepage(o);
 const seller=sellerReference(o);
 const entries=[
  [home,o.brand+' · Ana sayfa'],
  [directCampaignUrl(o.sourceReferences?.product),'Ürün referansı'],
  [seller?.url,seller?.label]
 ].filter(([url])=>url);
 const links=entries.map(([url,label])=>`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} <span aria-hidden="true">↗</span></a>`).join('');
 const isRecordedTime=timestamp=>Number.isSafeInteger(timestamp)&&timestamp>0&&timestamp*1000<=Date.now();
 const timestamp=[o.raw?.lastSourceScannedAt,o.raw?.lastSourceVerifiedAt,o.raw?.publishedAt].find(isRecordedTime);
 const date=timestamp?new Date(timestamp*1000):null;
 const scanTime=date?`<time datetime="${date.toISOString()}">${esc(sourceScanDate.format(date))}, ${esc(sourceScanTime.format(date).replace(':','.'))}</time>`:'Tarih kaydı bulunamadı.';
 return `<details class="ps-sheetsource"><summary>Kaynak bilgileri</summary><div class="ps-sourcerows">${links||'<div>Markanın internet adresi doğrulanmadı.</div>'}<div>Son güncelleme: ${scanTime}</div><div>Kampanya koşulları değişebilir.</div><div>Görseller referans ve bilgilendirme amacıyla sunulmaktadır.</div></div></details>`;
}
function detail(){const o=current;const action=detailAction(o);const seller=sellerReference(o);const modalControls=codeSheetOpen?' inert':'';const channel=o.demo?'Taslak kampanya':o.source.replace(/^https?:\/\//,'').split('/')[0].replace(/^www\./,'');return `<main class="ps-realdetail" data-detail-id="${esc(o.id)}"><header class="ps-detailtop"${modalControls}><button data-action="back" class="cursor-interaction" aria-label="Geri">${icon('chevron-left')}</button><strong>Prime Ayrıcalıkları</strong><button data-like="${esc(o.id)}" role="switch" aria-checked="${favorites.has(o.id)}" class="cursor-interaction ${favorites.has(o.id)?'active':''}" aria-label="${esc(o.brand)} ${favorites.has(o.id)?'favorilerden çıkar':'favorilere ekle'}" aria-pressed="${favorites.has(o.id)}">${icon('bookmark')}</button><button type="button" data-share-campaign="1" class="cursor-interaction" aria-label="Kampanyayı paylaş">${icon('share')}</button></header><div class="ps-detail-scroll"${modalControls}><div class="ps-nativehero">${campaignImage(o,'detail')}</div><section class="ps-detailsheet" aria-label="Kampanya detayları"><div class="ps-sheetpills"><span class="ps-detail-pill">${esc(o.brand)}</span><span class="ps-detail-pill">${esc(channel)}</span>${seller?'<span class="ps-detail-pill">'+esc(seller.label)+'</span>':''}</div><h1>${esc(o.title)}</h1><div class="ps-sheetbody"><p>${esc(o.terms)}</p>${detailSource(o)}<div class="ps-sheetdate">${icon('calendar-days')}<span>${esc(o.expiryLabel)}<strong>${esc(o.expiry)}</strong></span></div></div></section></div>${action?`<div class="ps-slidefooter"${modalControls}>${action}</div>`:''}${codeSheetOpen?couponSheet(o):''}</main>`}
function brandContent(){const arr=filteredCampaigns(campaignFilters,'brands');const names=[...new Set(arr.map(o=>o.brand))];const heading=browseResultHeading('Markalar',names.length+' marka');if(query.trim())return heading+campaignRows(arr,'Aramana uygun kampanya bulunamadı.');return heading+`<div class="ps-brandgrid">${names.map(n=>`<button class="ps-brandtile cursor-interaction" data-brand="${esc(n)}" aria-label="${esc(n)} kampanyalarını aç"><img class="ps-tilelogo" loading="lazy" decoding="async" src="${logos[n]}" alt="${esc(n)} logosu"></button>`).join('')}</div>`;}
function pageSearchHeader(inputId='ps-search',value=query){
 const hint='<span class="ps-searchhint" aria-hidden="true"><span><strong class="ps-wordmark">Prime</strong> içinde ara</span></span>';
 return `<header class="ps-header ps-pagesearchheader"><div class="ps-searchrow"><button type="button" data-action="back" class="ps-icon cursor-interaction" aria-label="Geri">${icon('chevron-left')}</button><div class="ps-search">${icon('search')}<span class="ps-searchfield"><input id="${esc(inputId)}" placeholder="Prime içinde ara" aria-label="Marka veya kampanya ara" value="${esc(value)}">${hint}</span><button type="button" class="ps-searchclear" data-search-clear="1" aria-label="Aramayı temizle">${icon('x')}</button></div>${((inputId==='ps-native-query'&&view==='campaigns')||(inputId==='ps-search'&&view==='brands'))?scanEntry:''}</div></header>`;
}
function brands(){return `<div class="ps-browseheader">${pageSearchHeader()}${campaignFilterToolbar('brands')}</div><main class="ps-nativepage ps-campaignspage ps-brandspage" id="ps-brand-results">${brandContent()}</main>`;}

function brandpage(){
 const source=filteredCampaigns(campaignFilters,'brands');
 const arr=source.filter(o=>o.brand===brand);
 return brandCampaignPage(brand,arr);
}
function brandCampaignPage(name,arr,category=''){
 const summary=(category?category+' · ':'')+arr.length+' kampanya';
 return campaignListPage('Marka Kampanyaları',browseResultHeading(name,summary),campaignRows(arr),'ps-brandcampaign-page');
}
function campaignListPage(title,heading,content,pageClass){
 return `<div class="ps-browseheader ps-campaignlist-header">${nativeHeader(title)}</div><main class="ps-nativepage ps-campaignspage ps-campaignlist-page ${pageClass}">${heading}${content}</main>`;
}
function categorypage(){return campaignBrowsePage('category');}
function filter(){return `${back('Filtrele')}<main class="ps-main"><h2>Kampanya türü</h2><select id="ps-type" class="ps-select" aria-label="Kampanya türü">${cats.map(([c])=>`<option ${type===c?'selected':''}>${c}</option>`).join('')}</select><button data-action="apply" class="ps-cta cursor-interaction">Kampanyaları göster</button><button data-action="reset" class="ps-filter ps-reset cursor-interaction">Filtreleri temizle</button></main>`}
let campaignBrand='Tümü',campaignGroup='',campaignOrigin='campaigns';
function nativeHeader(title){return `<header class="ps-nativebar"><button type="button" data-action="back" class="cursor-interaction" aria-label="Geri">${icon('chevron-left')}</button><strong>${title}</strong><span class="ps-backspacer" aria-hidden="true"></span></header>`}
let favoriteQuery='';
function favoriteOffers(){return offers.filter(o=>favorites.has(o.id)&&!expired(o));}
function favoritesContent(){
 const saved=favoriteOffers(),groups=new Map();
 for(const o of saved){
  if(!matchesQuery(o,favoriteQuery))continue;
  const key=trendyolBrandKey(o.brand);
  if(!groups.has(key))groups.set(key,{name:o.brand,count:0});
  groups.get(key).count++;
 }
 if(!groups.size)return favoriteQuery.trim()&&saved.length?'<div class="ps-empty">Favorilerinde aramana uygun kampanya bulunamadı.</div>':`<div class="ps-nativeempty">${icon('bookmark')}<h2>Henüz favorin yok</h2><p>Fırsatların yanındaki yer imiyle<br>beğendiklerini kaydedebilirsin.</p><button data-view="brands" class="cursor-interaction">Fırsatları keşfet</button></div>`;
 return `<div class="ps-nativegrid">${[...groups.values()].map(({name,count})=>`<article class="ps-nativefavorite"><button type="button" class="ps-nativelogo ps-brandtile cursor-interaction" data-campaign-group="${esc(name)}" aria-label="${esc(name)}, ${count} favori kampanya"><img class="ps-tilelogo" loading="lazy" decoding="async" src="${logos[name]}" alt="${esc(name)} logosu"></button><span class="ps-nativecount" aria-hidden="true">${count}</span></article>`).join('')}</div>`;
}
function nativeFavorites(){return `<div class="ps-browseheader">${pageSearchHeader('ps-favorites-query',favoriteQuery)}</div><main class="ps-nativepage ps-campaignspage ps-nativefavorites" id="ps-favorites-results">${favoritesContent()}</main>`;}
function nativeCampaigns(){return campaignBrowsePage('campaigns');}

function nativeGroups(names,sourceOffers=offers,brandKey=name=>name,showDots=true){
 const groups=new Map();
 for(const offer of sourceOffers){
  const key=brandKey(offer.brand);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(offer);
 }
 return names.map(n=>{const arr=groups.get(brandKey(n))||[];if(!arr.length)return '';return `<article class="ps-nativegroup" data-brand-group="${esc(n)}"><div class="ps-nativerail" tabindex="0" role="group" aria-roledescription="kampanya slaytları" aria-label="${esc(n)} kampanyalarını aç">${arr.map(o=>`<button type="button" class="cursor-interaction" data-campaign-group="${esc(n)}" data-offer-id="${esc(o.id)}" aria-label="${esc(n)} kampanyalarını aç">${campaignImage(o,'square')}</button>`).join('')}</div>${arr.length>1?`<span class="ps-nativecount" data-slide-total="${arr.length}" aria-label="1. kampanya, toplam ${arr.length}">1/${arr.length}</span>${showDots?`<div class="ps-nativedots" aria-hidden="true">${arr.map((o,i)=>`<span class="${i===0?'current':''}"></span>`).join('')}</div>`:''}`:''}</article>`}).join('')||'<div class="ps-empty">Marka bulunamadı</div>'}
function campaignRows(arr,empty='Bu markada kampanya bulunmuyor.'){return `<div class="ps-nativelist">${arr.length?arr.map(o=>`<button type="button" class="cursor-interaction" data-offer="${esc(o.id)}" data-offer-id="${esc(o.id)}" aria-label="${esc(o.brand+': '+o.title)}">${campaignImage(o,'square','ps-listthumb')}<span><strong>${esc(o.title)}</strong><small class="ps-rowsummary">${esc(o.sub||'Kampanyayı incele')}</small></span>${icon('chevron-right')}</button>`).join(''):`<div class="ps-empty">${esc(empty)}</div>`}</div>`;}
function searchResults(){const arr=filteredCampaigns(campaignFilters,'home');return `<section class="ps-searchresults" aria-label="Arama sonuçları"><p class="ps-searchsummary" role="status">${arr.length} kampanya bulundu</p>${campaignRows(arr,'Aramana uygun kampanya bulunamadı.')}</section>`;}
function nativeCampaignGroup(){
 if(campaignOrigin==='favorites'){
  const key=trendyolBrandKey(campaignGroup);
  const arr=favoriteOffers().filter(o=>trendyolBrandKey(o.brand)===key&&matchesQuery(o,favoriteQuery));
  return brandCampaignPage(campaignGroup,sortCampaigns(arr,campaignFilters.sort));
 }
 const key=isMarketplace(campaignOrigin)?trendyolBrandKey:name=>name;
 const arr=filteredCampaigns(campaignFilters,campaignOrigin).filter(o=>key(o.brand)===key(campaignGroup));
 const category=campaignOrigin==='category'&&selectedCategories.length===1?selectedCategories[0]:isMarketplace(campaignOrigin)?marketplaceConfig[campaignOrigin].name:'';
 return brandCampaignPage(campaignGroup,arr,category);
}

let settingsPhoto=readLocal('lmprime-photo',null);
let nameSaved=false;
let settingsName=String(readLocal('lmprime-name','')||'').trim().slice(0,60),profileNameDraft=settingsName;
let profilePhotoBusy=false,profilePhotoEpoch=0,profileMessage='',profileError='';
const settingsViews=['settings','personal','notifications','notificationCategories','notificationProducts','inbox','notificationUnavailable','privacy','terms','deleteAccount','feedback','contact'];
function settingIcon(name){
 const paths={help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12.4 12 14M12 17h.01"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-9 12a2.5 2.5 0 0 0 6 0"/>',star:'<path d="m12 2 3.1 6.4 7.1 1-5.1 5 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5.1-5 7.1-1Z"/>',camera:'<path d="M14 4h-4L8 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4z"/><circle cx="12" cy="13" r="4"/>','trash-2':'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>','shield-check':'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11zM9 12l2 2 4-4"/>','file-text':'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h6"/>'};
 const glyph=paths[name]?`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`:icon(name);
 return `<span class="ps-profileglyph" aria-hidden="true">${glyph}</span>`;
}
const profileDisplayName=()=>settingsName||'Misafir';
const settingsAvatar=()=>typeof settingsPhoto==='string'&&/^data:image\//.test(settingsPhoto)?`<img class="profile-photo" src="${esc(settingsPhoto)}" alt="Profil fotoğrafın">`:icon('user-round');
function settingsHeader(title){return `<header class="ps-nativebar ps-profilebar"><button type="button" data-settings-back="1" data-action="back" class="cursor-interaction" aria-label="Geri">${icon('chevron-left')}</button><strong>${title}</strong><span class="ps-backspacer" aria-hidden="true"></span></header>`;}
function settingsMenu(name,i,target){return `<button type="button" class="cursor-interaction" data-view="${target}">${settingIcon(i)}<span>${name}</span>${target==='notifications'?inboxBadge():''}${icon('chevron-right')}</button>`;}
function profileFeedback(){return `<p class="ps-profilefeedback ${profileError?'is-error':''}" role="${profileError?'alert':'status'}" aria-live="polite">${esc(profileError||profileMessage)}</p>`;}
let appInfo={version:'',build:'',date:''};
async function loadAppInfo(){
 try{const info=await server('ui/app-info');if(typeof info.version==='string'){appInfo=info;if(info.version&&typeof info.build==='string'&&info.build){analyticsVersion=info.version+' ('+info.build+')';observeAnalyticsScreen();}if(view==='settings')render();}}catch{}
}
const contactLinks=[
 ['Instagram','instagram','https://www.instagram.com/literaturmasasi/'],
 ['TikTok','tiktok','https://www.tiktok.com/@literaturmasasi'],
 ['YouTube','youtube','https://www.youtube.com/channel/UCD10yhLvpHWsSNhJYQfP45Q'],
 ['Facebook','facebook','https://www.facebook.com/916383931563763'],
 ['X (Twitter)','twitter','https://x.com/literaturmasasi'],
 ['Threads','threads','https://www.threads.com/@literaturmasasi'],
 ['Web Sitesi','globe','https://literaturmasasi.com/']
];
const feedbackTypes=['Geri bildirim','Öneri','Şikâyet','Prime’da görmek istiyorum'];
let feedbackDraft={type:feedbackTypes[0],message:'',email:''},feedbackBusy=false,feedbackSuccess=false,feedbackRequest=null;
function settingsPage(){const version=appInfo.version?'Versiyon '+appInfo.version+(appInfo.build?' ('+appInfo.build+')':'')+(/^\d{2}\.\d{2}\.\d{4}$/.test(appInfo.date)?' · '+appInfo.date:''):'';return `<div class="ps-profilepage ps-profilehome">${settingsHeader('Profil')}<main class="ps-profilecontent"><button type="button" class="ps-profilecard cursor-interaction" data-view="personal" aria-label="Profili düzenle"><span class="ps-profileavatar">${settingsAvatar()}</span><span class="ps-profilecopy"><strong>${esc(profileDisplayName())}</strong><small>Profili düzenle</small></span>${icon('chevron-right')}</button><div class="ps-profilemenu">${settingsMenu('Bildirimleri Yönet','bell','notifications')}${settingsMenu('Geri Bildirim ve Öneriler','message-circle','feedback')}<button type="button" class="cursor-interaction" data-review-app="1">${settingIcon('star')}<span>Bizi App Store’da Değerlendir</span>${icon('chevron-right')}</button>${settingsMenu('İletişim','mail','contact')}<button type="button" class="cursor-interaction" data-replay-tour="1" aria-haspopup="dialog">${settingIcon("help")}<span>Nasıl Çalışır?</span>${icon("chevron-right")}</button>${settingsMenu('Verilerimi sil','trash-2','deleteAccount')}</div><p id="ps-review-status" class="ps-profilefeedback" role="status"></p><footer class="ps-profilelegal"><div><button type="button" data-view="privacy">Gizlilik</button><span aria-hidden="true">·</span><button type="button" data-view="terms">Kullanıcı Sözleşmesi</button></div><p>${esc(version)}</p></footer></main></div>`;}
function contactPage(){return `<div class="ps-contactcards"><button type="button" data-contact-mail="1">${settingIcon('mail')}<span>E-posta<small>marka@literaturmasasi.com</small></span>${icon('chevron-right')}</button>${contactLinks.map(([name,glyph,url])=>`<button type="button" data-contact-url="${esc(url)}" ${url?'':'disabled'}>${settingIcon(glyph)}<span>${esc(name)}${url?'':'<small>Bağlantı henüz doğrulanmadı</small>'}</span>${icon('chevron-right')}</button>`).join('')}</div><p id="ps-contact-status" role="status" class="ps-profilefeedback"></p>`;}
function feedbackPage(){return `<form id="ps-feedback-form" class="ps-nameeditor ps-feedbackform" ${feedbackSuccess?'inert':''}><fieldset><legend class="ps-visually-hidden">Konu</legend>${feedbackTypes.map(type=>`<label class="ps-feedbackchoice"><span>${type}</span><input type="radio" name="feedbackType" value="${type}" ${feedbackDraft.type===type?'checked':''}></label>`).join('')}</fieldset><label for="ps-feedback-message">Mesajın</label><textarea id="ps-feedback-message" required maxlength="2000" placeholder="Düşüncelerini bizimle paylaş…">${esc(feedbackDraft.message)}</textarea><input id="ps-feedback-email" type="email" maxlength="254" autocomplete="email" aria-label="E-posta (isteğe bağlı)" placeholder="E-posta (isteğe bağlı)" value="${esc(feedbackDraft.email)}"><button class="ps-profilesave" type="submit" ${feedbackBusy?'disabled':''}>Gönder</button><p id="ps-feedback-status" class="ps-profilefeedback" role="status"></p></form>${feedbackSuccess?`<div class="ps-feedbackoverlay"><section role="dialog" aria-modal="true" aria-label="Mesajın başarıyla gönderildi" class="ps-feedbackdialog"><h2>Mesajın başarıyla gönderildi.</h2><p>Teşekkür ederiz!</p><button type="button" class="ps-profilesave" data-feedback-close="1">Tamam</button></section></div>`:''}`;}
async function sendFeedback(){
 const draft={type:feedbackDraft.type,message:feedbackDraft.message.trim(),email:feedbackDraft.email.trim()};
 const signature=JSON.stringify(draft);
 try{
 if(feedbackRequest?.signature!==signature)feedbackRequest={signature,id:Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')};
  const id=feedbackRequest.id;
  const result=await server('feedback',{...draft,id});
  if(result?.ok!==true||result.id!==id)throw Error('Mesajın kaydedildiği doğrulanamadı.');
  if(feedbackRequest?.id!==id)return;
  feedbackRequest=null;feedbackDraft={type:feedbackTypes[0],message:'',email:''};feedbackBusy=false;
  if(view==='feedback'){feedbackSuccess=true;render();root.querySelector('[data-feedback-close]')?.focus();}
 }catch(e){const status=root.querySelector('#ps-feedback-status');if(status)status.textContent=(e.message||'Mesaj gönderilemedi.')+' Tekrar deneyebilirsin.';}
}
function closeFeedbackDialog(){
 feedbackSuccess=false;
 render();
 root.querySelector('#ps-feedback-message')?.focus();
}
root.addEventListener('keydown',e=>{
 if(view!=='feedback'||!feedbackSuccess)return;
 if(e.key==='Escape'){e.preventDefault();closeFeedbackDialog();}
 if(e.key==='Tab'){e.preventDefault();root.querySelector('[data-feedback-close]')?.focus();}
});
async function openContact(path,body,statusId){
 try{await server(path,body);const status=root.querySelector(statusId);if(status&&path==='contact-email')status.textContent='E-posta uygulamasında mesajını gönderebilirsin.';}
 catch(e){const status=root.querySelector(statusId);if(status)status.textContent=e.message||'Bağlantı açılamadı.';}
}
const productCategoryOptions=[['supplements','Gıda Takviyeleri'],['care','Dermokozmetik ve Kişisel Bakım'],['sports','Sporcu Beslenmesi']];
const pushDefaults={enabled:false,newBrand:false,rate:false,categories:[],products:[],productScope:'selected'};
const storedPushPreferences=readLocal('lmprime-push-v1',pushDefaults);
if(storedPushPreferences.enabled&&storedPushPreferences.campaignConsent!==1){
 writeLocal('lmprime-push-subscribed',true);
 writeLocal('lmprime-push-v1',pushDefaults);
}
let pushPreferences=storedPushPreferences.enabled&&storedPushPreferences.campaignConsent===1?{
 ...storedPushPreferences,newBrand:false,productScope:'selected',
 products:storedPushPreferences.productScope==='selected'||storedPushPreferences.products.length
  ?storedPushPreferences.products:productCategoryOptions.map(([id])=>id)
}:pushDefaults;
let pushPermission='',pushMessage='',pushBusy=false,pushRevision=0,pushSync=null,pushOpening=false;
const inboxReadKey='lmprime-inbox-read-v1';
let inboxLimit=30,inbox=[],inboxOnly=false,pushAgain=false;
const unreadCount=()=>inbox.reduce((total,item)=>total+Number(!item.read),0);
function inboxBadge(profile=false){
 const count=unreadCount();
 return count?'<b '+(profile?'id="ps-profile-unread" ':'')+'class="ps-inbox-count" aria-label="'+count+' okunmamış bildirim">'+count+'</b>':'';
}
function receiveInbox(items){
 if(!Array.isArray(items))return;
 const stored=readLocal(inboxReadKey,[]);
 const seen=new Set(Array.isArray(stored)?stored:[]);
 const unique=new Map();
 for(const item of items){
  if(!item||typeof item.id!=='string'||!item.id||typeof item.campaign!=='string'||!Number.isFinite(item.at))continue;
  if(!unique.has(item.id))unique.set(item.id,{...item,read:seen.has(item.id)});
 }
 const next=[...unique.values()].sort((a,b)=>b.at-a.at);
 if(JSON.stringify(next)===JSON.stringify(inbox))return;
 inbox=next;
 if(['home','settings','notifications','inbox'].includes(view)&&!filterOpen){
  if(view==='home'){
   const profile=screen.querySelector('.ps-homebrand [data-view="settings"]');
   if(profile){
    profile.querySelector('.ps-inbox-count')?.remove();
    if(unreadCount()){profile.insertAdjacentHTML('beforeend',inboxBadge(true));profile.setAttribute('aria-describedby','ps-profile-unread');}
    else profile.removeAttribute('aria-describedby');
    return;
   }
  }
  const y=screen.scrollTop;render();screen.scrollTop=y;
 }
}
function markInbox(id){
 for(const item of inbox)if(id===null||item.id===id)item.read=true;
 writeLocal(inboxReadKey,inbox.filter(item=>item.read).map(item=>item.id));
}
function inboxPage(){
 const count=unreadCount(),today=new Date(),yesterday=new Date();
 yesterday.setDate(today.getDate()-1);
 let html='<div class="ps-inbox-tabs">'+[['all','Tümü'],['unread','Okunmamış ('+count+')']].map(([key,label])=>
  '<button type="button" data-inbox-tab="'+key+'" aria-pressed="'+(inboxOnly===(key==='unread'))+'">'+label+'</button>').join('')+'</div>';
 const visible=inbox.filter(item=>!inboxOnly||!item.read);
 if(!visible.length)return html+'<div class="ps-nativeempty">'+settingIcon('bell')+'<h2>'+(inbox.length?'Tüm bildirimleri okudun':'Henüz bildirimin yok')+'</h2><p>Yeni bildirimlerin burada görünecek.</p>'+(inbox.length?'<button data-inbox-tab="all">Tüm bildirimleri gör</button>':'')+'</div>';
 let day='';
 const catalogue=new Map(offers.filter(o=>!expired(o)).map(o=>[o.id,o]));
 const clock=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'});
 for(const item of visible.slice(0,inboxLimit)){
  const date=new Date(item.at*1000),key=date.toDateString();
  if(day!==key){
   const label=key===today.toDateString()?'Bugün':key===yesterday.toDateString()?'Dün':date.toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'});
   html+=(day?'</div>':'')+'<div class="ps-inbox-day"><h2>'+label+'</h2>'+(!day&&count?'<button data-inbox-all="1">Tümünü okundu olarak işaretle</button>':'')+'</div><div class="ps-nativelist ps-inbox-list">';
   day=key;
  }
  const offer=catalogue.get(item.campaign),title=offer?.brand||item.title||'Prime';
  const text=offer?.title||item.body||'Kampanya artık aktif değil';
  const time=clock.format(date);
  const thumb=offer?campaignImage(offer,'square','ps-listthumb'):settingIcon('bell');
  html+='<button type="button" class="cursor-interaction" data-inbox-id="'+esc(item.id)+'" data-unread="'+!item.read+'" aria-label="'+esc((item.read?'':'Okunmamış, ')+title+', '+text+', '+time)+'">'+thumb+
   '<span><strong>'+esc(title)+(item.read?'':'<i aria-hidden="true"></i>')+'</strong><small class="ps-rowsummary">'+esc(text)+'</small><small>'+time+'</small></span>'+icon('chevron-right')+'</button>';
 }
 return html+'</div>'+(visible.length>inboxLimit?'<button type="button" class="ps-bc-alt" data-inbox-more="1">Daha fazla göster</button>':'');
}
function openInboxItem(id){
 const item=inbox.find(row=>row.id===id);
 if(!item)return;
 navigation.push(capturePage());
 const offer=offers.find(o=>o.id===item.campaign&&!expired(o));
 if(offer){
  returnView=view;current=offer;view='detail';codeSheetOpen=false;codeCopied=false;
 }else view='notificationUnavailable';
 render();screen.scrollTop=0;
 markInbox(id);
}
const pushViews=['notifications','notificationCategories','notificationProducts'];
const refreshPushPage=()=>{if(pushViews.includes(view))render();};
function pushRow(key,label,glyph,{description='',value=false,summary}={}){
 const control=summary===undefined?'role="switch" aria-checked="'+value+'"':'';
 const tail=summary===undefined?'<span class="ps-push-switch" aria-hidden="true"></span>':'<span class="ps-push-tail">'+esc(summary)+icon('chevron-right')+'</span>';
 return '<button type="button" class="ps-push-row" data-push="'+esc(key)+'" '+control+(key==='enabled'?' aria-describedby="push-consent"':'')+' '+(summary===undefined&&(key==='enabled'?pushBusy:!pushPreferences.enabled)?'disabled':'')+'>'+settingIcon(glyph)+'<span class="ps-push-copy"><strong>'+esc(label)+'</strong>'+(description?'<small>'+esc(description)+'</small>':'')+'</span>'+tail+'</button>';
}
const pushCard=body=>'<div class="ps-push-card">'+body+'</div>';
function pushPage(){
 if(view==='notificationCategories'||view==='notificationProducts'){
  const product=view==='notificationProducts';
  const items=product?productCategoryOptions.map(([id,label],i)=>[id,label,['shopping-basket','sparkles','badge-check'][i]]):cats.slice(1).map(([label,glyph])=>[label,label,glyph]);
  const key=product?'products':'categories';
  return '<div class="ps-push-heading"><h2>'+(product?'Ürün alanları':'Kampanya türleri')+'</h2><small>'+pushPreferences[key].length+' / '+items.length+' seçili</small></div><div class="ps-push-card ps-push-list">'+items.map(([id,label,glyph])=>pushRow(key+':'+id,label,glyph,{value:pushPreferences[key].includes(id)})).join('')+'</div>';
 }
 const consent=pushPreferences.enabled?'Kampanya ve indirim bildirimlerini buradan kapatabilirsin.':'Açtığında kampanya ve promosyon bildirimleri almayı kabul edersin. Başlangıçta tüm kategoriler ile “%50 ve üzeri” seçeneği açıktır. Tercihlerini değiştirebilir veya bildirimleri buradan kapatabilirsin.';
 const master=pushCard(pushRow('enabled','Bildirimleri al','bell',{value:pushPreferences.enabled}))+'<p class="ps-push-hint" id="push-consent">'+consent+'</p>';
 const needsPermission=pushPreferences.enabled&&pushPermission==='notDetermined';
 const request=needsPermission?pushCard('<div class="ps-push-notice"><strong>Bildirim izni gerekiyor</strong><p class="ps-push-hint">Tercihlerin kayıtlı. Bu cihazda bildirim almak için izin ver.</p><button type="button" class="ps-profilesave" data-push="authorize" '+(pushBusy?'disabled':'')+'>İzin iste</button></div>'):'';
 const denied=pushPermission==='denied'?pushCard('<div class="ps-push-notice"><strong>Cihazda bildirim izni kapalı</strong><p class="ps-push-hint">Bildirim alabilmek için Ayarlar’dan Prime’a izin ver.</p><button type="button" class="ps-profilesave" data-push="settings">Ayarları aç</button></div>'):'';
 const criteria=pushCard(pushRow('openCategories','Kampanya kategorileri','tags',{description:'Hangi kampanya türlerinden haberdar olacağını seç.',summary:pushPreferences.categories.length+'/'+(cats.length-1)})
  +pushRow('openProducts','Ürün kategorileri','shopping-basket',{description:'Bildirim almak istediğin ürün alanlarını seç.',summary:pushPreferences.products.length+'/'+productCategoryOptions.length})
  +pushRow('rate','%50 ve üzeri','badge-percent',{description:'Seçtiğin ürünlerde, kampanya türünden bağımsız olarak en az %50 indirim.',value:pushPreferences.rate}));
 return pushCard('<button type="button" class="ps-push-row ps-inbox-entry" data-view="inbox">'+settingIcon('bell')+'<span class="ps-push-copy"><strong>Tüm Bildirimler</strong></span>'+inboxBadge()+icon('chevron-right')+'</button>')+master+request+denied+'<div class="ps-push-heading"><h2>Ne zaman bildirim alacağım?</h2></div>'+criteria
  +'<p class="ps-push-hint" role="status" '+(pushMessage?'':'hidden')+'>'+esc(pushMessage)+'</p>'
  +(pushMessage?'<button type="button" class="text-link" data-push="retry">Tekrar dene</button>':'');
}
let pushRetryTimer=null,pushFailures=0;
function queuePushRetry(epoch){
 const delay=[5000,20000,60000][pushFailures];
 if(!delay||epoch!==campaignEpoch||deleteBusy)return;
 ++pushFailures;
 pushRetryTimer=setTimeout(()=>{
  pushRetryTimer=null;
  if(epoch===campaignEpoch&&!deleteBusy&&loaded)void syncPushPreferences();
 },delay);
}
async function syncPushPreferences(){
 if(pushSync||deleteBusy||!loaded)return pushSync;
 if(pushRetryTimer!==null){clearTimeout(pushRetryTimer);pushRetryTimer=null;}
 const revision=pushRevision;
 const epoch=campaignEpoch;
 const {campaignConsent,...preferences}=pushPreferences;
 const permissionBefore=pushPermission,messageBefore=pushMessage;
 if(!preferences.enabled&&!readLocal('lmprime-push-subscribed',false))return;
 pushSync=(async()=>{
  try{
   if(preferences.enabled)writeLocal('lmprime-push-subscribed',true);
   const result=await server('push/sync',preferences);
   if(epoch!==campaignEpoch||revision!==pushRevision)return;
   if(result.permission)pushPermission=result.permission;
   if(typeof result.registered==='boolean')writeLocal('lmprime-push-subscribed',result.registered);
   pushMessage=result.unavailable?'Bildirim ayarları güncellenemedi.':'';
   if(result.unavailable||result.pending)queuePushRetry(epoch);else pushFailures=0;
  }catch{if(epoch===campaignEpoch&&revision===pushRevision){pushMessage='Bildirim ayarları güncellenemedi.';queuePushRetry(epoch);}}
  finally{
   pushSync=null;
   if(epoch===campaignEpoch){
    if(view==='notifications'&&permissionBefore!==pushPermission)refreshPushPage();
    else if(view==='notifications'&&messageBefore!==pushMessage){
     const status=screen.querySelector('.ps-push-hint[role="status"]');
     const retry=screen.querySelector('[data-push="retry"]');
     if(status){
      status.textContent=pushMessage;
      status.hidden=!pushMessage;
      if(pushMessage&&!retry)status.insertAdjacentHTML('afterend','<button type="button" class="text-link" data-push="retry">Tekrar dene</button>');
      if(!pushMessage)retry?.remove();
     }
    }
    if(revision!==pushRevision)void syncPushPreferences();
   }
  }
 })();
 return pushSync;
}
const pushIntroKey='lmprime-push-intro-v1';
let pushIntroBusy=false;
function clearLaunchDialogs(){
 for(const dialog of root.querySelectorAll('.ps-tour,.ps-push-intro')){dialog.close();dialog.remove();}
}
async function beginShare(){
 const shell=document.createElement('div');
 shell.className='prime-action';
 root.classList.add('in-action');
 root.appendChild(shell);
 const close=()=>server('share/close');
 function layout(title,html,back=close){
  shell.innerHTML=`<header class="ps-detailtop"><button aria-label="Geri">${icon('chevron-left')}</button><strong>${title}</strong><button aria-label="Kapat">×</button></header><main>${html}</main>`;
  shell.querySelector('button').onclick=back;
  shell.querySelector('[aria-label="Kapat"]').onclick=close;
 }
 layout('Prime’da kampanya bul','<p role="status">Paylaşım hazırlanıyor…</p>');
 const input=await server('share/input').catch(()=>({}));
 if(input.preview&&!input.image){
  const approved=await new Promise(resolve=>{
   layout('Prime’da kampanya bul',`<div class="action-form"><h2>Bağlantı ön izlemesi açılsın mı?</h2><p class="preview-address">${esc(input.preview)}</p><p>Görseli almak için iOS bu adrese ve bağlı kaynaklara bağlanabilir. Bu siteler IP adresini görebilir. Yalnızca herkese açık bağlantıları aç.</p><button class="ps-cta" data-load-preview>Ön izlemeyi yükle</button><button class="ps-bc-alt" data-local-only>Bağlantıyı açmadan ara</button></div>`);
   shell.querySelector('[data-load-preview]').onclick=()=>resolve(true);
   shell.querySelector('[data-local-only]').onclick=()=>resolve(false);
  });
  if(approved){
   layout('Prime’da kampanya bul','<p role="status">Ön izleme yükleniyor…</p>');
   const preview=await server('share/preview').catch(()=>({}));
   input.image=preview.image;
   input.text=[preview.text,input.text].filter(Boolean).join(' ');
  }
 }
 const hint=identifyPhoto(input.text||'',offers);
 const photo=/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(input.image)?input.image:'';
 let revision=0,box=[.07,.09,.86,.82],busy=false;
 const find=name=>offers.filter(o=>name&&scanKey(o.brand)===scanKey(name)&&!expired(o));
 function display(name,manual=false){
  const tray=shell.querySelector('.action-tray'),list=find(name);
  if(!tray)return;
  tray.innerHTML=`<div class="action-grip"></div><div class="action-title"><b>${esc(name||'Marka bulunamadı')}</b><small>Marka kampanyaları</small></div>
  ${list.length?campaignRows(list):'<p>Kampanya bulunamadı</p>'}
  ${manual?'':'<button class="ps-bc-alt" data-manual>Marka adıyla ara</button>'}`;
  if(!manual)tray.querySelector('[data-manual]').onclick=()=>typeBrand(name);
  let startY;
  tray.ontouchstart=e=>{startY=e.touches[0].clientY;};
  tray.ontouchend=e=>{if(list.length&&e.changedTouches[0].clientY<startY-60&&tray.scrollTop===0&&list.length===1)tray.querySelector('[data-offer]')?.click();};
 }
 function typeBrand(name){
  ++revision;
  layout('Prime’da kampanya bul',`<div class="action-form"><h2>Marka adıyla ara</h2><p>${photo?'Aradığın markayı yaz.':'Paylaşımdaki marka adını kontrol et veya yaz.'}</p><form><input aria-label="Marka adı" placeholder="Marka adı" maxlength="100" value="${esc(name||'')}"><button class="ps-cta">Prime’da kampanya bul</button></form></div><div class="action-tray"></div>`,photo?confirm:close);
  const form=shell.querySelector('form');
  form.onsubmit=e=>{e.preventDefault();const field=form.querySelector('input');field.blur();display(identifyPhoto(field.value,offers)||field.value.trim(),true);};
  if(name)display(name,true);
 }
 function confirm(){
  ++revision;
  if(!photo)return typeBrand(hint);
  layout('Prime’da kampanya bul',`<div class="action-confirm"><img alt="Paylaşılan görsel" src="${photo}"><h2>Bu markanın kampanyalarını görmek ister misin?</h2><p>Paylaşımdaki marka adını arayacağız.</p><button class="ps-cta">Prime’da kampanya bul</button><button class="ps-bc-alt">Vazgeç</button></div>`);
  shell.querySelector('.ps-cta').onclick=focusPhoto;
  shell.querySelector('.ps-bc-alt').onclick=close;
 }
 function focusPhoto(){
  layout('Fotoğrafla Ara',`<div class="action-photo"><img alt="Ürünü çerçeveye al" src="${photo}"><div class="action-box"><i></i><i></i><i></i><i></i></div></div>
   <div class="action-tray" aria-live="polite"><p>Marka adını çerçevenin içinde tut.</p></div>`,confirm);
  const frame=shell.querySelector('.action-box'),img=shell.querySelector('img');
  let drag,timer;
  const draw=()=>{const [x,y,w,h]=box;
   Object.assign(frame.style,{left:img.offsetLeft+x*img.width+'px',top:img.offsetTop+y*img.height+'px',width:w*img.width+'px',height:h*img.height+'px'});};
  const observer=new ResizeObserver(()=>frame.isConnected?draw():observer.disconnect());observer.observe(img);img.onload=draw;
  async function scan(){
   const id=++revision;
   if(busy){timer=setTimeout(()=>{if(id===revision)scan();},250);return;}
   busy=true;
   const result=await server('share/scan',{box:[...box]}).catch(()=>({}));
   busy=false;
   if(id===revision)display(identifyPhoto(result.text||'',offers)||((box[2]>.8&&box[3]>.8)?hint:''));
  }
  const limit=(v,a,b)=>Math.max(a,Math.min(b,v));
  frame.onpointerdown=e=>{
   ++revision;clearTimeout(timer);frame.setPointerCapture(e.pointerId);
   drag={x:e.clientX,y:e.clientY,b:[...box],corner:[...frame.children].indexOf(e.target)};
  };
  frame.onpointermove=e=>{
   if(!drag)return;
   let [x,y,w,h]=drag.b,r=x+w,b=y+h;
   const dx=(e.clientX-drag.x)/img.width,dy=(e.clientY-drag.y)/img.height,k=drag.corner;
   if(k<0)box=[limit(x+dx,0,1-w),limit(y+dy,0,1-h),w,h];
   else{
    if(k%2)r=limit(r+dx,x+.12,1);else x=limit(x+dx,0,r-.12);
    if(k>=2)b=limit(b+dy,y+.10,1);else y=limit(y+dy,0,b-.10);
    box=[x,y,r-x,b-y];
   }
   draw();
  };
  frame.onpointercancel=frame.onpointerup=()=>{drag=null;timer=setTimeout(scan,250);};
  if(readLocal('prime-focus-help',false))void scan();
  else{
   const tip=document.createElement('section');tip.className='action-tip';
   tip.innerHTML='<h2>Ürünü çerçeveye al</h2><p>Çerçevenin köşelerini sürükle. Marka adı net görünsün.</p><button class="ps-cta">Anladım</button>';
   frame.parentNode.appendChild(tip);
   tip.querySelector('button').onclick=()=>{writeLocal('prime-focus-help',true);tip.remove();void scan();};
  }
 }
 root.addEventListener('click',e=>{
  if(e.target.closest('.prime-action [data-offer]')){
   const target=offers.find(o=>o.id===e.target.closest('[data-offer]').dataset.offer&&!expired(o));
   e.stopImmediatePropagation();
   if(!target){display('');return;}
   ++revision;current=target;view='detail';shell.hidden=true;screen.hidden=false;render();screen.scrollTop=0;
  }else if(e.target.closest('.ps-realdetail [data-action="back"]')){
   e.stopImmediatePropagation();view='home';shell.hidden=false;screen.hidden=true;screen.innerHTML='';
  }
 },true);
 confirm();
}

function introduce(replay=false){
 replay=replay===true;
 if(view!==(replay?'settings':'home')||window.primeShareMode)return;
 if(!replay&&(!window.primeTour||document.hidden||readLocal('prime-tour-v1',false)))return offerCampaignNotifications();
 if(root.querySelector('.ps-tour'))return;
 const slides=[
['Markanı ara','Marka adını yaz, güncel kampanyaları gör.'],
['Fotoğrafla ara','Ürünün fotoğrafını çek, markanın kampanyalarını gör.'],
['Kampanya kategorileri','İndirim, hediye veya ücretsiz kargo fırsatlarını keşfet.'],
['Ürün kategorileri','İlgilendiğin ürün grubunu seç, kampanyaları gör.'],
['Marka kampanyalarını filtrele','İndirim oranını ve alışveriş platformunu seç.'],
['Kodu kopyala','Kampanya kodunu kopyala, alışverişinde kullan.'],
['Favorilerine ekle','Beğendiğin kampanyaları tek dokunuşla kaydet.'],
['Bildirimleri aç','Yeni kampanyalardan haberdar ol.'],
['Widget’ı ekle','iPhone ana ekranından Fotoğrafla Ara’ya tek dokunuşla ulaş.']]
;
 let i=0,x=0,y=0;
 const dialog=document.createElement('dialog');
 dialog.className='ps-tour';
 dialog.setAttribute('aria-label','Prime tanıtımı');
 function finish(){
  dialog.close();dialog.remove();
  if(replay){root.querySelector('[data-replay-tour]')?.focus({preventScroll:true});return;}
  writeLocal('prime-tour-v1',true);void offerCampaignNotifications();
 }
 function show(n){
  if(n===slides.length)return finish();
  i=Math.max(0,n);
  const [title,body]=slides[i];
  dialog.innerHTML=`<section><header><span class="ps-wordmark">Prime</span><button data-skip>${replay?"Kapat":"Atla"}</button></header>
   <img class="tour-art" src="tour-${i+1}.webp" alt="">
   <div aria-live="polite"><h2>${title}</h2><p>${body}</p></div>
   <div class="tour-dots" aria-label="${i+1} / 9">${slides.map((_,j)=>'<i class="'+(j===i?'active':'')+'"></i>').join('')}</div>
   <button class="tour-next">${i===slides.length-1?(replay?'Profile dön':'Başla'):'Devam'}</button></section>`;
  dialog.scrollTop=0;
  if(dialog.open)dialog.querySelector('.tour-next').focus({preventScroll:true});
  dialog.querySelector('[data-skip]').onclick=finish;
  dialog.querySelector('.tour-next').onclick=()=>show(i+1);
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
 dialog.ontouchstart=e=>{x=e.touches[0].clientX;y=e.touches[0].clientY;};
 dialog.ontouchend=e=>{const p=e.changedTouches[0],dx=p.clientX-x;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(p.clientY-y)*1.5){e.preventDefault();show(i+(dx<0?1:-1));}};
 show(0);root.appendChild(dialog);dialog.showModal();
}
async function offerCampaignNotifications(){
 if(pushIntroBusy||root.querySelector('.ps-push-intro')||readLocal(pushIntroKey,false)||readLocal('lmprime-push-v1',null)||pushPreferences.enabled)return;
 const epoch=campaignEpoch;
 pushIntroBusy=true;
 try{
  const {permission}=await server('push/state');
  if(permission!=='notDetermined'||epoch!==campaignEpoch||!loaded||deleteBusy||view!=='home'||filterOpen||document.hidden||pushBusy||pushPreferences.enabled)return;
  const dialog=document.createElement('dialog');
  dialog.className='ps-push-intro';
  dialog.setAttribute('aria-labelledby','ps-intro-title');
  dialog.setAttribute('aria-describedby','ps-intro-copy');
  dialog.innerHTML=`<section>
   <h2 id="ps-intro-title">Kampanya bildirimleri</h2>
   <p class="ps-push-hint" id="ps-intro-copy">Prime’dan kampanya ve indirim bildirimleri almak ister misin? Bildirimleri hemen aç! İstediğin zaman tercihlerini değiştirebilirsin.</p>
   <button type="button" class="ps-profilesave" data-intro="enable">Bildirimleri aç</button>
   <button type="button" data-intro="later">Şimdi değil</button>
  </section>`;
  let finished=false;
  const finish=enable=>{
   if(finished)return;
   finished=true;
   writeLocal(pushIntroKey,true);
   dialog.close?.();dialog.remove();
   if(enable&&epoch===campaignEpoch&&!deleteBusy&&!pushPreferences.enabled)void pushAction('enabled');
  };
  dialog.onclick=e=>{
   e.stopPropagation();
   const choice=e.target.closest('[data-intro]')?.dataset.intro;
   if(choice)finish(choice==='enable');
  };
  dialog.oncancel=()=>finish(false);
  root.append(dialog);
  // Older iOS 15 WebViews lack showModal. Keep the same full-screen scrim.
  if(dialog.showModal){try{dialog.showModal();}catch{dialog.remove();return;}}
  else{dialog.setAttribute('open','');dialog.querySelector('button')?.focus();}
 }catch{/* A failed permission lookup must never block the home screen. */}
 finally{pushIntroBusy=false;}
}
async function refreshPushPermission(){
 try{const result=await server('push/state');const previous=pushPermission;pushPermission=result.permission;if(view==='notifications'&&previous!==pushPermission)refreshPushPage();}
 catch{/* Leave the previous status until the next application activation. */}
}
async function pushAction(action){
 if(action==='settings'){try{await server('push/settings');pushMessage='';refreshPushPage();}catch{pushMessage='Ayarlar açılamadı.';refreshPushPage();}return;}
 if(action==='retry'){
  pushFailures=0;
  if(pushMessage==='Ayarlar açılamadı.')return pushAction('settings');
  if(!pushPreferences.enabled&&pushMessage==='Bildirim izni kontrol edilemedi.')return pushAction('enabled');
  try{if(pushPreferences.enabled)await server('push/enable');}catch{/* The next sync reports the connection state. */}
  await syncPushPreferences();return;
 }
 if(action==='openCategories'||action==='openProducts'){
  navigation.push(capturePage());view=action==='openCategories'?'notificationCategories':'notificationProducts';render();screen.scrollTop=0;return;
 }
 if(action!=='enabled'&&!pushPreferences.enabled)return;
 const restoring=action==='authorize';
 if(restoring&&pushPermission!=='notDetermined')return;
 if(restoring||(action==='enabled'&&!pushPreferences.enabled)){
  if(pushBusy)return;
  const epoch=campaignEpoch;
  pushBusy=true;pushMessage='';refreshPushPage();
  try{const result=await server('push/enable');if(epoch!==campaignEpoch)return;pushPermission=result.permission;}
  catch{pushMessage='Bildirim izni kontrol edilemedi.';return;}
  finally{pushBusy=false;refreshPushPage();}
  if(pushPermission!=='authorized'||epoch!==campaignEpoch)return;
  if(restoring){++pushRevision;await syncPushPreferences();return;}
 }
 const split=action.indexOf(':');
 if(split>0){
  const key=action.slice(0,split),value=action.slice(split+1);
  if(key!=='categories'&&key!=='products')return;
  const selection=new Set(pushPreferences[key]);
  if(selection.has(value))selection.delete(value);else selection.add(value);
  pushPreferences={...pushPreferences,[key]:[...selection]};
 }else{
  if(!['enabled','rate'].includes(action))return;
  if(action==='enabled'){
   pushPreferences=pushPreferences.enabled?pushDefaults:{
    enabled:true,campaignConsent:1,newBrand:false,rate:true,productScope:'selected',
    categories:cats.slice(1).map(([label])=>label),
    products:productCategoryOptions.map(([id])=>id)
   };
  }else pushPreferences={...pushPreferences,[action]:!pushPreferences[action]};
 }
 pushFailures=0;++pushRevision;writeLocal('lmprime-push-v1',pushPreferences);refreshPushPage();void syncPushPreferences();
}
let pendingRetry, pendingAttempts=0;
async function openPushCampaign(){
 if(window.primeShareMode||!loaded||deleteBusy)return;
 if(pushOpening){pushAgain=true;return;}
 const epoch=campaignEpoch;
 pushOpening=true;
 try{
  const {campaignId,event,receipts}=await server('push/pending');
  if(epoch!==campaignEpoch)return;
  receiveInbox(receipts);
  if(!campaignId)return;
  clearLaunchDialogs();
  if(campaignRefreshPending)await campaignRefreshPending;
  if(epoch!==campaignEpoch)return;
  const fresh=!codeSheetOpen&&Date.now()-scanFeedAt<5000&&offers.some(o=>o.id===campaignId&&!expired(o));
  const campaigns=fresh?null:(await server('campaigns')).campaigns;
  if(epoch!==campaignEpoch||(!fresh&&!Array.isArray(campaigns)))return;
  // A push is an event snapshot. Resolve its ID against the current, published catalogue.
  if(codeSheetOpen){codeSheetOpen=false;codeCopied=false;deferredCampaignRows=null;}
  if(!fresh)applyCampaignRows(campaigns);
  ++scanRevision;scanBusy=false;scanTranscript=null;
  navigation.length=0;view='home';query='';type='Tümü';filterOpen=false;
  const offer=offers.find(item=>item.id===campaignId&&!expired(item));
  if(offer){
   navigation.push(capturePage());returnView='home';current=offer;view='detail';codeSheetOpen=false;codeCopied=false;
  }else{view='notificationUnavailable';}
  render();screen.scrollTop=0;
  if(event)markInbox(event);
  await server('push/consumed',{campaignId,event});
  clearTimeout(pendingRetry);pendingAttempts=0;
 }catch{
  if(epoch===campaignEpoch&&pendingAttempts<4){
   clearTimeout(pendingRetry);
   pendingRetry=setTimeout(()=>{if(epoch===campaignEpoch)void openPushCampaign();},2000*2**pendingAttempts++);
  }
  // Retain the native pending ID for the next foreground refresh if the catalogue is unavailable.
 }finally{pushOpening=false;if(pushAgain){pushAgain=false;void openPushCampaign();}}
}
function resumePushOnline(){if(window.primeShareMode)return;if(loaded)void openPushCampaign();if(loaded&&(pushMessage||pushRetryTimer!==null||pushFailures>0)){pushFailures=0;void syncPushPreferences();}}
window.addEventListener?.('online',resumePushOnline);
document.addEventListener('prime-push-token',()=>{if(loaded){++pushRevision;void syncPushPreferences();}});
document.addEventListener('prime-push-open',()=>{if(loaded)void openPushCampaign();});
document.addEventListener('prime-foreground',()=>{if(loaded){void refreshPushPermission();void syncPushPreferences();void openPushCampaign();}});

function settingsSubpage(){let title='',body='';
 if(view==='personal'){title='Profili düzenle';body=`<section class="ps-photoeditor" aria-labelledby="ps-photo-title"><h2 id="ps-photo-title">Profil fotoğrafı</h2><span class="ps-profileavatar ps-profileavatar-large">${settingsAvatar()}</span><div class="ps-photoactions"><button type="button" class="ps-photochoose cursor-interaction" data-profile-pick-photo="1" ${profilePhotoBusy?'disabled':''}>${settingIcon('camera')}${settingsPhoto?'Fotoğrafı değiştir':'Fotoğraf ekle'}</button>${settingsPhoto?`<button type="button" class="ps-photoremove cursor-interaction" data-remove-settings-photo="1" ${profilePhotoBusy?'disabled':''}>${settingIcon('trash-2')}Fotoğrafı kaldır</button>`:''}</div><input id="ps-settings-photo" type="file" accept="image/*" class="ps-profilefile" aria-label="Profil fotoğrafı seç" ${profilePhotoBusy?'disabled':''}><p class="ps-profilehint">En fazla 5 MB. Fotoğrafın yuvarlak alanda ortalanır.</p></section><form class="ps-nameeditor" id="ps-profile-form"><label for="ps-profile-name">İsim</label><span class="ps-namefield"><input id="ps-profile-name" name="profile-name" type="text" maxlength="60" autocomplete="given-name" enterkeyhint="done" aria-label="Profil adı" placeholder="Adını yaz" value="${esc(profileNameDraft)}">${nameSaved?'<span class="ps-namesaved" role="img" aria-label="İsim kaydedildi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg></span>':''}</span><button type="submit" class="ps-profilesave cursor-interaction" data-profile-save-name="1">Kaydet</button></form>${profileFeedback()}`;}
 if(view==='inbox'){title='Tüm Bildirimler';body=inboxPage();}
 if(pushViews.includes(view)){title={notifications:'Bildirimler',notificationCategories:'Kampanya Kategorileri',notificationProducts:'Ürün Kategorileri'}[view];body=pushPage();}
 if(view==='notificationUnavailable'){title='Prime Ayrıcalıkları';body='<div class="ps-nativeempty"><h2>Kampanya artık aktif değil</h2><p>Güncel kampanyaları Ana Sayfa’dan keşfedebilirsin.</p><button type="button" data-view="home">Ana Sayfaya dön</button></div>';}
 if(view==='feedback'){title='Geri Bildirim ve Öneriler';body=feedbackPage();}
 if(view==='contact'){title='İletişim';body=contactPage();}
 if(view==='privacy'){
  title='Gizlilik';
  body=`<div class="document">${settingsPrivacy}
   <section aria-labelledby="ps-analytics-title">
    <h2 id="ps-analytics-title">Kullanım analitiği</h2>
    <p id="ps-analytics-description">İzin verirsen ekran ziyaretlerini, kampanya etkileşimlerini ve teknik hataları rastgele bir kimlikle kaydederek Prime’ı iyileştiririz. Bu tercih isteğe bağlıdır ve istediğin zaman buradan değiştirilebilir.</p>
    <label class="ps-analytics-choice"><span>Kullanım analitiğine izin ver</span><input id="ps-analytics-consent" type="checkbox" aria-describedby="ps-analytics-description" ${analyticsAllowed?'checked':''}></label>
    <p id="ps-analytics-status" role="status"></p>
   </section>
  </div>`;
 }
 if(view==='terms'){title='Kullanıcı Sözleşmesi';body=`<div class="document">${settingsTerms}</div>`;}
 if(view==='deleteAccount'){title='Verileri sil';body=`<div class="document"><h1>Verilerimi sil</h1><p>Ana uygulamanın teknik oturumu ve varsa bağlı bildirim kayıtların silinir. Paylaşım uzantısının ayrı oturumu bu işleme dahil değildir. Bu cihazdaki favorilerin, profil ismin, fotoğrafın ve kaydedilen kampanya kodların da kaldırılır.</p><p>Bu işlem geri alınamaz. Sonrasında uygulama bilgi istemeden yeniden açılır. Takma adlı kullanım istatistikleri, güvenlik sayaçları ve ayrı iletilen geri bildirimler bu işlemle silinmez.</p><button class="primary cursor-interaction" data-settings-delete="1">Verileri sil</button><button class="text-link cursor-interaction" data-view="settings">Vazgeç</button></div>`;}
 return `<div class="ps-profilepage">${settingsHeader(title)}<main class="ps-profilecontent${pushViews.includes(view)?' ps-push-content':''}">${body}</main></div>`;
}
function renderProfile(){if(view==='personal'||view==='settings')render();}
function saveProfileName(value=profileNameDraft){
 nameSaved=false;const name=String(value).trim().replace(/\s+/g,' ');profileNameDraft=String(value);profileError='';profileMessage='';
 if(name.length>60){profileError='İsim en fazla 60 karakter olabilir.';renderProfile();return false;}
 if(!writeLocal('lmprime-name',name)){profileError='İsmin kaydedilemedi. Cihazında boş alan açıp tekrar dene.';renderProfile();return false;}
 settingsName=name;profileNameDraft=name;nameSaved=true;renderProfile();return true;
}
function removeProfilePhoto(){
 profileError='';profileMessage='';
 if(!writeLocal('lmprime-photo',null)){profileError='Fotoğraf kaldırılamadı. Cihazında boş alan açıp tekrar dene.';renderProfile();return false;}
 profilePhotoEpoch++;profilePhotoBusy=false;settingsPhoto=null;profileMessage='Fotoğraf kaldırıldı.';renderProfile();return true;
}
function resizedProfilePhoto(file){return new Promise((resolve,reject)=>{
 const reader=new FileReader();reader.onerror=()=>reject(Error('Fotoğraf okunamadı. Başka bir fotoğraf seç.'));
 reader.onload=()=>{const image=new Image();image.onerror=()=>reject(Error('Fotoğraf açılamadı. Başka bir fotoğraf seç.'));image.onload=()=>{try{
  const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;if(!width||!height)throw Error();
  const crop=Math.min(width,height),side=Math.min(512,crop),canvas=document.createElement('canvas');canvas.width=side;canvas.height=side;
  const context=canvas.getContext('2d');if(!context)throw Error();context.fillStyle='#ffffff';context.fillRect(0,0,side,side);context.drawImage(image,(width-crop)/2,(height-crop)/2,crop,crop,0,0,side,side);
  resolve(canvas.toDataURL('image/jpeg',.85));
 }catch{reject(Error('Fotoğraf hazırlanamadı. Başka bir fotoğraf seç.'));}};image.src=String(reader.result);};reader.readAsDataURL(file);
});}
async function saveProfilePhoto(file){
 if(!file||profilePhotoBusy)return false;profileError='';profileMessage='';
 if(!String(file.type).startsWith('image/')||file.type==='image/svg+xml'){profileError='Lütfen bir fotoğraf dosyası seç.';renderProfile();return false;}
 if(file.size>5*1024*1024){profileError='Lütfen 5 MB’den küçük bir fotoğraf seç.';renderProfile();return false;}
 const epoch=++profilePhotoEpoch;profilePhotoBusy=true;profileMessage='Fotoğraf hazırlanıyor…';renderProfile();
 try{const result=await resizedProfilePhoto(file);if(epoch!==profilePhotoEpoch)return false;
  if(!writeLocal('lmprime-photo',result))throw Error('Fotoğraf kaydedilemedi. Cihazında boş alan açıp tekrar dene.');
  settingsPhoto=result;profileMessage='Fotoğraf kaydedildi.';return true;
 }catch(e){if(epoch===profilePhotoEpoch){profileError=e.message;profileMessage='';}return false;}
 finally{if(epoch===profilePhotoEpoch){profilePhotoBusy=false;renderProfile();}}
}
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.profilePickPhoto){root.querySelector('#ps-settings-photo')?.click();return;}
 if(d.profileSaveName){e.preventDefault?.();saveProfileName(root.querySelector('#ps-profile-name')?.value??profileNameDraft);return;}
 if(d.removeSettingsPhoto){removeProfilePhoto();return;}
 if(d.settingsDelete){deleteData();}
});
root.addEventListener('submit',async e=>{if(e.target.id==='ps-feedback-form'){e.preventDefault();if(feedbackBusy||!feedbackDraft.message.trim())return;feedbackBusy=true;const controls=e.target.querySelectorAll('input,textarea,button');controls.forEach(control=>control.disabled=true);try{await sendFeedback();}finally{feedbackBusy=false;controls.forEach(control=>control.disabled=false);}return;}if(e.target.id!=='ps-profile-form')return;e.preventDefault();saveProfileName(root.querySelector('#ps-profile-name')?.value??profileNameDraft);});
root.addEventListener('input',e=>{if(e.target.id==='ps-profile-name'){profileNameDraft=e.target.value;nameSaved=false;root.querySelector('.ps-namesaved')?.remove();}else if(e.target.id==='ps-feedback-message')feedbackDraft.message=e.target.value;else if(e.target.id==='ps-feedback-email')feedbackDraft.email=e.target.value;});
root.addEventListener('change',e=>{
 if(e.target.id==='ps-analytics-consent'){
  const saved=setAnalyticsAllowed(e.target.checked);
  e.target.checked=analyticsAllowed;
  const status=root.querySelector('#ps-analytics-status');
  if(status)status.textContent=saved
   ? (analyticsAllowed?'Analitik açık.':'Analitik kapalı.')
   : (analyticsAllowed?'Tercih kaydedilemedi.':'Analitik kapalı. Tercihin cihazda kaydedilemedi.');
  return;
 }
 if(e.target.id==='ps-settings-photo')return saveProfilePhoto(e.target.files?.[0]);if(e.target.name==='feedbackType'&&feedbackTypes.includes(e.target.value))feedbackDraft.type=e.target.value;});

const settingsTerms = `<h1>Prime Kullanıcı Sözleşmesi</h1>
<p>Son güncelleme: 31.12.2026</p>
<p>Hizmeti sunan: Doğukan Paçacı · İletişim: marka@literaturmasasi.com</p>
<h2>Uygulama lisansı</h2>
<p>App Store’dan edinilen Prime uygulamasının lisansı <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/">Apple’ın Standart Son Kullanıcı Lisans Sözleşmesi</a> kapsamında verilir.</p>
<h2>Kapsam ve kullanım</h2>
<p>Kampanyaları görmek için hesap açman, isim veya iletişim bilgisi girmen gerekmez. Teknik oturum ve bağlantı bilgileri Gizlilik bölümünde açıklanır. Kampanyaları inceleyebilir, favorilerine ekleyebilir ve kampanya kodlarını görüntüleyebilirsin.</p>
<h2>Arama, paylaşım ve bildirimler</h2>
<p>Fotoğrafla Ara ve “Prime’da kampanya bul” markayı eşleştirir. Sonuçlar benzer adlı başka bir markaya ait olabilir. Görseldeki ürünün kampanyaya dahil olduğunu satıcının güncel sayfasından kontrol et. Tanıtımdaki kod ve oranlar örnektir.</p>
<p>Yalnızca paylaşma hakkın olan içerikleri kullan. Kişiye özel bağlantıları, oturum bilgilerini ve hassas verileri paylaşma. Ön izleme sunulduğunda bağlantıyı açmadan da marka adıyla arayabilirsin. Ön izleme ve satıcı sitelerindeki içerik değişebilir.</p>
<p>iPhone widget’ı Fotoğrafla Ara ekranını açar. Kamera izni varsa kamera doğrudan açılabilir. Bildirimler isteğe bağlıdır. Teslim süresi bağlantıya ve cihaz ayarlarına göre değişebilir.</p>
<h2>Kampanyalar</h2>
<p>Her teklif ilgili markanın koşulları, stokları ve geçerlilik süresiyle sınırlıdır. Uygulama içinde satış, ödeme veya sipariş yapılmaz. Alışveriş ve teslimat ilgili satıcının sorumluluğundadır.</p>
<h2>Markalar, Kampanya İçerikleri ve Görsel Kullanımı</h2>
<p>Prime, markaların ve satıcıların kamuya açık olarak yayımladığı kampanyaları derleyen bağımsız bir bilgilendirme platformudur. Marka adları, logolar ve ürün görselleri; tanımlama, bilgilendirme, karşılaştırma ve ilgili satış kanallarına yönlendirme amacıyla referans olarak gösterilir.</p>
<p>İlgili fikri mülkiyet hakları hak sahiplerine aittir. Prime, ilgili markaların resmî uygulaması veya temsilcisi değildir. Hak sahipleri, içeriklere ilişkin inceleme, düzeltme veya kaldırma taleplerini Prime destek kanalı üzerinden iletebilir.</p>
<p><a href="https://literaturmasasi.com/prime/kullanici-sozlesmesi">Kullanıcı sözleşmesini web sitesinde aç</a></p>
<h2>İçerik ve sorumluluk</h2>
<p>İçerikler tıbbi tavsiye değildir. Ürün kullanımı hakkında sağlık uzmanına danış. Hizmeti hukuka uygun kullan; otomatik kötüye kullanım ve yetkisiz yönetim işlemleri yasaktır.</p>
<h2>İletişim</h2>
<p>Destek ve talepler için marka@literaturmasasi.com adresine yazabilirsin.</p>`;
const settingsPrivacy = `<h1>Prime Gizlilik ve KVKK Aydınlatma Metni</h1>
<p>Son güncelleme: 31.12.2026</p>
<p>Veri sorumlusu Doğukan Paçacı’dır. İletişim adresi marka@literaturmasasi.com.</p>
<p><a href="https://literaturmasasi.com/prime/gizlilik">Gizlilik politikasını web sitesinde aç</a></p>
<h2>Hizmet ve güvenlik</h2>
<p>Kurulum kimliği ve teknik oturum anahtarı, talep ettiğin hizmeti sunmak için otomatik oluşturulur (KVKK m. 5/2-c). Oturum anahtarı iOS Keychain’de, özeti sunucuda tutulur. Oturum en fazla 30 gün geçerlidir ve gerekirse yenilenir. Ağ adresi, kötüye kullanımı önlemek için KVKK m. 5/2-f kapsamındaki meşru menfaat uyarınca otomatik işlenir. Güvenlik sayaçları özet anahtarlarla tutulur.</p>
<h2>Fotoğrafla Ara</h2>
<p>İstersen kamerayla fotoğraf çekebilir veya galerinden bir görsel seçebilirsin. Prime, Apple Vision ile ambalajdaki yazıyı cihazında okur ve markayı eşleştirir. Bu aramada görsel ve okunan metin Prime sunucusuna gönderilmez. Kampanya listesini yenilemek için internet kullanılır. Sonuçlar markaya aittir. Ürünün kampanyaya dahil olup olmadığını koşullardan kontrol edebilirsin.</p>
<p>iPhone widget’ı kamera iznin varsa Fotoğrafla Ara ekranında kamerayı açar. Widget fotoğraf çekmez. Görselden marka eşleştirme, talep ettiğin arama hizmeti için yapılır (KVKK m. 5/2-c).</p>
<h2>Paylaş menüsünden kampanya arama</h2>
<p>“Prime’da kampanya bul” seçildiğinde paylaşılan metin, bağlantı, görsel veya videodan alınan kare cihazda otomatik olarak incelenir. Görsel, okunan yazı, bağlantı ve elle girilen marka adı arama için Prime sunucusuna gönderilmez. Kampanyaları almak için teknik oturum açılır. Kod istendiğinde ilgili kampanyanın kimliği sunucuya iletilir. Bu işlemler talep edilen hizmetin sunulması içindir (KVKK m. 5/2-c).</p>
<p>Görsel yoksa uygun HTTPS bağlantılarında ön izleme seçeneği sunulabilir. “Ön izlemeyi yükle” seçildiğinde iOS, sorgu ve sayfa içi işaret bölümleri çıkarılmış adrese istek yapar. Adreste kalan bilgiler ve IP adresi ilgili siteye ulaşabilir. Yönlendirmeler ve görsel sunucuları da bağlantı bilgilerini alabilir. “Bağlantıyı açmadan ara” ile bu istek yapılmaz. Kampanya verilerini almak için yine internet kullanılır.</p>
<p>Uzantı her açılışta geçici bir kimlik kullanır. Oturum anahtarı yalnızca bellekte tutulur. Normal kapanışta sunucuya oturumu kapatma isteği gönderilir. İşlem yarıda kalırsa oturum en fazla 30 gün geçerlidir. Ana uygulamadaki “Verilerimi sil” ayrı uzantı oturumlarını kapsamaz. Önceki kalıcı uzantı kimliği güncellemeden sonra uzantı ilk açıldığında cihazdan kaldırılır.</p>
<h2>Kampanya bildirimleri</h2>
<p>Bildirim tercihleri uygulamada elektronik olarak alınır. İsteğe bağlı kampanya bildirimleri için belirteç ve seçimler onayına dayanarak işlenir (KVKK m. 5/1). Onayını Profil → Bildirimleri Yönet bölümünden geri çekebilirsin. Yalnızca iOS ayarından bildirimleri sessize almak Prime’daki aboneliği silmez.</p>
<p>Bildirimler isteğe bağlıdır. İlk açılışta “Şimdi değil” seçeneğiyle devam edebilir, daha sonra Profil → Bildirimleri Yönet bölümünden bildirimleri açabilirsin. İzin verdiğinde Prime, Apple’ın bildirim belirtecini (APNs), kurulum kimliğini ve kampanya ve ürün kategorileri ile indirim tercihlerini teknik oturumunla birlikte Prime sunucusuna iletir. Prime, seçimine uygun kampanyaları Apple’ın bildirim hizmeti üzerinden gönderir ve yinelenen gönderimleri önlemek için teslim kayıtları tutar.</p>
<p>Profil → Bildirimleri Yönet bölümünde kapattığında, sunucuyla eşitleme tamamlanınca bu kurulumun bildirim kaydı, tercihleri ve ilgili teslim kayıtları silinir. Bağlantı hatasında tekrar dene. Verilerimi sil işlemi de oturumuna bağlı bildirim kayıtlarını kaldırır. Son 500 bildirim ve okunma bilgileri bu cihazda tutulur. Verilerimi sil ile bu geçmişi de silebilirsin. Bildirim izni olmadan kampanyaları inceleyebilirsin.</p>
<h2>Hizmet sağlayıcıları ve yurt dışı aktarım</h2>
<p>Prime, teknik oturum, kampanya hizmeti, bildirim kaydı, izinli analitik ve destek formu için OpenAI ChatGPT Sites ve Cloudflare altyapısını, e-posta için Zoho Mail’i, bildirim iletimi için Apple APNs’i kullanır. Kampanya görseli yüklenirken görsel sunucusu, satıcı sayfası açıldığında ilgili site IP adresini alabilir. Bu hizmetlerde veriler Türkiye dışında işlenebilir. KVKK m. 9 kapsamındaki aktarım koşulları ayrıdır. Uygulamayı kullanman yurt dışına aktarım için açık rıza anlamına gelmez.</p>
<h2>Geri bildirim ve hak talepleri</h2>
<p>KVKK m. 11 uyarınca işleme, amaç, amaca uygun kullanım ve yurt içi veya dışındaki alıcılar hakkında bilgi isteyebilir, düzeltme, silme veya yok etme ve bunların alıcılara bildirilmesini talep edebilirsin. Yalnız otomatik analizle aleyhine çıkan sonuca itiraz edebilir, hukuka aykırı işlemeden doğan zararın giderilmesini isteyebilirsin.</p>
<p>Elektronik formdan gönderdiğin mesaj, konu, uygulama sürümü ve varsa e-posta adresi talebini incelemek ve yanıtlamak için işlenir (KVKK m. 5/2-f). KVKK kapsamındaki başvuruların kaydı ve yanıtlanması hukuki yükümlülüğe dayanır (KVKK m. 5/2-ç). Bilgi, düzeltme ve silme taleplerini marka@literaturmasasi.com adresine iletebilirsin.</p>
<h2>Cihazdaki bilgiler ve silme</h2>
<p>Favoriler, isteğe bağlı profil ismi ve fotoğrafı cihazda saklanır. Profil → Verilerimi sil, ana uygulamanın bu cihazdaki yerel verilerini, sunucudaki teknik oturumu ve bağlı bildirim kayıtlarını siler. Ayrı gönderilmiş destek mesajları, güvenlik sayaçları ve daha önce gönderilmiş takma adlı istatistikler bu işlemle silinmez.</p>
<p>Kullanım analitiği ayrı açık rızana dayanır (KVKK m. 5/1). İzni kapattığında yeni olay gönderimi durur ve gönderilmeyi bekleyen olaylar cihazdan kaldırılır. Saklama süreleri, hizmet sağlayıcılar ve diğer hakların için web sitesindeki politikaya bakabilirsin.</p>`;

// iOS WKWebView can collapse percentage-sized media inside a flex button.
// Resolve the canonical ratio from the actual card width in one batched pass.
function syncArtworkFrames(){
 const layouts=[...screen.querySelectorAll('.ps-artwork-frame')].map(frame=>{
  const spec=artworkContract.slots[frame.dataset.artworkSlot];if(!spec)return null;
  const parent=frame.parentElement;
  const media=parent&&(['ps-poster','ps-codebanner','ps-nativehero'].some(name=>parent.classList.contains(name))||parent.parentElement?.classList.contains('ps-nativerail'));
  const width=media?parent.getBoundingClientRect().width-artworkContract.inset*2:frame.getBoundingClientRect().width;
  return width>0?{frame,parent,media,width,height:width*spec.height/spec.width}:null;
 }).filter(Boolean);
 for(const x of layouts){x.frame.style.width=x.width+'px';x.frame.style.height=x.height+'px';if(x.media)x.parent.style.height=(x.height+artworkContract.inset*2)+'px';}
}
// Campaign discovery filters: OR within a facet, AND between facets.
const emptyCampaignFilters=()=>({products:[],brands:[],platforms:[],rates:[],published:[],ending:[],codes:[],saved:[],sort:'discover'});
const cloneCampaignFilters=f=>JSON.parse(JSON.stringify({...emptyCampaignFilters(),...f}));
let campaignFilters=emptyCampaignFilters(),filterDraft=null,filterDraftCategories=null,filterOpen=false,filterGroup='all',filterAllBrands=false,filterFocus=null,filterDragStart=null;
const filterOptions={products:productCategoryOptions,platforms:marketplaceViews.map(key=>[key,marketplaceConfig[key].name]),rates:[['10','%10 ve üzeri'],['25','%25 ve üzeri'],['50','%50 ve üzeri']],published:[['1','Son 24 saat'],['7','Son 7 gün'],['30','Son 30 gün']],ending:[['1','Son 24 saat'],['3','3 gün içinde'],['7','7 gün içinde']],codes:[['yes','Kodlu'],['no','Kodsuz']],saved:[['yes','Favorilerim']]};
const filterTitles={products:'Ürün Kategorisi',brands:'Markalar',platforms:'Alışveriş Platformları',rates:'İndirim Oranı',published:'Yayınlanma Tarihi',ending:'Bitiş Zamanı',codes:'Kod Kullanımı',saved:'Favorilerim'};
const campaignSortOptions=[
 ['discover','Keşfet','zap'],
 ['newest','En yeniler','calendar-days'],
 ['ending','Bitişi en yakın','calendar-clock'],
 ['discount','İndirim oranı yüksekten düşüğe','trending-down']
];
function campaignFilterCount(f=campaignFilters){return Object.keys(filterTitles).reduce((n,k)=>n+f[k].length,0);}
function campaignFilterMatches(o,f=campaignFilters,skip='',now=Date.now(),scope=view){
 const days=86400000,rate=discountRates[o.id]||0;
 if(expired(o))return false;
 if(!f.products.length&&!f.brands.length&&!f.platforms.length&&!f.rates.length&&!f.published.length&&!f.ending.length&&!f.codes.length&&!f.saved.length)return true;
 const tests={products:()=>f.products.some(id=>o.productCategories.includes(id)),brands:()=>isMarketplace(scope)?f.brands.some(name=>trendyolBrandKey(name)===trendyolBrandKey(o.brand)):f.brands.includes(o.brand),platforms:()=>f.platforms.some(platform=>marketplaceOffers(platform,[o]).length>0),rates:()=>rate>0&&f.rates.some(v=>rate>=Number(v)),published:()=>o.publishedAt>0&&o.publishedAt*1000<=now&&f.published.some(v=>now-o.publishedAt*1000<=Number(v)*days),ending:()=>o.expires*1000>now&&f.ending.some(v=>o.expires*1000-now<=Number(v)*days),codes:()=>f.codes.includes(o.hasCode?'yes':'no'),saved:()=>f.saved.includes('yes')&&favorites.has(o.id)};
 return Object.keys(tests).every(k=>k===skip||!f[k].length||tests[k]());
}
function campaignFilterSource(scope=view,categories=selectedCategories){
 const source=isMarketplace(scope)?marketplaceOffers(scope):scope==='newest'?newestOffers():scope==='discount'?discountOffers():offers;
 return source.filter(o=>matchesSearch(o)&&(!categories.length||categoriesFor(o).some(category=>categories.includes(category)))&&(scope!=='campaigns'||campaignBrand==='Tümü'||o.brand===campaignBrand));
}
function filteredCampaigns(f=campaignFilters,scope=view){
 const now=Date.now();
 const arr=campaignFilterSource(scope,f===filterDraft?(filterDraftCategories??selectedCategories):selectedCategories).filter(o=>campaignFilterMatches(o,f,'',now,scope));
 return sortCampaigns(arr,f.sort);
}
function sortCampaigns(arr,sort){
 const stable=(a,b)=>a.id.localeCompare(b.id);
 if(sort==='newest')arr.sort((a,b)=>b.publishedAt-a.publishedAt||stable(a,b));
 else if(sort==='ending')arr.sort((a,b)=>(a.expires||Infinity)-(b.expires||Infinity)||stable(a,b));
 else if(sort==='discount')arr.sort((a,b)=>(discountRates[b.id]||0)-(discountRates[a.id]||0)||stable(a,b));
 return arr;
}
function campaignFilterToolbar(scope=view){
 const count=campaignFilterCount(),categoryCount=selectedCategories.length;
 const categoryTabs=['Tümü',...categoryDisplayNames].map(name=>{
  const all=name==='Tümü';
  const pressed=all?!categoryCount:selectedCategories.includes(name);
  const label=all&&categoryCount?`Tümü (${categoryCount})`:name;
  return `<button type="button" data-filter-category="${esc(name)}" aria-pressed="${pressed}">${esc(label)}</button>`;
 }).join('');
 return `<div class="ps-discoverytools"><div class="ps-categorytabs" role="group" aria-label="Kampanya kategorileri">${categoryTabs}</div><div class="ps-quickfilters"><button type="button" class="ps-allfilters" data-filter-open="all" aria-label="Tüm filtreleri aç${count?', '+count+' seçim':''}" aria-haspopup="dialog">${icon('sliders-horizontal')}${count?`<span>${count}</span>`:''}</button><div class="ps-quickrail" aria-label="Hızlı filtreler">${Object.keys(filterTitles).map(k=>{const values=campaignFilters[k],label=values.length===1?(k==='brands'?values[0]:filterOptions[k].find(([v])=>v===values[0])?.[1]||filterTitles[k]):filterTitles[k]+(values.length?' ('+values.length+')':'');return `<button type="button" data-filter-open="${k}" aria-haspopup="dialog" class="${values.length?'selected':''}">${esc(label)}</button>`;}).join('')}</div></div></div>`;
}
function browseResultHeading(title,summary){
 const sortLabel=campaignSortOptions.find(([value])=>value===campaignFilters.sort)?.[1]||'Keşfet';
 return `<div class="ps-filterresulthead"><div><h2>${esc(title)}</h2><p role="status">${esc(summary)}</p></div><button type="button" class="ps-sortcontrol${campaignFilters.sort==='discover'?'':' selected'}" data-filter-open="sort" aria-haspopup="dialog" aria-label="Sırala: ${esc(sortLabel)}">Sırala</button></div>`;
}
function campaignFilterResults(scope=view){
 const arr=filteredCampaigns(campaignFilters,scope),filtered=campaignFilterCount()>0||campaignFilters.sort!=='discover'||query.trim();
 const headings={category:selectedCategoryTitle(),...Object.fromEntries(marketplaceViews.map(k=>[k,marketplaceConfig[k].name])),newest:'En Yeniler',discount:'%'+discountThreshold+' ve üzeri'};
 const heading=browseResultHeading(headings[scope]||'Kampanyalar',arr.length+' kampanya');
 if(!arr.length)return heading+`<div class="ps-empty">Seçimlerine uygun kampanya bulunamadı.${campaignFilterCount()||selectedCategories.length||campaignFilters.sort!=='discover'?'<button type="button" data-filter-reset="1">Filtreleri temizle</button>':''}</div>`;
 if(filtered&&!isMarketplace(scope))return heading+campaignRows(arr);
 const key=isMarketplace(scope)?trendyolBrandKey:name=>name;
 const names=new Map();
 for(const o of arr){const id=key(o.brand);if(!names.has(id))names.set(id,o.brand);}
 const brands=[...names.values()];
 return heading+`<div class="ps-nativegrid">${nativeGroups(brands,arr,key,!['campaigns','discount','trendyol','hepsiburada','newest'].includes(scope))}</div>`;
}
function campaignBrowsePage(scope=view){return `<div class="ps-browseheader">${pageSearchHeader('ps-native-query')}${campaignFilterToolbar(scope)}</div><main class="ps-nativepage ps-campaignspage ${scope==='category'?'ps-categorypage':''}"><div id="ps-native-results">${campaignFilterResults(scope)}</div></main>`;}
function filterChip(group,value,label,count){const selected=filterDraft[group].includes(value);return `<button type="button" data-filter-group="${group}" data-filter-value="${esc(value)}" aria-pressed="${selected}">${esc(label)}${count===undefined?'':` <span>${count}</span>`}</button>`;}
function campaignFilterSheetHTML(){
 const f=filterDraft,counts=new Map();
 const brandKey=isMarketplace(view)?trendyolBrandKey:name=>name;
 const labels=new Map(f.brands.map(name=>[brandKey(name),name]));
 for(const o of campaignFilterSource(view,filterDraftCategories??selectedCategories).filter(o=>campaignFilterMatches(o,f,'brands'))){
  const key=brandKey(o.brand);
  if(!labels.has(key))labels.set(key,o.brand);
  counts.set(key,(counts.get(key)||0)+1);
 }
 const names=[...labels.values()].sort((a,b)=>a.localeCompare(b,'tr'));
 const shown=filterAllBrands?names:[...new Set([...names.slice(0,6),...f.brands])];
 const section=(k,content)=>filterGroup!=='all'&&filterGroup!==k?'':`<section id="ps-filter-${k}" aria-labelledby="ps-filter-title-${k}"><h3 id="ps-filter-title-${k}">${filterTitles[k]}</h3><div class="ps-filterchips">${content}</div></section>`;
 const facets=k=>section(k,`<button type="button" data-filter-clear="${k}" aria-pressed="${!f[k].length}">Tümü</button>`+filterOptions[k].map(([v,n])=>filterChip(k,v,n)).join(''));
 return `<section class="ps-filterdialog${filterGroup==='all'?'':' ps-filterdialog-bottom'}" role="dialog" aria-modal="true" aria-labelledby="ps-filter-title"><header class="ps-filterdialoghead">${filterGroup==='all'?'':'<button type="button" class="ps-filterhandle" data-filter-close="1" aria-label="Pencereyi kapat"><span aria-hidden="true"></span></button>'}<h2 id="ps-filter-title" tabindex="-1">${filterGroup==='all'?'Filtrele':filterGroup==='sort'?'Sırala':filterTitles[filterGroup]}</h2>${filterGroup==='all'?`<button type="button" class="ps-filterclose" data-filter-close="1" aria-label="Kapat">${icon('x')}</button>`:''}</header><div class="ps-filterbody">${['all','sort'].includes(filterGroup)?`<section id="ps-filter-sort" aria-labelledby="ps-filter-title-sort"><h3 id="ps-filter-title-sort">Sıralama</h3><div class="ps-filterchips">${campaignSortOptions.map(([v,n,glyph])=>`<button type="button" data-filter-sort="${v}" aria-pressed="${f.sort===v}">${icon(glyph)}<span>${n}</span></button>`).join('')}</div></section>`:''}${facets('products')}${facets('rates')}${section('brands',`<button type="button" data-filter-clear="brands" aria-pressed="${!f.brands.length}">Tümü</button>`+shown.map(n=>filterChip('brands',n,n,counts.get(brandKey(n))||0)).join('')+(names.length>6?`<button type="button" class="ps-brandsmore" data-filter-more="1" aria-expanded="${filterAllBrands}">${filterAllBrands?'Daha Az Göster':'Tümünü Gör'}${icon(filterAllBrands?'chevron-up':'chevron-down')}</button>`:''))}${section('platforms',filterOptions.platforms.map(([v,n])=>filterChip('platforms',v,n)).join(''))}${facets('published')}${facets('ending')}${facets('codes')}${facets('saved')}</div><footer class="ps-filterfooter"><button type="button" data-filter-clean="1">Temizle</button><button type="button" data-filter-apply="1">${filteredCampaigns(f).length} kampanyayı göster</button></footer></section>`;
}
function redrawCampaignFilterSheet(){
 const host=root.querySelector('.ps-filteroverlay');if(!host)return;
 // Keep the mounted dialog, header, body and footer in place. Only the initial
 // open may animate; draft choices update the existing controls.
 const body=host.querySelector('.ps-filterbody'),y=body.scrollTop,focused=document.activeElement;
 const focusKey=focused?.dataset?.filterGroup!==undefined?{group:focused.dataset.filterGroup,value:focused.dataset.filterValue}:null;
 const next=document.createElement('div');next.innerHTML=campaignFilterSheetHTML();
 const key=b=>JSON.stringify([b.dataset.filterGroup,b.dataset.filterValue,b.dataset.filterClear,b.dataset.filterSort,b.dataset.filterMore]);
 for(const section of body.querySelectorAll('section')){
  const replacement=next.querySelector('#'+section.id);if(!replacement)continue;
  const current=[...section.querySelectorAll('button')],incoming=[...replacement.querySelectorAll('button')];
  if(current.length!==incoming.length||current.some((b,i)=>key(b)!==key(incoming[i]))){
   section.innerHTML=replacement.innerHTML;
  }else current.forEach((b,i)=>{
   const n=incoming[i];
   for(const attr of ['aria-pressed','aria-expanded'])if(n.hasAttribute(attr)&&b.getAttribute(attr)!==n.getAttribute(attr))b.setAttribute(attr,n.getAttribute(attr));
   if(b.innerHTML!==n.innerHTML)b.innerHTML=n.innerHTML;
  });
 }
 const apply=host.querySelector('[data-filter-apply]'),label=next.querySelector('[data-filter-apply]').textContent;
 if(apply.textContent!==label)apply.textContent=label;
 body.scrollTop=y;
 if(focusKey&&!focused?.isConnected)[...host.querySelectorAll('[data-filter-group]')].find(b=>b.dataset.filterGroup===focusKey.group&&b.dataset.filterValue===focusKey.value)?.focus({preventScroll:true});
}
function openCampaignFilters(group='all'){
 if(filterOpen)return;filterFocus=document.activeElement;filterDraft=cloneCampaignFilters(campaignFilters);filterDraftCategories=selectedCategories;filterOpen=true;filterGroup=group==='sort'||Object.hasOwn(filterTitles,group)?group:'all';filterAllBrands=false;
 const host=document.createElement('div');host.className='ps-filteroverlay'+(filterGroup==='all'?'':' ps-filteroverlay-bottom');host.innerHTML=campaignFilterSheetHTML();root.append(host);installFilterTouchGuard(host);
 screen.inert=true;const nav=root.querySelector('.ps-nav');if(nav)nav.inert=true;
 host.querySelector('#ps-filter-title')?.focus();
}
function closeCampaignFilters(apply=false){
 if(!filterOpen)return;if(apply){campaignFilters=cloneCampaignFilters(filterDraft);selectedCategories=filterDraftCategories??selectedCategories;}
 root.querySelector('.ps-filteroverlay')?.remove();filterDragStart=null;filterOpen=false;filterDraft=null;filterDraftCategories=null;screen.inert=false;const nav=root.querySelector('.ps-nav');if(nav)nav.inert=false;
 if(apply){const y=screen.scrollTop;render();screen.scrollTop=y;root.querySelector('[data-filter-open="all"]')?.focus({preventScroll:true});}
 else filterFocus?.focus({preventScroll:true});
}
function handleCampaignFilterClick(d){
 if(d.filterOpen){openCampaignFilters(d.filterOpen);return true;}
 if(d.filterClose){closeCampaignFilters();return true;}
 if(d.filterApply){closeCampaignFilters(true);return true;}
 if(d.filterCategory){
  const category=d.filterCategory;
  const x=root.querySelector('.ps-categorytabs')?.scrollLeft||0;
  selectedCategories=category==='Tümü'?[]:selectedCategories.includes(category)
   ?selectedCategories.filter(value=>value!==category):[...selectedCategories,category];
  if(view==='category'&&!selectedCategories.length)view='campaigns';
  campaignBrand='Tümü';
  render();screen.scrollTop=0;
  const rail=root.querySelector('.ps-categorytabs');
  if(rail)rail.scrollLeft=x;
  return true;
 }
 if(d.filterReset){campaignFilters=emptyCampaignFilters();selectedCategories=[];render();return true;}
 if(!filterOpen)return false;
 if(d.filterGroup){const k=d.filterGroup,v=d.filterValue;if(!Object.hasOwn(filterTitles,k))return true;filterDraft[k]=filterDraft[k].includes(v)?filterDraft[k].filter(x=>x!==v):[...filterDraft[k],v];}
 else if(d.filterClear){filterDraft[d.filterClear]=[];}
 else if(d.filterSort){filterDraft.sort=d.filterSort;}
 else if(d.filterMore){filterAllBrands=!filterAllBrands;}
 else if(d.filterClean){if(filterGroup==='all'){filterDraft=emptyCampaignFilters();filterDraftCategories=[];}else if(filterGroup==='sort')filterDraft.sort='discover';else filterDraft[filterGroup]=[];}
 else return false;
 redrawCampaignFilterSheet();return true;
}
root.addEventListener('keydown',e=>{if(!filterOpen)return;if(e.key==='Escape'){e.preventDefault();closeCampaignFilters();return;}if(e.key!=='Tab')return;const buttons=[...root.querySelectorAll('.ps-filterdialog button')],first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&(document.activeElement===first||document.activeElement?.id==='ps-filter-title')){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}});
root.addEventListener('pointerdown',e=>{const head=e.target.closest('.ps-filterdialoghead');if(filterOpen&&head&&e.isPrimary!==false){filterDragStart=e.clientY;if(filterGroup!=='all'){const sheet=root.querySelector('.ps-filterdialog-bottom');if(sheet)sheet.style.animation='none';e.target.setPointerCapture?.(e.pointerId);}}});
root.addEventListener('pointermove',e=>{if(filterOpen&&filterGroup!=='all'&&filterDragStart!==null){const sheet=root.querySelector('.ps-filterdialog-bottom');if(sheet)sheet.style.transform=`translateY(${Math.max(0,e.clientY-filterDragStart)}px)`;}});
root.addEventListener('pointerup',e=>{if(filterDragStart!==null){const distance=e.clientY-filterDragStart;filterDragStart=null;if(distance>70)closeCampaignFilters();else {const sheet=root.querySelector('.ps-filterdialog-bottom');if(sheet)sheet.style.transform='';}}});
root.addEventListener('pointercancel',()=>{filterDragStart=null;const sheet=root.querySelector('.ps-filterdialog-bottom');if(sheet)sheet.style.transform='';});

let lastLaunchSurface;
function syncLaunchSurface(){
 if(window.primeShareMode)return;
 const visible=!loaded;
 const redHeader=loaded&&(view==='home'
  ? screen.scrollTop<(screen.querySelector('.ps-homeheader')?.offsetHeight??Infinity)
  : ['brands','brand','campaigns','campaignGroup','category','newest',...marketplaceViews,'discount','favorites','detail','scan','settings','personal','notifications','notificationCategories','notificationProducts','inbox','notificationUnavailable','privacy','terms','deleteAccount','feedback','contact'].includes(view));
 const couponSheetVisible=loaded&&view==='detail'&&codeSheetOpen;
 const dimOpacity=couponSheetVisible?0.4:0;
 const dimmed=dimOpacity>0;
 const state=JSON.stringify([visible,redHeader,dimOpacity,couponSheetVisible]);
 if(lastLaunchSurface===state)return;
 lastLaunchSurface=state;
 server('ui/launch-state',{visible,redHeader,dimmed,dimOpacity,couponSheetVisible}).catch(()=>{if(lastLaunchSurface===state)lastLaunchSurface=undefined;});
}
screen.addEventListener('scroll',syncLaunchSurface,{passive:true});
function render(){
 if(revealBusy&&(!loaded||view!=='detail'||current?.id!==couponRequest?.campaign.id)){
  couponRequest=null;
  revealBusy=false;
 }
 screen.style.overflowY=loaded&&view==='detail'?'hidden':'auto';const loadingNav=root.querySelector('.ps-nav');if(loadingNav)loadingNav.style.display=!loaded?'none':'';if(!loaded){screen.innerHTML=loadError?'<div class="ps-nativeempty" role="alert"><h2>Kampanyalar yüklenemedi</h2><p>Bağlantını kontrol ederek tekrar dene.</p><button data-retry="1">Tekrar dene</button></div>':`<div class="launch-splash"><span class="launch-brand">Prime</span></div>`;syncLaunchSurface();return;}const nav=root.querySelector('.ps-nav');if(nav)nav.style.display=(view==='detail'||view==='scan'||settingsViews.includes(view))?'none':'';const detailScroll=view==='detail'&&screen.querySelector('.ps-realdetail')?.dataset.detailId===current?.id?screen.querySelector('.ps-detail-scroll')?.scrollTop:0;screen.innerHTML=view==='scan'?scanPage():view==='home'?home():view==='brands'?brands():view==='brand'?brandpage():view==='category'?categorypage():['newest',...marketplaceViews,'discount'].includes(view)?campaignBrowsePage(view):view==='detail'?detail():view==='filter'?filter():view==='campaigns'?nativeCampaigns():view==='campaignGroup'?nativeCampaignGroup():view==='favorites'?nativeFavorites():view==='settings'?settingsPage():settingsViews.includes(view)?settingsSubpage():home();root.querySelectorAll('.ps-previewnav [data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));root.querySelectorAll('.ps-nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===(view==='campaignGroup'||(view==='detail'&&returnView==='campaignGroup')?(campaignOrigin==='favorites'?'favorites':'campaigns'):view==='detail'?returnView:view)));screen.querySelectorAll('img').forEach(img=>{img.decoding='async';if(!img.closest('.ps-nativehero')&&!img.closest('.ps-carousel.large'))img.loading='lazy';});syncArtworkFrames();if(detailScroll)screen.querySelector('.ps-detail-scroll').scrollTop=detailScroll;if(filterOpen)redrawCampaignFilterSheet();syncLaunchSurface();if(typeof lucide!=='undefined')lucide.createIcons();}
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
if(d.inboxId){openInboxItem(d.inboxId);return;}
if(d.inboxMore){const y=screen.scrollTop;inboxLimit+=30;render();screen.scrollTop=y;return;}
if(d.inboxTab){inboxLimit=30;inboxOnly=d.inboxTab==='unread';render();screen.scrollTop=0;return;}
if(d.inboxAll){markInbox(null);render();return;}
if(d.view==='inbox'){inboxOnly=false;inboxLimit=30;}
if(d.push){void pushAction(d.push);return;}
if(d.scan){void scanAction(d.scan);return;}
// Keep the submit button attached until the browser dispatches the form submit.
if(b.form?.id==='ps-feedback-form'&&b.type==='submit')return;
if(d.searchClear){
 const input=b.closest('.ps-search').querySelector('input');
 input.value='';
 input.dispatchEvent(new Event('input',{bubbles:true}));
 input.focus({preventScroll:true});
 return;
}
if(handleCampaignFilterClick(d))return;
if(d.homeCategories){
 const section=root.querySelector('.ps-categorysection');
 section?.querySelector('h2')?.focus({preventScroll:true});
 section?.scrollIntoView({block:'start'});
 return;
}
if(d.retry){start();return;}if(d.lastdaySlide!==undefined||d.settingsDelete||d.removeSettingsPhoto||d.profilePickPhoto||d.profileSaveName)return;
if(d.codeSlide!==undefined){moveCodeBanner(Number(d.codeSlide));return;}
if(d.revealCode){
 if(revealBusy||codeSheetOpen)return;
 if(e.detail===0){void revealCode();return;}
 // WebKit may synthesize a pointer-style click for a VoiceOver activation.
 void server('ui/voiceover').then(({enabled})=>{
  if(enabled&&b.isConnected&&view==='detail')void revealCode();
 }).catch(()=>{});
 return;
}
if(d.copyPreview){copyCurrentCode();return;}
if(d.shareCampaign){shareCampaign();return;}
if(d.replayTour){introduce(true);return;}
if(d.reviewApp){void openContact('open-external',{url:'https://apps.apple.com/tr/app/id6823890365?action=write-review'},'#ps-review-status');return;}
if(d.feedbackClose){closeFeedbackDialog();return;}
if(d.contactMail){void openContact('contact-email',{},'#ps-contact-status');return;}
if(d.contactUrl){void openContact('open-external',{url:d.contactUrl},'#ps-contact-status');return;}
if(d.settingsBack||d.action==='back'){feedbackSuccess=false;const p=navigation.pop();if(p){restorePage(p);return;}view=view==='settings'||view==='notificationUnavailable'?'home':settingsViews.includes(view)?'settings':'home';render();screen.scrollTop=0;return;}
const route=d.homeProducts||d.newest||d.homeAll||d.view||d.discount||d.campaignGroup||d.brand||d.offer||d.type||d.nativeSearch;
const tabSwitch=d.view&&['home','brands','campaigns','favorites'].includes(d.view);
const previous=route&&!tabSwitch?capturePage():{y:screen.scrollTop};
if(route){if(tabSwitch)navigation.length=0;else navigation.push(previous);}
if(d.view){if(d.view==='personal'){nameSaved=false;profileNameDraft=settingsName;profileMessage='';profileError='';}if(d.view==='home')categoryScroll=0;if(d.view==='filter')returnView=view;view=d.view;query='';type='Tümü';if(view==='notifications')void refreshPushPermission();}
else if(d.newest){type='Tümü';query='';view='newest';}
else if(d.homeAll||d.homeProducts){
 type='Tümü';query='';view='campaigns';
}
else if(d.discount){discountThreshold=d.discount;type='Tümü';query='';view=d.discount==='all'?'campaigns':'discount';}
else if(d.campaignBrand){campaignBrand=d.campaignBrand;view='campaigns';}
else if(d.campaignGroup){campaignOrigin=['favorites','category','newest',...marketplaceViews,'discount'].includes(view)?view:'campaigns';campaignGroup=d.campaignGroup;view='campaignGroup';}
else if(d.nativeSearch){const input=root.querySelector('#ps-native-query');if(input){navigation.pop();input.focus();return;}view='campaigns';query='';}
else if(d.brand){brand=d.brand;type='Tümü';query='';view='brand';}
else if(d.offer){const target=offers.find(o=>o.id===d.offer&&!expired(o));
 if(!target){view='notificationUnavailable';render();screen.scrollTop=0;return;}
 returnView=view;current=target;view='detail';codeSheetOpen=false;codeCopied=false;}
else if(d.closeCopy){closeCopySheet();return;}
else if(d.type){categoryScroll=root.querySelector('.ps-rounds')?.scrollLeft||0;selectedCategories=[d.type];type='Tümü';query='';view='category';}
else if(d.like){if(!toggleFavorite(d.like))return;}
else if(d.action==='apply'){view=returnView;}
else if(d.action==='reset'){type='Tümü';query='';view=returnView;}
render();if(route)screen.scrollTop=0;else screen.scrollTop=previous.y;
if(d.homeProducts){
 root.querySelector('[data-filter-open="products"]')?.focus({preventScroll:true});
 openCampaignFilters('products');
}
const categoryStrip=root.querySelector('.ps-rounds');if(categoryStrip)categoryStrip.scrollLeft=categoryScroll;if(d.type){const rail=root.querySelector('.ps-categorytabs'),active=rail?.querySelector('[aria-pressed="true"]');if(rail&&active)rail.scrollLeft=Math.max(0,active.offsetLeft-rail.offsetLeft-parseFloat(getComputedStyle(rail).paddingInlineStart));}
});
function refreshFocusedSearch(){
 const input=document.activeElement;
 if(!input||!screen.contains(input))return false;
 const selectors={'ps-favorites-query':'#ps-favorites-results','ps-native-query':'#ps-native-results','ps-search':'#ps-brand-results'};
 if(!selectors[input.id]||!screen.querySelector(selectors[input.id]))return false;
 input.dispatchEvent(new Event('input',{bubbles:true}));
 return true;
}
root.addEventListener('input',e=>{if(e.target.id==='ps-favorites-query'){favoriteQuery=e.target.value;const results=root.querySelector('#ps-favorites-results');if(results)results.innerHTML=favoritesContent();if(typeof lucide!=='undefined')lucide.createIcons();return;}if(e.target.id==='ps-native-query'&&['campaigns','category',...marketplaceViews,'newest','discount'].includes(view)){query=e.target.value;const results=root.querySelector('#ps-native-results');if(results)results.innerHTML=campaignFilterResults();syncArtworkFrames();return;}if(e.target.id==='ps-native-query'){query=e.target.value;const results=root.querySelector('#ps-native-results');results.className=query.trim()?'':'ps-nativegrid';results.innerHTML=query.trim()?searchResults():nativeGroups(matchingBrands().filter(n=>campaignBrand==='Tümü'||campaignBrand===n),offers);const filters=root.querySelector('.ps-nativefilters');if(filters)filters.hidden=!!query.trim();syncArtworkFrames();return;}if(e.target.id==='ps-search'){query=e.target.value;const discoveryEl=root.querySelector('#ps-discovery');if(discoveryEl){discoveryEl.innerHTML=discovery();const categories=root.querySelector('.ps-rounds');if(categories)categories.hidden=!!query.trim();}else if(view==='brands'){const content=root.querySelector('#ps-brand-results');if(content)content.innerHTML=brandContent();}syncArtworkFrames();if(typeof lucide!=='undefined')lucide.createIcons();}});

let codeDrag=null;
function codeSliderTravel(thumb){
 return Math.max(1,thumb.parentElement.clientWidth-2*thumb.offsetLeft-thumb.offsetWidth);
}
function moveCodeThumb(thumb,distance){
 thumb.style.transform=`translate3d(${distance}px,0,0)`;
}
function finishCodeDrag(distance=0){
 if(!codeDrag)return;
 const {thumb,id,frame,started}=codeDrag;
 codeDrag=null;
 if(frame!==null)cancelAnimationFrame(frame);
 if(thumb.hasPointerCapture(id))thumb.releasePointerCapture(id);
 if(!thumb.isConnected)return;
 if(started||distance)thumb.classList.add('ps-code-settling');
 moveCodeThumb(thumb,distance);
}
root.addEventListener('pointerdown',e=>{
 if(codeDrag)return;
 const thumb=e.target.closest('.ps-code-thumb');
 if(!thumb||!e.isPrimary||e.button!==0||revealBusy)return;
 const bounds=thumb.getBoundingClientRect();
 const x=e.clientX-bounds.left-bounds.width/2,y=e.clientY-bounds.top-bounds.height/2;
 if(Math.hypot(x,y)>bounds.width/2)return;
 e.preventDefault();
 thumb.classList.remove('ps-code-settling');
 moveCodeThumb(thumb,0);
 codeDrag={thumb,id:e.pointerId,x:e.clientX,y:e.clientY,started:false,travel:codeSliderTravel(thumb),distance:0,frame:null};
 thumb.setPointerCapture(e.pointerId);
});
root.addEventListener('dragstart',e=>{if(e.target.closest('.ps-code-thumb'))e.preventDefault();});
root.addEventListener('pointermove',e=>{
 const drag=codeDrag;
 if(!drag||e.pointerId!==drag.id)return;
 const dx=e.clientX-drag.x,dy=Math.abs(e.clientY-drag.y);
 if(!drag.started){
  if(Math.hypot(dx,dy)<6)return;
  if(dx<=dy){finishCodeDrag();return;}
  drag.started=true;
 }
 drag.distance=Math.min(Math.max(0,dx),drag.travel);
 if(drag.frame!==null)return;
 drag.frame=requestAnimationFrame(()=>{
  drag.frame=null;
  if(drag.thumb.isConnected)moveCodeThumb(drag.thumb,drag.distance);
 });
});
root.addEventListener('pointerup',e=>{
 const drag=codeDrag;
 if(!drag||e.pointerId!==drag.id)return;
 const threshold=drag.travel*.85,dx=e.clientX-drag.x;
 const completed=drag.thumb.isConnected&&dx>=threshold&&dx>Math.abs(e.clientY-drag.y);
 finishCodeDrag(completed?drag.travel:0);
 if(completed)void revealCode();
});
for(const type of ['pointercancel','lostpointercapture']){
 root.addEventListener(type,e=>{if(e.pointerId===codeDrag?.id)finishCodeDrag();});
}
let copyDrag=null,copySuppressClickUntil=0;
function closeCopySheet(){
 copyDrag=null;
 couponRequest=null;
 revealBusy=false;codeSheetOpen=false;codeCopied=false;couponError='';
 if(current)current.code='';
 const rows=deferredCampaignRows;
 deferredCampaignRows=null;
 if(!rows||!applyCampaignRows(rows))syncCouponPanel();
}
root.addEventListener('keydown',e=>{
 if(!codeSheetOpen||e.key!=='Escape')return;
 e.preventDefault();
 closeCopySheet();
});
function copySheetDismissal(dy,elapsed,height){return dy>=Math.min(80,height*.25)||(dy>24&&dy/Math.max(elapsed,1)>.6);}
root.addEventListener('click',e=>{if(Date.now()<copySuppressClickUntil&&e.target.closest('.ps-copydialog')){e.preventDefault();e.stopImmediatePropagation();return;}},true);
root.addEventListener('pointerdown',e=>{if(!codeSheetOpen||e.button!==0)return;const sheet=e.target.closest('.ps-copyhandle')?.closest('.ps-copydialog');if(!sheet)return;copyDrag={id:e.pointerId,x:e.clientX,y:e.clientY,time:Date.now(),sheet,dy:0};e.target.setPointerCapture?.(e.pointerId);});
root.addEventListener('pointermove',e=>{if(!copyDrag||e.pointerId!==copyDrag.id)return;const dy=Math.max(0,e.clientY-copyDrag.y);if(Math.abs(e.clientX-copyDrag.x)>dy+12)return;copyDrag.dy=dy;if(dy>6){copyDrag.sheet.classList.add('ps-copydragging');copyDrag.sheet.style.transform=`translateY(${dy}px)`;const overlay=copyDrag.sheet.closest('.ps-copyoverlay');overlay.style.backgroundColor=`rgba(0,0,0,${Math.max(.1,.4-dy/900)})`;if(e.cancelable)e.preventDefault();}},{passive:false});
root.addEventListener('pointerup',e=>{if(!copyDrag||e.pointerId!==copyDrag.id)return;const d=copyDrag;copyDrag=null;if(d.dy>6)copySuppressClickUntil=Date.now()+350;if(copySheetDismissal(d.dy,Date.now()-d.time,d.sheet.offsetHeight)){closeCopySheet();return;}d.sheet.classList.remove('ps-copydragging');d.sheet.style.transform='';d.sheet.closest('.ps-copyoverlay').style.backgroundColor='';});
root.addEventListener('pointercancel',()=>{if(!copyDrag)return;copyDrag.sheet.classList.remove('ps-copydragging');copyDrag.sheet.style.transform='';copyDrag.sheet.closest('.ps-copyoverlay').style.backgroundColor='';copyDrag=null;});
// The timer checks time boundaries only. Sorting and marketplace URL parsing
// belong to rendering and are unnecessary on each tick.
function timedMembership(){
 const now=Date.now(),seconds=Math.floor(now/1000);
 let flags='';
 for(const o of offers){
  if(o.expires>0&&o.expires<=seconds){flags+='x';continue;}
  const recent=o.publishedAt>0&&o.publishedAt<=seconds&&o.publishedAt>=seconds-newestWindow;
  flags+=String((isLastDay(o,now)?1:0)+(recent?2:0));
 }
 return flags;
}
let lastDayMembership=timedMembership();
function refreshTimedCampaigns(){
 if(document.hidden||!loaded||codeSheetOpen||(window.primeShareMode&&view==='home'))return;
 const scope=view==='campaignGroup'?campaignOrigin:view;
 const timeSensitiveList=['brands','brand','campaigns','discount','favorites','inbox'].includes(scope);
 if(view==='detail'&&current&&expired(current)){
  current=null;view='notificationUnavailable';render();screen.scrollTop=0;return;
 }
 if(!(['home','category','newest'].includes(scope)||isMarketplace(scope)||timeSensitiveList))return;
 const membership=timedMembership();
 if(membership===lastDayMembership)return;
 lastDayMembership=membership;
 if(!refreshFocusedSearch())restorePage(capturePage());
}
const lastDayRefresh=setInterval(()=>{
 if(!root.isConnected){clearInterval(lastDayRefresh);return;}
 refreshTimedCampaigns();
},1000);
root.addEventListener('scroll',e=>{
 const rail=e.target;if(!rail.classList?.contains('ps-nativerail'))return;
 const count=rail.parentElement.querySelector('[data-slide-total]');
 if(!count)return;
 const total=Number(count.dataset.slideTotal),i=Math.max(0,Math.min(total-1,Math.round(rail.scrollLeft/Math.max(1,rail.clientWidth))));
 if(count.textContent===(i+1)+'/'+total)return;
 count.textContent=(i+1)+'/'+total;count.setAttribute('aria-label',(i+1)+'. kampanya, toplam '+total);
 rail.parentElement.querySelectorAll('.ps-nativedots span').forEach((dot,n)=>dot.classList.toggle('current',n===i));
},true);
root.addEventListener('keydown',e=>{const rail=e.target.closest('.ps-nativerail');if(!codeSheetOpen&&rail&&e.target===rail&&['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();rail.scrollBy({left:(e.key==='ArrowRight'?1:-1)*rail.clientWidth,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return;}if(!codeSheetOpen)return;if(e.key==='Escape'){e.preventDefault();closeCopySheet();return;}if(e.key==='Tab'){const all=[...screen.querySelectorAll('.ps-copydialog button:not([hidden]):not(:disabled),.ps-copydialog a[href]')];const first=all[0],last=all[all.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}});
function failCampaignImage(img,reason){
 const frame=img.closest('.ps-artwork-frame');
 if(frame&&img.dataset.secondary){
  const next=img.dataset.secondary;
  delete img.dataset.secondary;img.dataset.main='1';img.src=next;return;
 }
 if(frame){frame.dataset.artworkState=reason;img.hidden=true;return;}
 // Non-campaign image failures remain inside their own thumbnail/button.
 img.hidden=true;const parent=img.parentElement;if(!parent||parent.querySelector('.ps-imageerror'))return;
 const fallback=document.createElement('span');fallback.className='ps-imageerror';fallback.setAttribute('role','img');fallback.setAttribute('aria-label',img.alt);fallback.textContent=img.alt;parent.style.position='relative';parent.append(fallback);
}
function inspectCampaignImage(img){
 const slot=img.dataset.validateArtwork;if(!slot)return;
 const w=img.naturalWidth,h=img.naturalHeight;
 const main=img.dataset.main==='1'&&((slot==='square'&&w===h&&w>=768)||(slot==='detail'&&w*2===h*3&&w>=1200));
 if(!main&&!artworkContract.dimensionsValid(slot,w,h)){failCampaignImage(img,'invalid');return;}
 const frame=img.closest('.ps-artwork-frame');if(frame)frame.dataset.artworkState='valid';
}
// Shared search results live next to #ps-screen, not inside it.
root.addEventListener('load',e=>{if(e.target.tagName==='IMG')inspectCampaignImage(e.target);},true);
root.addEventListener('error',e=>{if(e.target.tagName==='IMG')failCampaignImage(e.target,'unavailable');},true);
// Optional product analytics. Only an explicit opt-in permits event collection.
const analyticsUUID=()=>globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
 const r=Math.floor(Math.random()*16);return(c==='x'?r:(r&3|8)).toString(16);
});
const analyticsQueueKey='lmprime-analytics-queue',analyticsDeviceKey='lmprime-analytics-device';
const analyticsConsentKey='lmprime-analytics-opt-in-v1';
let analyticsAllowed=readLocal(analyticsConsentKey,false)===true;
let analyticsVersion='', analyticsDevice='', analyticsSession='', analyticsLast=0, analyticsScreen='', analyticsScreenAt=0;
let analyticsQueue=[],analyticsSending=false,analyticsEpoch=0;
function analyticsContext(){
 if(!analyticsAllowed||!analyticsVersion||!loaded||deleteBusy)return undefined;
 if(!analyticsDevice){
  const saved=readLocal(analyticsDeviceKey,'');
  analyticsDevice=typeof saved==='string'&&/^[a-f0-9-]{36}$/i.test(saved)?saved:analyticsUUID();
  writeLocal(analyticsDeviceKey,analyticsDevice);
  const queue=readLocal(analyticsQueueKey,[]);
  if(Array.isArray(queue))analyticsQueue=queue.filter(e=>e?.created>Date.now()/1000-604800).slice(-300);
 }
 const now=Date.now();
 if(now-analyticsLast>1800000||!analyticsSession){
  analyticsSession=analyticsUUID();
  analyticsQueue.push({id:analyticsUUID(),type:'session_start',created:Math.floor(now/1000),session:analyticsSession});
  analyticsQueue=analyticsQueue.slice(-300);
  writeLocal(analyticsQueueKey,analyticsQueue);
 }
 analyticsLast=now;
 return {id:analyticsUUID(),device:analyticsDevice,session:analyticsSession,platform:'ios',version:analyticsVersion};
}
function trackAnalytics(type,id,extra={}){
 const context=analyticsContext();if(!context)return;
 analyticsQueue.push({id:context.id,type,created:Math.floor(Date.now()/1000),session:context.session,...(id?{campaign_id:id}:{}),...extra});
 analyticsQueue=analyticsQueue.slice(-300);writeLocal(analyticsQueueKey,analyticsQueue);
}
function flushAnalyticsTime(){
 if(!analyticsScreenAt||!analyticsScreen)return;
 const duration=Date.now()-analyticsScreenAt;
 if(duration>0)trackAnalytics('screen_time',null,{screen:analyticsScreen.split(':')[0],duration_ms:Math.min(duration,1800000)});
 analyticsScreenAt=0;
}
function observeAnalyticsScreen(){
 if(!analyticsAllowed||!analyticsVersion||!loaded||document.hidden||deleteBusy)return;
 const key=view+(view==='detail'&&current?':'+current.id:'');
 if(view==='scan'){flushAnalyticsTime();analyticsScreen='';analyticsScreenAt=0;return;}
 if(analyticsScreen===key){if(!analyticsScreenAt)analyticsScreenAt=Date.now();return;}
 flushAnalyticsTime();
 analyticsScreen=key;analyticsScreenAt=Date.now();
 trackAnalytics('screen_view',null,{screen:view});
 if(view==='detail'&&current)trackAnalytics('campaign_view',current.id,{screen:view});
}
async function flushAnalytics(){
 if(!analyticsAllowed||!analyticsVersion||!loaded||deleteBusy||analyticsSending||!analyticsQueue.length)return;
 analyticsQueue=analyticsQueue.filter(e=>e?.created>Date.now()/1000-604800);
 if(!analyticsQueue.length){writeLocal(analyticsQueueKey,[]);return;}
 const session=analyticsQueue[0].session,epoch=analyticsEpoch;
 const events=analyticsQueue.filter(e=>e.session===session).slice(0,40).map(({session,...event})=>event);
 analyticsSending=true;
 try{
  const response=await server('analytics/events',{device:analyticsDevice,session,platform:'ios',version:analyticsVersion,events});
  if(epoch!==analyticsEpoch||!Array.isArray(response.accepted))return;
  const accepted=new Set(response.accepted);
  analyticsQueue=analyticsQueue.filter(event=>!accepted.has(event.id));writeLocal(analyticsQueueKey,analyticsQueue);
 }catch{}finally{analyticsSending=false;}
}
function resetAnalytics(){
 analyticsEpoch++;analyticsDevice='';analyticsSession='';analyticsLast=0;analyticsScreen='';analyticsScreenAt=0;analyticsQueue=[];
 writeLocal(analyticsDeviceKey,'');writeLocal(analyticsQueueKey,[]);
}
function setAnalyticsAllowed(allow){
 const saved=writeLocal(analyticsConsentKey,allow);
 analyticsAllowed=allow&&saved;
 if(analyticsAllowed){
  observeAnalyticsScreen();
 }else{
  resetAnalytics();
  if(!saved)try{localStorage.removeItem(analyticsConsentKey);}catch{}
 }
 return saved;
}
// Discard events and identifiers left by versions that collected before consent.
if(!analyticsAllowed)resetAnalytics();
const renderWithoutAnalytics=render;
render=function(){renderWithoutAnalytics();observeAnalyticsScreen();};
document.addEventListener('visibilitychange',()=>{if(document.hidden){flushAnalyticsTime();void flushAnalytics();}else observeAnalyticsScreen();});
setInterval(()=>{if(!document.hidden){flushAnalyticsTime();observeAnalyticsScreen();void flushAnalytics();}},15000);

root.addEventListener('change',e=>{if(e.target.id==='ps-type')type=e.target.value;});start();if(!window.primeShareMode)void loadAppInfo();if(typeof ResizeObserver!=='undefined'){new ResizeObserver(syncArtworkFrames).observe(screen);}
})();

