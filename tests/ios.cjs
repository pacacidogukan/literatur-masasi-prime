const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const name of ['app.js','icons.js','index.html','style.css','artwork-contract.js','artwork.css'])assert.equal(fs.readFileSync('ios/ui/'+name,'utf8'),fs.readFileSync('ios/Prime/Resources/Web/'+name,'utf8'),'Native source and bundle differ: '+name);
assert.deepEqual(fs.readFileSync('ios/ui/outfit.woff2'),fs.readFileSync('ios/Prime/Resources/Web/outfit.woff2'),'Bundled Outfit font differs from source');
assert.equal(fs.readFileSync('ios/ui/outfit-OFL.txt','utf8'),fs.readFileSync('ios/Prime/Resources/Web/outfit-OFL.txt','utf8'),'Bundled Outfit license differs from source');
const listeners={};class El{constructor(){this.style={};this.dataset={};this.classList={contains(){return false},add(){},remove(){}};this.innerHTML='';this.scrollTop=0;this.clientHeight=800;this.isConnected=true;this.notes=[]}querySelector(s){return s==='#ps-screen'?screen:s==='.ps-slidefooter'?this:null}querySelectorAll(){return []}addEventListener(k,f){(listeners[k]??=[]).push(f)}append(x){this.notes.push(x)}setAttribute(){}focus(){}}
let timerId=0;const timers=new Map();const screen=new El,root=new El,store=new Map,requests=[];let fail=false,revealFailure=false,copyFailure=false,deleteAcknowledged=true,revealWait=null,hasSession=false;const rows=[{cardArtwork:{large:'https://example.com/portrait.png',compact:'https://example.com/compact.png',square:'https://example.com/square.png',detail:'https://example.com/detail.png',code:'https://example.com/ticket.png',lastDay:'https://example.com/lastday.png'},id:'live',name:'Solgar',offer:'%25 indirim',description:'Seçili ürünler',conditions:'Geçerli koşullar',asset:'assets/solgar.png',photo:'https://example.com/detail.png',squarePhoto:'https://example.com/square.png',verticalPhoto:'https://example.com/portrait.png',latestPhoto:'https://example.com/compact.png',channel:'https://example.com/campaign',expires:0,hasCode:1,demo:0,benefitCategories:['Ürün İndirimleri'],discountPercent:25},{id:'no-code',name:'Other',offer:'200 TL indirim',channel:'https://example.com/promo',photo:'https://example.com/photo.png',expires:0,hasCode:0,demo:0,benefitCategories:['Sepette İndirim']},{id:'demo',demo:1},{id:'expired',expires:1,demo:0}];
const box={console,URL,Intl,Date,Set,Map,JSON,ResizeObserver:class{observe(){}},setInterval:()=>1,clearInterval(){},setTimeout:(fn,delay)=>{const id=++timerId;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id),localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},document:{hidden:false,getElementById:()=>root,querySelectorAll:()=>[],createElement:()=>new El,addEventListener(){}},window:{matchMedia:()=>({matches:false}),webkit:{messageHandlers:{primeAPI:{async postMessage({path,body}){requests.push({path,body});if(fail&&path==='campaigns')throw Error('offline');if(path==='me')return {status:200,data:{authorized:false}};if(path==='access'){hasSession=true;return {status:201,data:{authorized:true}};}if(path==='campaigns')return hasSession?{status:200,data:{campaigns:rows}}:{status:401,data:{}};if(path==='reveal'){await revealWait;return {status:200,data:revealFailure?{expired:true}:{code:'SPRING26'}};}if(path==='delete-account')return {status:200,data:{ok:true,deleted:deleteAcknowledged}};if(path==='copy'&&copyFailure)throw Error('clipboard');return {status:200,data:{ok:true}};}}}}}};
store.set('lmprime-analytics-device',JSON.stringify('00000000-0000-4000-8000-000000000001'));
store.set('lmprime-analytics-queue',JSON.stringify([{id:'legacy',created:Date.now()/1000}]));
vm.createContext(box);vm.runInContext(fs.readFileSync('ios/ui/artwork-contract.js','utf8'),box);vm.runInContext(fs.readFileSync('ios/Prime/Resources/Web/icons.js','utf8'),box);let source=fs.readFileSync('ios/Prime/Resources/Web/app.js','utf8');vm.runInContext(source.replace(/^\(\(\)=>\{/,'').replace(/\}\)\(\);\s*$/,''),box);const run=s=>vm.runInContext(s,box);
(async()=>{await new Promise(r=>setImmediate(r));assert.equal(run('loaded'),true);assert.equal(run('offers.length'),2);
assert.deepEqual(requests.filter(x=>['me','campaigns','access'].includes(x.path)).map(x=>x.path),['campaigns','access','campaigns']);
// First home: consent is distinct from OS authorization. Never subscribe on dismissal or denial.
{
 const bridge=box.window.webkit.messageHandlers.primeAPI;
 const original=bridge.postMessage;
 const make=box.document.createElement;
 let prompt,permission='notDetermined',answer='denied',enables=0,syncs=0;
 bridge.postMessage=async message=>{
  if(message.path==='push/state')return {status:200,data:{permission}};
  if(message.path==='push/enable'){enables++;return {status:200,data:{permission:answer}};}
  if(message.path==='push/sync'){syncs++;return {status:200,data:{permission:answer,registered:true}};}
  return original(message);
 };
 box.document.createElement=name=>name==='dialog'?Object.assign(new El(),{showModal(){prompt=this;},remove(){prompt=null;}}):make(name);
 const offer=()=>run('offerCampaignNotifications()');
 const choose=async choice=>{
  const click=prompt.onclick;
  const event={stopPropagation(){},target:{closest(){return {dataset:{intro:choice}}}}};
  click(event);click(event);await new Promise(resolve=>setImmediate(resolve));
 };
 for(permission of ['authorized','denied']){await offer();assert(!prompt);}
 permission='notDetermined';
 run("view='detail'");await offer();assert(!prompt);
 run("view='home'");await offer();assert.match(prompt.innerHTML,/Kampanya bildirimleri/);
 assert.equal(prompt.innerHTML.match(/id="ps-intro-copy">([^<]+)/)[1],"Prime’dan kampanya ve indirim bildirimleri almak ister misin? Bildirimleri hemen aç! İstediğin zaman tercihlerini değiştirebilirsin.");
 await choose('later');await offer();assert(!prompt);assert.equal(enables,0);assert.equal(syncs,0);
 store.delete('lmprime-push-intro-v1');await offer();await choose('enable');
 assert.equal(enables,1);assert.equal(syncs,0);assert(!run('pushPreferences.enabled'));
 store.delete('lmprime-push-intro-v1');answer='authorized';await offer();await choose('enable');
 assert.equal(enables,2);assert.equal(syncs,1);assert.equal(run('pushPreferences.campaignConsent'),1);
 await offer();assert(!prompt);
 for(const key of ['lmprime-push-intro-v1','lmprime-push-v1','lmprime-push-subscribed'])store.delete(key);
 run("pushPreferences=pushDefaults;pushPermission=''");
 box.document.createElement=make;bridge.postMessage=original;
 console.log('PASS: first-home campaign consent, dismissal, denial, opt-in, double tap and existing OS decisions');
}
{
 const visible=rows.slice(0,2);
 run('applyCampaignRows('+JSON.stringify(visible)+')');
 const saved=run('offers[0]');
 run('applyCampaignRows('+JSON.stringify(visible.map(r=>({...r,lastSourceScannedAt:123})))+')');
 assert.equal(run('offers[0]'),saved);
 assert.equal(run('offers[0].raw.lastSourceScannedAt'),123);
 run('applyCampaignRows('+JSON.stringify(visible.slice(1))+')');
 assert.equal(run('campaignArt.live'),undefined);
 assert.equal(run('discountRates.live'),undefined);
 run('applyCampaignRows('+JSON.stringify(rows)+')');
}
// A publication and a last-day reminder are different receipts for one campaign.
const receipts=[{id:'first',campaign:'live',at:200,title:'Solgar',body:'test'},{id:'last',campaign:'live',at:300},{id:'gone',campaign:'missing',at:100,title:'<script>'}];
run("view='home';receiveInbox("+JSON.stringify([...receipts,receipts[0]])+")");
assert.equal(run('unreadCount()'),3);
assert.match(run('header()'),/ps-inbox-count/);
assert.match(run('settingsPage()'),/Bildirimleri Yönet/);
assert.match(run('pushPage()'),/Tüm Bildirimler/);
run("view='inbox';render()");
assert(!screen.innerHTML.includes('<script>'));
assert.equal((screen.innerHTML.match(/data-unread="true"/g)||[]).length,3);
run("openInboxItem('first')");
assert.equal(run('view'),'detail');
assert.doesNotMatch(screen.innerHTML,/Okundu olarak işaretle/);
run("restorePage(navigation.pop());openInboxItem('first');restorePage(navigation.pop())");
assert.equal(run('unreadCount()'),2);
assert.match(screen.innerHTML,/data-inbox-id="first" data-unread="false"/);
run("inboxOnly=true;render()");
assert(!screen.innerHTML.includes('data-inbox-id="first"'));
run("openInboxItem('gone')");
assert.equal(run('view'),'notificationUnavailable');
run("restorePage(navigation.pop());markInbox(null);inbox=[];receiveInbox("+JSON.stringify(receipts)+")");
assert.equal(run('unreadCount()'),0);
assert.doesNotMatch(run('header()'),/ps-inbox-count/);
run("inboxOnly=false;inbox=[];writeLocal(inboxReadKey,[]);view='home';current=null;render()");
console.log('PASS: receipt deduplication, read-on-open, persistence, filter, unavailable offers and profile counter.');
// Simulate a tap from the lock screen and a later foreground redelivery of its event.
{
 const apns=box.window.webkit.messageHandlers.primeAPI,original=apns.postMessage;
 let feedCalls=0;const consumed=[];
 let message={campaignId:'live',event:'first',receipts};
 apns.postMessage=async({path,body})=>{
  if(path==='push/pending')return {status:200,data:message};
  if(path==='push/consumed'){consumed.push(body.event);return {status:200,data:{ok:true}}}
  if(path==='campaigns'){feedCalls++;return {status:200,data:{campaigns:rows}};}
  throw Error(path);
 };
 await run('openPushCampaign()');
 assert.equal(run('view'),'detail');assert.equal(run('unreadCount()'),2);assert.equal(consumed[0],'first');
 await run('openPushCampaign()');assert.equal(run('unreadCount()'),2);
 assert.ok(feedCalls<=1,'Reuse the fresh catalogue on repeated notification opens');
 message.event='last';await run('openPushCampaign()');assert.equal(run('unreadCount()'),1);
 message={receipts};await run('openPushCampaign()');assert.equal(run('unreadCount()'),1);
 run("receiveInbox(Array.from({length:500},(_,i)=>({id:'batch'+i,campaign:'live',at:i+1})))");
 assert.equal(run("inboxPage().split('data-inbox-id=').length-1"),30);
 assert.match(run("inboxPage()"),/data-inbox-more/);
 run("markInbox(null)");assert.equal(run('unreadCount()'),0);
 apns.postMessage=original;
 run("inbox=[];writeLocal(inboxReadKey,[]);navigation.length=0;view='home';current=null;render()");
 console.log('PASS: notification tap, duplicate replay, same-campaign reminder, foreground refresh');
}
// Use the real settings actions with native permission and sync responses.
let pushFixture=null,permissionFixture='authorized';
const previousBridge=box.window.webkit.messageHandlers.primeAPI.postMessage;
box.window.webkit.messageHandlers.primeAPI.postMessage=async message=>{
 if(message.path==='push/enable'||message.path==='push/state')return {status:200,data:{permission:permissionFixture}};
 if(message.path==='push/sync'){
  requests.push(message);
  if(pushFixture)return {status:200,data:pushFixture};
  return {status:200,data:{registered:message.body.enabled,permission:'authorized'}};
 }
 return previousBridge(message);
};
run("view='notifications';render()");
assert.doesNotMatch(screen.innerHTML,/Değişiklikler otomatik kaydedilir|Bildirim almak için bir kriter seç/);
assert.match(screen.innerHTML,/Ne zaman bildirim alacağım\?/);
assert.match(screen.innerHTML,/aria-describedby="push-consent"/);
assert.match(screen.innerHTML,/kampanya ve promosyon bildirimleri almayı kabul edersin/);
assert.match(run('settingsPrivacy'),/Paylaş menüsünden kampanya arama[\s\S]*ayrı uzantı oturumlarını kapsamaz/);
assert.match(run('settingsTerms'),/bağlantıyı açmadan/);
{
 const ext=fs.readFileSync('ios/PrimeAction/PrimeAction.swift','utf8');
 assert.doesNotMatch(ext.slice(ext.indexOf('private func readInput'),ext.indexOf('private func fetchPreview')),/startFetchingMetadata/);
 assert.match(ext,/clean.query = nil[\s\S]*clean.fragment = nil/);
 assert.match(ext,/case "share\/preview": ok\(await fetchPreview/);
 assert.doesNotMatch(ext,/defaults.set\(id|UserDefaults.standard.set/);
 assert.match(ext,/nonPersistent\(\)/);
 const nativeUI=fs.readFileSync('ios/Prime/PrimeWebView.swift','utf8');
 assert.match(nativeUI,/action=write-review",[\s\S]*?await Self.destinationUnavailable\(url\)[\s\S]*?Geri Bildirim ve Öneriler/);
 const close=ext.slice(ext.indexOf('private func finish()'),ext.indexOf('private nonisolated static func thumbnail'));
 assert.match(close,/mobile\/logout[\s\S]*application\/json[\s\S]*Content-Type[\s\S]*request.httpBody[\s\S]*await self.network.data[\s\S]*self.completeClose/);
 assert.match(close,/guard !completedClose/);
 assert.match(source,/if\(approved\)\{[\s\S]*server\('share\/preview'\)/);
}
assert.match(run('settingsPrivacy'),/Apple Vision[\s\S]*APNs[\s\S]*teslim kayıtları silinir/);
await run("pushAction('enabled')");
await run('pushSync');
assert.equal(run('pushPreferences.categories.length'),12);
assert.equal(run('pushPreferences.products.length'),3);
assert(run('!pushPreferences.newBrand&&pushPreferences.rate'));
assert.equal(requests.at(-1).body.newBrand,false);
assert.equal(run('pushPreferences.campaignConsent'),1);
assert(!('campaignConsent' in requests.at(-1).body));
assert.doesNotMatch(screen.innerHTML,/Yeni marka kampanyaları|Hangi ürünler için/);
assert.match(screen.innerHTML,/Kampanya kategorileri[\s\S]*Ürün kategorileri[\s\S]*%50 ve üzeri/);
pushFixture={pending:true};
await run("syncPushPreferences()");
assert.equal(run("pushMessage"),'');
assert.equal(timers.get(run('pushRetryTimer')).delay,5000);
pushFixture={unavailable:true};
{const timer=run('pushRetryTimer');const callback=timers.get(timer).fn;timers.delete(timer);callback();}
await run("pushSync");
assert.equal(timers.get(run('pushRetryTimer')).delay,20000);
pushFixture=null;
{const timer=run('pushRetryTimer');const callback=timers.get(timer).fn;timers.delete(timer);callback();}
await run("pushSync");
assert.equal(run("pushMessage"),'');
assert.equal(run("pushRetryTimer"),null);
assert.equal(run("pushFailures"),0);
// After the bounded retry budget is exhausted, reconnect must resume a pending registration.
pushFixture={pending:true};
for(let i=0;i<4;i++)await run('syncPushPreferences()');
assert.equal(run("pushRetryTimer"),null);
assert.equal(run("pushMessage"),'');
pushFixture=null;
const syncCount=requests.filter(m=>m.path==='push/sync').length;
run('resumePushOnline()');
await run('pushSync');
assert.equal(requests.filter(m=>m.path==='push/sync').length,syncCount+1);
assert.equal(run('pushFailures'),0);
const savedPreferences=run('JSON.stringify(pushPreferences)');
permissionFixture='notDetermined';
await run('refreshPushPermission()');
assert.match(screen.innerHTML,/data-push="authorize"/);
assert.doesNotMatch(screen.innerHTML,/data-push="retry"/);
permissionFixture='denied';
await run("pushAction('authorize')");
assert.match(screen.innerHTML,/data-push="settings"/);
permissionFixture='notDetermined';
await run('refreshPushPermission()');
permissionFixture='authorized';
await run("pushAction('authorize')");
assert.equal(run('JSON.stringify(pushPreferences)'),savedPreferences);
assert.doesNotMatch(screen.innerHTML,/data-push="authorize"|data-push="settings"/);
assert.equal(requests.at(-1).body.enabled,true);
for(const [fixture,failed] of [[{pending:true},false],[{unavailable:true},true],[{pending:true},false],[null,false]]){
 pushFixture=fixture;
 await run("pushAction('retry')");
 run('render()');
 assert.equal(screen.innerHTML.includes('data-push="retry"'),failed);
 assert.equal(screen.innerHTML.includes('Bildirim ayarları güncellenemedi.'),failed);
 assert.doesNotMatch(screen.innerHTML,/kaydı bekleniyor/);
}
assert.equal(requests.at(-1).body.productScope,'selected');
for(const id of ['supplements','care','sports'])await run("pushAction('products:"+id+"')");
await run('pushSync');
assert.equal(run('pushPreferences.products.length'),0);
assert.match(screen.innerHTML,/0\/3/);
await run("pushAction('enabled')");
await run('pushSync');
assert.deepEqual(JSON.parse(store.get('lmprime-push-v1')),{enabled:false,newBrand:false,rate:false,categories:[],products:[],productScope:'selected'});
await run("pushAction('enabled')");
await run('pushSync');
assert.equal(run('pushPreferences.products.length'),3);
assert.equal(run('pushPreferences.categories.length'),12);
await run("pushAction('enabled')");
await run('pushSync');
run("view='home';render()");
box.window.webkit.messageHandlers.primeAPI.postMessage=previousBridge;
console.log('PASS: master push defaults, explicit empty product scope, opt-out, and reset on re-enable.');
const warmLaunchIndex=requests.length;await run('start()');
assert.deepEqual(requests.slice(warmLaunchIndex).filter(x=>['me','campaigns','access'].includes(x.path)).map(x=>x.path),['campaigns']);
const {lastDay:unusedLastDay,code:unusedCode,...coreArtwork}=rows[0].cardArtwork;
run('hydrate('+JSON.stringify([{...rows[0],hasCode:0,cardArtwork:coreArtwork}])+')');
assert.equal(run('offers[0].artworkReady'),true,'Optional banners must not hide an approved campaign');
run('hydrate('+JSON.stringify(rows)+')');
assert.equal(run('campaignRefreshInterval'),15000);
// Exercise the real timer callbacks against a virtual clock and visible rails.
const realDate=box.Date,realSetTimeout=box.setTimeout,originalQuery=root.querySelector.bind(root);let clock=Date.now();const moves=[];
box.Date=class extends Date{static now(){return clock}};
box.setTimeout=(fn,delay)=>{const id=++timerId;timers.set(id,{fn,delay,due:clock+delay});return id;};
const makeRail=kind=>({children:[{dataset:{cardBrand:'A'}},{dataset:{cardBrand:'B'}}],clientWidth:360,scrollLeft:0,getBoundingClientRect:()=>({top:10,bottom:130}),scrollTo:point=>moves.push({kind,...point})});const codeRail=makeRail('code'),lastRail=makeRail('lastDay');
root.querySelector=selector=>selector==='.ps-coderail'?codeRail:selector==='.ps-lastdayrail'?lastRail:originalQuery(selector);screen.getBoundingClientRect=()=>({top:0,bottom:800});
const tick=ms=>{clock+=ms;for(const [id,timer] of [...timers])if(timer.due<=clock){timers.delete(id);timer.fn();}};
run('resetBannerTimers()');tick(6999);assert.equal(moves.length,0);tick(1);assert.deepEqual(moves.map(m=>m.kind),['code']);tick(3500);assert.deepEqual(moves.map(m=>m.kind),['code','lastDay'],'Last Day starts half a period later');tick(1000);
box.bannerTouch={target:{closest:()=>({classList:{contains:()=>false}})}};run('pauseCardMotion(bannerTouch)');tick(6000);assert.deepEqual(moves.map(m=>m.kind),['code','lastDay','lastDay'],'Only touched rail restarts; the other keeps its deadline');tick(999);assert.equal(moves.length,3);tick(1);assert.equal(moves.at(-1).kind,'code','Code advances exactly seven seconds after its touch');box.document.hidden=true;tick(7000);assert.equal(moves.length,4,'Background pages stay still');box.document.hidden=false;box.Date=realDate;box.setTimeout=realSetTimeout;root.querySelector=originalQuery;run('resetBannerTimers()');
// Home section links must open complete lists and preserve the return page.
const clickRoute=dataset=>{for(const handler of listeners.click||[])handler({target:{closest:selector=>selector==='button'?{dataset}:null}});};
assert.match(run('discovery()'),/Marka Kampanyaları/);
assert.match(run('codeFeature(offers)'),/Kampanya kodlu tüm fırsatları gör/);
run("view='home';query='previous search';navigation.length=0;render()");screen.scrollTop=175;
clickRoute({homeAll:'1'});
assert.equal(run('view'),'campaigns');assert.equal(run('campaignBrand'),'Tümü');assert.equal(run('query'),'');
assert.match(screen.innerHTML,/data-offer-id="live"/);assert.match(screen.innerHTML,/data-offer-id="no-code"/);
clickRoute({action:'back'});assert.equal(run('view'),'home');assert.equal(run('query'),'previous search');assert.equal(screen.scrollTop,175);
run("query='';campaignBrand='Tümü';render()");
clickRoute({type:'Kampanya Kodu'});assert.equal(run('view'),'category');assert.deepEqual(Array.from(run('selectedCategories')),['Kampanya Kodu']);
assert.match(screen.innerHTML,/data-offer-id="live"/);assert.doesNotMatch(screen.innerHTML,/data-offer-id="no-code"/);
clickRoute({action:'back'});assert.equal(run('view'),'home');
// The Trendyol lane accepts only reviewed authorized-seller campaigns.
const trendyolFixture={...rows[0],id:'trendyol-reviewed',name:'Fixture',channel:'Trendyol · Yetkili Satıcı',campaignPage:'https://www.trendyol.com/sr?mid=1416'};
run('hydrate('+JSON.stringify([...rows,trendyolFixture,
 {...trendyolFixture,id:'trendyol-outside',campaignPage:'https://example.com'},
 {...trendyolFixture,id:'trendyol-unknown-seller',channel:'https://www.trendyol.com'},
 {...trendyolFixture,id:'trendyol-unreviewed',cardArtwork:undefined},
 {...trendyolFixture,id:'trendyol-expired',expires:1}
])+');render()');
const lane=run('trendyolFeature(offers)');
assert.match(lane,/Hepsini Gör/);
assert.match(lane,/data-artwork-slot="lastDay"/);
assert.doesNotMatch(lane,/ps-trendyol-lockup|trendyol-authorized-seller.svg/);
const sampleSource='https://prime-campaign-editor.pacacidogukan.chatgpt.site/assets/creative-r2-0a01fd81fbae0b9829f5c29de805bb0ee082172c2919e3d14361e7ad1901e36a-v1.webp';
run('lastDayArt["trendyol-reviewed"]='+JSON.stringify(sampleSource));
assert.doesNotMatch(run('trendyolFeature(offers)'),/data-validate-artwork="lastDay"/);
assert.match(run('trendyolFeature(offers)'),/data-artwork-state="unavailable".*ps-offercopy/);
assert.match(run('trendyolFeature(offers)'),/Fixture · %25 indirim/);
run('lastDayArt["trendyol-reviewed"]="https://example.com/revised.png"');
assert(run('trendyolFeature(offers)').includes('https://example.com/revised.png'));

assert.deepEqual(Array.from(run('trendyolOffers().map(o=>o.id)')),['trendyol-reviewed']);
run('hydrate('+JSON.stringify([
 {...trendyolFixture,id:'sovital-first',name:'SOVITAL'},
 {...trendyolFixture,id:'sovital-second',name:'Sovital'},
])+')');
run("view='trendyol';query='';selectedCategories=[];filterGroup='brands';filterDraft=emptyCampaignFilters()");
const marketplaceSquares=run("campaignFilterResults('trendyol')");
assert.match(marketplaceSquares,/1\/2<\/span>/);
assert.doesNotMatch(marketplaceSquares,/ps-nativedots/);
assert.match(run("nativeGroups(['SOVITAL'],offers,trendyolBrandKey)"),/ps-nativedots/);
const slideCounter={dataset:{slideTotal:'2'},setAttribute(name,value){this[name]=value;}};
const squareRail={classList:{contains:name=>name==='ps-nativerail'},scrollLeft:320,clientWidth:320,parentElement:{querySelector:()=>slideCounter,querySelectorAll:()=>[]}};
for(const onScroll of listeners.scroll)onScroll({target:squareRail});
assert.equal(slideCounter.textContent,'2/2');
assert.equal(slideCounter['aria-label'],'2. kampanya, toplam 2');
const brandSheet=run('campaignFilterSheetHTML()');
assert.equal((brandSheet.match(/data-filter-group="brands"/g)||[]).length,1);
run("campaignFilters.brands=['SOVITAL']");
assert.deepEqual(Array.from(run("filteredCampaigns(campaignFilters,'trendyol').map(o=>o.id)")),['sovital-first','sovital-second']);
run("view='home';campaignFilters=emptyCampaignFilters();hydrate("+JSON.stringify([...rows,trendyolFixture])+");render()");

assert.ok(screen.innerHTML.indexOf('Marka Kampanyaları')<screen.innerHTML.indexOf('ps-trendyolfeature'));
screen.scrollTop=146;
clickRoute({view:'trendyol'});assert.equal(run('view'),'trendyol');assert.match(screen.innerHTML,/data-offer-id="trendyol-reviewed"/);assert.match(screen.innerHTML,/data-artwork-slot="square"/);
clickRoute({offer:'trendyol-reviewed'});assert.equal(run('view'),'detail');
clickRoute({action:'back'});assert.equal(run('view'),'trendyol');
clickRoute({action:'back'});assert.equal(run('view'),'home');assert.equal(screen.scrollTop,146);
run('hydrate('+JSON.stringify(rows)+')');
assert.equal(run('trendyolFeature(offers)'),'');
// All marketplace lanes share the Trendyol contract, while keeping offers isolated.
const marketRows=['amazon','hepsiburada'].flatMap(scope=>{
 const name=scope==='amazon'?'Amazon':'Hepsiburada',host=scope==='amazon'?'www.amazon.com.tr':'www.hepsiburada.com';
 const row={...trendyolFixture,id:scope+'-one',name:'SOVITAL',channel:name+' · Yetkili Satıcı',campaignPage:'https://'+host+'/offer-one',hasCode:0};
 return [row,{...row,id:scope+'-two',name:'Sovital'},{...row,id:scope+'-other',name:'Other'},{...row,id:scope+'-wrong-host',campaignPage:'https://example.com'},{...row,id:scope+'-unknown',channel:name},{...row,id:scope+'-missing-art',cardArtwork:undefined},{...row,id:scope+'-expired',expires:1}];
});
run('hydrate('+JSON.stringify([...rows,trendyolFixture,...marketRows])+');view="home";query="";render()');
assert(screen.innerHTML.indexOf('data-marketplace="trendyol"')<screen.innerHTML.indexOf('data-marketplace="hepsiburada"'));
assert.doesNotMatch(screen.innerHTML,/data-marketplace="amazon"|Amazon/);
assert.equal(run('offers.some(o=>o.id.startsWith("amazon-"))'),false);
{
 const scope='hepsiburada';
 assert.deepEqual(Array.from(run(`marketplaceOffers('${scope}').map(o=>o.id)`)),[scope+'-one',scope+'-two',scope+'-other']);
 const feature=run(`marketplaceFeature('${scope}',offers)`);assert.match(feature,/1\/2/);assert.match(feature,/2\/2/);assert.equal((feature.match(/data-offer=/g)||[]).length,2);
 clickRoute({view:scope});assert.equal(run('view'),scope);assert.match(screen.innerHTML,/data-artwork-slot="square"/);assert.match(screen.innerHTML,/data-filter-open="sort"/);assert.match(screen.innerHTML,/ps-native-query/);
 assert.match(screen.innerHTML,/1\/2<\/span>/);
 assert.doesNotMatch(screen.innerHTML,/ps-nativedots/);
 assert.match(screen.innerHTML,new RegExp('data-offer-id="'+scope+'-one"'));assert.doesNotMatch(screen.innerHTML,/trendyol-reviewed|wrong-host|missing-art/);
 run('query="sovital";render()');assert.equal((screen.innerHTML.match(/data-brand-group=/g)||[]).length,1);
 clickRoute({campaignGroup:'SOVITAL'});assert.equal(run('campaignOrigin'),scope);assert.equal((screen.innerHTML.match(/data-offer-id=/g)||[]).length,2);
 clickRoute({action:'back'});clickRoute({action:'back'});assert.equal(run('view'),'home');
}
// Marketplace filter: only the two approved platforms; OR within, AND across facets.
run('view="campaigns";campaignBrand="Tümü";query="";selectedCategories=[];campaignFilters=emptyCampaignFilters();render()');
assert.match(screen.innerHTML,/data-filter-open="platforms"[^>]*>Alışveriş Platformları/);
assert(run('filteredCampaigns().some(o=>o.id==="live")'),'No selection must retain direct-brand campaigns');
run('openCampaignFilters("platforms")');
const lastHeaderState=()=>requests.filter(r=>r.path==='ui/launch-state').at(-1).body;
assert.equal(lastHeaderState().dimOpacity,0,'The single web backdrop owns facet dimming');
const platformSheet=run('campaignFilterSheetHTML()');
assert.match(platformSheet,/Alışveriş Platformları/);assert.match(platformSheet,/ps-filterhandle/);assert.doesNotMatch(platformSheet,/ps-filterclose/);
assert.equal((platformSheet.match(/data-filter-group="platforms"/g)||[]).length,2);
assert.doesNotMatch(platformSheet,/Amazon/i);
assert.doesNotMatch(platformSheet,/id="ps-filter-brands"|data-filter-clear="platforms"/);
run('handleCampaignFilterClick({filterGroup:"platforms",filterValue:"trendyol"});handleCampaignFilterClick({filterGroup:"platforms",filterValue:"hepsiburada"})');
assert.equal(run('campaignFilters.platforms.length'),0);
run('closeCampaignFilters(true)');
assert.equal(lastHeaderState().dimOpacity,0,'Applying restores the native status-bar background');
assert.equal(run('campaignFilterCount()'),2);
assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')).sort(),['hepsiburada-one','hepsiburada-other','hepsiburada-two','trendyol-reviewed'].sort());
run('campaignFilters.brands=["SOVITAL"]');
assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['hepsiburada-one']);
run('campaignFilters.brands=[];openCampaignFilters("platforms");handleCampaignFilterClick({filterClean:"1"});closeCampaignFilters(false)');
assert.equal(run('campaignFilters.platforms.length'),2);
run('campaignFilters.rates=["10"];openCampaignFilters("platforms");handleCampaignFilterClick({filterClean:"1"});closeCampaignFilters(true)');
assert.equal(run('campaignFilters.platforms.length'),0);
assert.deepEqual(Array.from(run('campaignFilters.rates')),['10']);
run('navigation.push(capturePage());campaignFilters.platforms=[];restorePage(navigation.pop())');
assert.deepEqual(Array.from(run('campaignFilters.platforms')),[],'Back navigation must not resurrect cleared filters');
run('campaignFilters=emptyCampaignFilters();openCampaignFilters("all")');assert.match(run('campaignFilterSheetHTML()'),/ps-filterclose/);assert.doesNotMatch(run('campaignFilterSheetHTML()'),/ps-filterdialog-bottom/);assert.match(run('campaignFilterSheetHTML()'),/Kod Kullanımı/);run('closeCampaignFilters()');
run('view="settings";render()');assert.match(screen.innerHTML,/Bizi App Store’da Değerlendir/);assert.ok(screen.innerHTML.indexOf('Geri Bildirim ve Öneriler')<screen.innerHTML.indexOf('Bizi App Store’da Değerlendir'));
clickRoute({reviewApp:'1'});await new Promise(r=>setImmediate(r));assert(requests.some(r=>r.path==='open-external'&&r.body.url==='https://apps.apple.com/tr/app/id6823890365?action=write-review'));
run('view="home";query="";navigation.length=0;hydrate('+JSON.stringify(rows)+');render()');
// Newest section uses only immutable publication dates within a rolling seven days.
const publicationNow=Math.floor(Date.now()/1000);
run('hydrate('+JSON.stringify([{...rows[0],id:'recent',publishedAt:publicationNow-86400},{...rows[0],id:'boundary',publishedAt:publicationNow-7*86400},{...rows[0],id:'too-old',publishedAt:publicationNow-7*86400-1,updated:publicationNow},{...rows[0],id:'unknown'},{...rows[0],id:'future',publishedAt:publicationNow+60}])+')');
assert.deepEqual(Array.from(run('newestOffers(offers,'+publicationNow+').map(o=>o.id)')),['recent','boundary']);
assert.doesNotMatch(run('newestFeature(offers)'),/data-offer="too-old"|data-offer="unknown"|data-offer="future"/);
clickRoute({newest:'1'});assert.equal(run('view'),'newest');assert.match(screen.innerHTML,/ps-native-query/);assert.match(screen.innerHTML,/data-filter-open="sort"/);assert.match(screen.innerHTML,/data-offer-id="recent"/);assert.doesNotMatch(screen.innerHTML,/data-offer-id="too-old"/);
assert.match(screen.innerHTML,/1\/2<\/span>/);
assert.doesNotMatch(screen.innerHTML,/ps-nativedots/);
clickRoute({campaignGroup:'Solgar'});assert.equal(run('campaignOrigin'),'newest');assert.doesNotMatch(screen.innerHTML,/data-offer="too-old"/);
clickRoute({action:'back'});assert.equal(run('view'),'newest');clickRoute({action:'back'});assert.equal(run('view'),'home');
assert.equal(run('newestOffers(offers,'+(publicationNow+8*86400)+').length'),0);
assert.match(run('newestFeature([])'),/Son 7 günde yayınlanan yeni bir kampanya bulunmuyor/);
run('hydrate('+JSON.stringify(rows)+');navigation.length=0');
// Full campaign routing and shared brand directory filters.
run("view='home';query='';campaignFilters.rates=['10'];campaignFilters.sort='discount';navigation.length=0");
for(const rate of ['10','25','50']){
 clickRoute({discount:rate});assert.equal(run('view'),'discount');
 assert.match(screen.innerHTML,/ps-native-query/);assert.match(screen.innerHTML,/data-filter-open="sort"/);
 assert.equal(run('filteredCampaigns().length'),rate==='50'?0:1);
 clickRoute({filterCategory:'Kargo Avantajı'});assert.equal(run('view'),'discount');assert.equal(run('filteredCampaigns().length'),0);
 clickRoute({filterCategory:'Tümü'});assert.equal(run('filteredCampaigns().length'),rate==='50'?0:1);
 clickRoute({action:'back'});
}
clickRoute({discount:'all'});assert.equal(run('view'),'campaigns');assert.equal(run('campaignFilterCount()'),1);assert.equal(run('campaignFilters.sort'),'discount');
clickRoute({view:'brands'});assert.equal(run('selectedCategories.length'),0);assert.match(screen.innerHTML,/data-filter-open="ending"/);
run("campaignFilters.brands=['Solgar'];render()");assert.match(screen.innerHTML,/data-brand="Solgar"/);assert.doesNotMatch(screen.innerHTML,/data-brand="Other"/);
clickRoute({filterCategory:'Kargo Avantajı'});assert.equal(run('view'),'brands');assert.equal(run("filteredCampaigns(campaignFilters,'brands').length"),0);
// A filtered browse page retains its choices on detail/back, and other browse pages inherit the same session selection.
run('view="campaigns";campaignFilters=emptyCampaignFilters();selectedCategories=["Ürün İndirimleri"];campaignFilters.rates=["25"];campaignFilters.sort="discount";navigation.length=0');
clickRoute({offer:'live'});assert.equal(run('view'),'detail');
clickRoute({action:'back'});assert.equal(run('view'),'campaigns');assert.deepEqual(Array.from(run('selectedCategories')),['Ürün İndirimleri']);
assert.deepEqual(Array.from(run('campaignFilters.rates')),['25']);assert.equal(run('campaignFilters.sort'),'discount');
run('openCampaignFilters("all");handleCampaignFilterClick({filterClean:"1"});closeCampaignFilters(false)');assert.deepEqual(Array.from(run('selectedCategories')),['Ürün İndirimleri']);
run('openCampaignFilters("all");handleCampaignFilterClick({filterClean:"1"});closeCampaignFilters(true)');assert.equal(run('selectedCategories.length'),0);assert.equal(run('campaignFilterCount()'),0);
for(const dest of ['home','brands','campaigns','trendyol','hepsiburada']){
 run('selectedCategories=["Ürün İndirimleri"];campaignFilters.rates=["25"];campaignFilters.sort="discount"');
 clickRoute({view:dest});assert.deepEqual(Array.from(run('selectedCategories')),['Ürün İndirimleri']);assert.equal(run('campaignFilterCount()'),1);assert.equal(run('campaignFilters.sort'),'discount');
}
assert.equal(run('campaignDestination({source:"https://example.com/campaign?code=x"}).url'),'https://example.com/campaign?code=x');
for(const url of ['https://www.trendyol.com/sr?mid=1&promotions=123','https://www.hepsiburada.com/kampanyalar/offer-one'])assert.equal(run('campaignDestination({source:'+JSON.stringify(url)+'}).url'),url);
for(const url of ['https://example.com/?utm_source=prime','https://example.com/faq/shipping'])assert.equal(run('campaignDestination({source:'+JSON.stringify(url)+'}).url'),'https://example.com/');
assert.equal(run('campaignDestination({source:null})'),null);
assert.equal(run('campaignDestination({source:"https://example.com/",alternateSource:"https://example.com/products/item"}).url'),'https://example.com/products/item');
const productOffer={id:'new-product',source:'https://example.com/campaign',sourceReferences:{brandHome:'https://example.com/',product:'https://example.com/products/missing'}};
const productMarkup=run('campaignPageAction('+JSON.stringify(productOffer)+')');
assert.match(productMarkup,/href="https:\/\/example\.com\/products\/missing" data-home-fallback="https:\/\/example\.com\/"/);
assert.match(run('couponContent('+JSON.stringify({...productOffer,hasCode:true,code:'TEST'})+')'),/data-home-fallback="https:\/\/example\.com\/"/);
assert.doesNotMatch(run('campaignPageAction('+JSON.stringify({...productOffer,sourceReferences:{...productOffer.sourceReferences,brandHome:'https://other.example/'}})+')'),/data-home-fallback/);
assert.doesNotMatch(run('campaignPageAction({source:"https://example.com/"})'),/data-home-fallback/);
assert.equal(run('brandHomepage({brand:"Fixture",source:"https://example.com/faq/shipping"})'),'https://example.com/');
assert.equal(run('brandHomepage({brand:"Lorexa Pharma",source:"https://www.hepsiburada.com/magaza/lorexa-pharma"})'),'https://lorexapharma.com.tr/');
const storedRoute=run('Object.entries(campaignRouting).find(([,route])=>route.catalog)');
const legacyCampaign={id:storedRoute[0],title:storedRoute[1].offer,source:'https://example.com/'};
assert.equal(run('campaignDestination('+JSON.stringify(legacyCampaign)+').url'),storedRoute[1].catalog);
assert.equal(run('campaignDestination('+JSON.stringify({...legacyCampaign,title:'Changed campaign'})+').url'),'https://example.com/');
assert.match(run('campaignPageAction('+JSON.stringify(legacyCampaign)+')'),/data-home-fallback=/);
assert.doesNotMatch(run('campaignPageAction('+JSON.stringify(legacyCampaign)+')'),/ps-campaign-link-note|İlgili ürün listesi/);
assert.equal(run('campaignDestination('+JSON.stringify({...legacyCampaign,sourceReferences:{campaign:'https://example.com/products/latest'}})+').url'),'https://example.com/products/latest');
for(const [store,offer] of [
 ['https://www.trendyol.com/magaza/brand','https://www.trendyol.com/sr?prm=12&mid=34'],
 ['https://www.hepsiburada.com/magaza/brand','https://www.hepsiburada.com/kampanyalar/123-brand'],
]){
 const newCampaign={id:'new',source:store,raw:{officialPromotionPage:offer}};
 const markup=run('detailAction('+JSON.stringify(newCampaign)+')');
 assert(markup.includes('href="'+store+'"'));
 assert.match(markup,/>Satıcı sayfasına git<\/a>/);
 const fromReference={...newCampaign,source:offer,sourceReferences:{seller:store}};
 assert(run('detailAction('+JSON.stringify(fromReference)+')').includes('href="'+store+'"'));
 const withoutSeller={...newCampaign,source:offer,sourceReferences:{seller:'https://example.com/magaza/brand'}};
 assert.match(run('detailAction('+JSON.stringify(withoutSeller)+')'),/disabled>Satıcı sayfasına git/);
}
assert.match(run('detailAction({hasCode:false,source:"https://example.com/promo"})'),/href="https:\/\/example\.com\/promo"/);
assert.match(run('detailAction({hasCode:false,source:"https://example.com/"})'),/href="https:\/\/example\.com\/"/);
run('current={...offers[0],source:"https://example.com/promo",code:"TEST"};codeSheetOpen=false');
assert.match(run('detail()'),/data-reveal-code/);
assert.doesNotMatch(run('detail()'),/Kampanya sayfasına git|Satıcı sayfasına git/);
assert.match(run('detail()'),/<summary>Kaynak bilgileri<\/summary><div class="ps-sourcerows"><a href="https:\/\/example\.com\//);
run('codeSheetOpen=true');
assert.match(run('detail()'),/role="dialog" aria-modal="true" aria-label="Kampanya kodu"/);
assert.match(run('detail()'),/Kampanya sayfasına git/);
assert.match(run('detail()'),/<details class="ps-sheetsource"><summary>Kaynak bilgileri<\/summary>/);
run('current.source="https://example.com/";current.alternateSource=""');
assert.match(run('detail()'),/Kaynak bilgileri/);
assert.match(run('detail()'),/Kampanya sayfasına git/);
assert.match(run('detailSource({brand:"Fixture",source:""})'),/Kaynak bilgileri/);
for(const markup of [run('detail()'),run('detailSource({brand:"Fixture",source:""})')]) {
 assert.match(markup,/<div>Kampanya koşulları değişebilir\.<\/div><div>Görseller referans ve bilgilendirme amacıyla sunulmaktadır\.<\/div><\/div><\/details>/);
 assert.equal((markup.match(/Görseller referans ve bilgilendirme amacıyla sunulmaktadır\./g)||[]).length,1);
}
assert.match(run('settingsTerms'),/Markalar, Kampanya İçerikleri ve Görsel Kullanımı/);
assert.match(run('settingsTerms'),/Prime destek kanalı üzerinden iletebilir/);
for(const [dates,expected] of [
 [{lastSourceVerifiedAt:1733061600},['2024-12-01T14:00:00.000Z']],
 [{lastSourceScannedAt:1733061600,lastSourceVerifiedAt:1733061600,publishedAt:1733061600},['2024-12-01T14:00:00.000Z']],
 [{lastSourceScannedAt:1733148000,lastSourceVerifiedAt:1733148060,publishedAt:1733061600},['2024-12-02T14:00:00.000Z']],
 [{publishedAt:1733061600,lastSourceVerifiedAt:Date.now()},['2024-12-01T14:00:00.000Z']],
 [{},[]]
]){
 const source=run('detailSource('+JSON.stringify({brand:'Fixture',raw:dates})+')');
 assert.equal((source.match(/Son güncelleme:/g)||[]).length,1);
 assert.doesNotMatch(source,/Son doğrulama|İlk yayın kaydı/);
 assert.deepEqual([...source.matchAll(/<time datetime="([^"]+)">/g)].map(match=>match[1]),expected);
 if(expected.length)assert.match(source,/[12] Aralık 2024, 17\.00/);
 if(!expected.length)assert.match(source,/Son güncelleme: Tarih kaydı bulunamadı/);
}

run('codeSheetOpen=false;current=null');
const sourceOffer={brand:'Lorexa Pharma',source:'https://www.hepsiburada.com/kampanyalar/promo',raw:{channel:'Hepsiburada · Resmi Satıcı'},sourceReferences:{product:'https://www.hepsiburada.com/product',seller:'https://www.hepsiburada.com/magaza/lorexa'}};
const sourceMarkup=run('detailSource('+JSON.stringify(sourceOffer)+')');
assert.equal((sourceMarkup.match(/<a /g)||[]).length,3);
assert.match(sourceMarkup,/Hepsiburada’da Resmi Satıcı/);
for(const [market,role] of [['Trendyol','Yetkili Satıcı'],['Hepsiburada','Resmi Satıcı']]){
 const card={...sourceOffer,id:'tracked-seller',title:'Teklif',source:`https://www.${market.toLowerCase()}.com/magaza/example`,raw:{channel:market+' · '+role},artworkReady:true};
 const legacyDetail='https://example.com/creative-r2-0b6dae443369207bc6642f4ea9ed9712d80829f8168035e358a27941dbe89fde-v1.webp';
 run('current='+JSON.stringify(card)+';campaignArt[current.id]={detail:'+JSON.stringify(legacyDetail)+'}');
 const markup=run('detail()');
 const pills=markup.match(/<div class="ps-sheetpills">(.*?)<\/div>/)[1];
 assert.equal((pills.match(/class="ps-detail-pill"/g)||[]).length,3);
 assert(pills.endsWith(market+'’da '+role+'</span>'));
 assert.doesNotMatch(markup,/data-validate-artwork="detail"/);
 run('campaignArt[current.id].detail="https://example.com/revised.webp"');
 assert.match(run('detail()'),/data-validate-artwork="detail"/);
 run('current.sourceReferences.detailArtworkStandard="prime-seller-text-v1"');
 assert.doesNotMatch(run('detail()'),/data-validate-artwork="detail"/);
 run('current.raw.channel="Unverified"');
 assert.equal((run('detail()').match(/class="ps-detail-pill"/g)||[]).length,2);
}
assert.doesNotMatch(run('detailSource('+JSON.stringify({...sourceOffer,sourceReferences:{seller:'https://example.org/magaza/fake'}})+')'),/Resmi Satıcı|example\.org/);
run('hydrate('+JSON.stringify(rows)+');campaignFilters=emptyCampaignFilters();selectedCategories=[];view="home";query="";navigation.length=0');
// The native frame reserves each exact ratio with an in-flow replaced element, even before images load.
for(const [slot,size] of Object.entries(run('artworkContract.slots'))){
 const markup=run('campaignImage(offers[0],'+JSON.stringify(slot)+')');
 assert.match(markup,new RegExp('class="ps-artwork-spacer" width="'+size.width+'" height="'+size.height+'"'));
}
// Route the dataset extracted from actual row markup, so metadata cannot shadow offer navigation.
for(const page of ['home','brands','campaigns']){
 run("view="+JSON.stringify(page)+";query='Solgar';navigation.length=0;render()");screen.scrollTop=90;
 const html=run('searchResults()');const tag=html.match(/<button[^>]+data-offer="live"[^>]*>/)[0];
 const dataset=Object.fromEntries([...tag.matchAll(/data-([a-z-]+)="([^"]*)"/g)].map(([,key,value])=>[key.replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),value]));
 assert.equal(dataset.brand,undefined,'Campaign row must not carry a conflicting brand route');
 clickRoute(dataset);assert.equal(run('view'),'detail');assert.equal(run('current.id'),'live');assert.match(screen.innerHTML,/Prime Ayrıcalıkları/);
 clickRoute({action:'back'});assert.equal(run('view'),page);assert.equal(run('query'),'Solgar');assert.equal(screen.scrollTop,90);
}
run("view='home';query='';navigation.length=0;render()");
const prior=run('capturePage()');assert.equal(prior.view,'home');run("current=offers[1];view='detail';restorePage(capturePage())");assert.match(screen.innerHTML,/Kampanya sayfasına git/);assert.equal(screen.style.overflowY,'hidden');run("view='home';render()");assert.equal(screen.style.overflowY,'auto');const railHtml=run("codeFeature(Array.from({length:37},(_,i)=>({...offers[0],id:'coupon-'+i,brand:'Brand '+i})))");assert.equal((railHtml.match(/data-offer=/g)||[]).length,37);assert.equal((railHtml.match(/ps-nativecount ps-codecount/g)||[]).length,37);assert.match(railHtml,/>1\/37<\/span>/);assert.match(railHtml,/>37\/37<\/span>/);assert.doesNotMatch(railHtml,/ps-codedots|data-code-slide/);assert.match(run('codeFeature([offers[0]])'),/>1\/1<\/span>/);assert.equal(run('codeFeature([offers[1]])'),'');const lastDayHtml=run("lastDayFeature([{...offers[0],expires:Math.floor(Date.now()/1000)+3600},{...offers[1],expires:Math.floor(Date.now()/1000)+7200}])");assert.match(lastDayHtml,/>1\/2<\/span>/);assert.match(lastDayHtml,/>2\/2<\/span>/);assert.doesNotMatch(lastDayHtml,/ps-codedots|ps-lastdaydots/);assert.equal(run('lastDayFeature(offers)'), '');const previousTimerIds=[...timers.keys()];run('pauseCardMotion(bannerTouch)');assert.equal(timers.size,2);assert.equal(previousTimerIds.filter(id=>!timers.has(id)).length,1,'Touch resets one timer only');assert([...timers.values()].some(t=>t.delay===7000));assert(run('cardMotionPauseUntil-Date.now()')<=7000);assert(run('cardMotionPauseUntil-Date.now()')>6900);assert.match(run('detailAction(offers[1])'),/Kampanya sayfasına git/);assert.doesNotMatch(run('detailAction(offers[1])'),/data-reveal-code|sağa kaydır/);assert.match(run('detailAction(offers[0])'),/data-reveal-code/);for(const hasCode of [0,1]){run('var giftFixture={...offers[0],hasCode:'+hasCode+",benefitCategories:['Hediyeli Alışveriş']};codeSheetOpen=false");const h=run('detailAction(giftFixture)');assert.equal(/data-reveal-code/.test(h),!!hasCode);assert.equal(/Kampanya sayfasına git/.test(h),!hasCode);}assert.doesNotMatch(run('filter()'),/Kullanım yöntemi|Kodlu|Kodsuz/);
 assert.equal(run("imagePoster(offers[0],'small')"),'https://example.com/compact.png');assert(requests.some(x=>x.path==='access'));assert(!source.includes('LUMA50-DEMO'));assert(!source.includes('fetch('));assert(!source.includes('unpkg.com'));assert(!screen.innerHTML.includes('Uygulamada kal'));
const externalBeforeReveal=requests.filter(r=>r.path==='open-external').length;
run("current=offers[0];view='detail';codeSheetOpen=false");assert(!run('detail()').includes('SPRING26'));assert(run('categoriesFor(current)').includes('Kampanya Kodu'));assert(!run('categoriesFor(offers[1])').includes('Kampanya Kodu'));await run('revealCode()');assert.equal(run('codeSheetOpen'),true);assert(run('detail()').includes('SPRING26'));assert.equal(requests.filter(r=>r.path==='copy').at(-1).body.text,'SPRING26');
assert.equal(requests.filter(r=>r.path==='open-external').length,externalBeforeReveal);
assert.match(run('detail()'),/href="https:\/\/example\.com\/campaign"[^>]+>Kampanya sayfasına git/);
assert.match(run('detail()'),/Kod kopyalandı/);assert.equal(requests.filter(r=>r.path==='ui/launch-state').at(-1).body.dimmed,true);assert(run('codeSheetOpen'));assert(!run('detail()').includes('Uygulamada kal'));assert(run('detail()').includes('ps-copyhandle'));
run("closeCopySheet()");assert.equal(requests.filter(r=>r.path==='ui/launch-state').at(-1).body.dimmed,false);await run('shareCampaign()');assert.match(run('detail()'),/Kampanyayı paylaş/);assert.equal(requests.at(-1).path,'share-campaign');assert.match(requests.at(-1).body.text,/Solgar/);assert(!JSON.stringify(requests.at(-1).body).includes('SPRING26'));const openedBeforeFailure=requests.filter(r=>r.path==='open-external').length;
copyFailure=true;await run('revealCode()');assert.equal(run('codeSheetOpen'),true);
assert.equal(requests.filter(r=>r.path==='open-external').length,openedBeforeFailure);
assert.equal(run('codeCopied'),false);copyFailure=false;await run('copyCurrentCode()');
assert.equal(run('codeCopied'),true);run('closeCopySheet()');
run("codeSheetOpen=false;current.code=''");revealFailure=true;await run('revealCode()');assert.equal(run('codeSheetOpen'),true);
assert.match(run('detail()'),/Kampanya artık kullanılamıyor/);run('closeCopySheet()');revealFailure=false;
let resolveReveal;revealWait=new Promise(resolve=>resolveReveal=resolve);
const copiesBeforeClose=requests.filter(x=>x.path==='copy').length;
const revealsBeforeWait=requests.filter(x=>x.path==='reveal').length;
const awaitingReveal=run('revealCode()');
assert.equal(run('codeSheetOpen'),false);
assert.match(run('detail()'),/aria-busy="true"/);
assert.doesNotMatch(run('detail()'),/ps-copydialog|Kampanya kodu hazırlanıyor/);
await run('revealCode()');
assert.equal(requests.filter(x=>x.path==='reveal').length,revealsBeforeWait+1);
run('closeCopySheet()');resolveReveal();await awaitingReveal;revealWait=null;
assert.equal(run('codeSheetOpen'),false);assert.equal(requests.filter(x=>x.path==='copy').length,copiesBeforeClose);
run("discountThreshold='25'");assert.equal(run('discountOffers().length'),1);run("selectedCategories=['Sepette İndirim']");assert(run('categorypage()').includes('no-code'));assert(!run('categorypage()').includes('data-offer-id="live"'));
run("favorites.add('live');persistFavorites()");assert(store.get('lmprime-favorites').includes('live'));assert(run('nativeFavorites()').includes('Solgar'));
// Favorites search must stay within saved offers and must not inherit another page's query.
run("favoriteQuery='solgar';query='Other'");assert.match(run('favoritesContent()'),/Solgar/);assert.doesNotMatch(run('favoritesContent()'),/Other/);
run("favoriteQuery='Other'");assert.match(run('favoritesContent()'),/Favorilerinde aramana uygun/);
run("favoriteQuery='seçili'");assert.match(run('favoritesContent()'),/Solgar/);
run("favoriteQuery='';query=''");
for(const page of ['brands()','nativeCampaigns()','nativeFavorites()']){const html=run(page);assert.match(html,/ps-pagesearchheader/);assert.equal((html.match(/<input/g)||[]).length,1);assert.doesNotMatch(html,/data-native-search|Profili aç/);}
assert(run('copySheetDismissal(100,400,360)'));assert(!run('copySheetDismissal(-90,100,360)'));assert(!run('copySheetDismissal(0,10,360)'));
fail=true;await run('start()');assert(screen.innerHTML.includes('Kampanyalar yüklenemedi'));assert(!screen.innerHTML.includes('Yeni ayrıcalıklar yakında'));fail=false;await run('start()');assert.equal(run('loaded'),true);assert.equal(run('loadError'),false);
run("current=offers[0];current.expires=1;codeSheetOpen=false");const before=requests.length;await run('revealCode()');assert.equal(before,requests.length);

// Storage failures must preserve the previous favorite state and show a retry error.
const originalStorageWrite=box.localStorage.setItem;
box.localStorage.setItem=()=>{throw Error('QuotaExceededError');};
assert.equal(run("toggleFavorite('no-code')"),false);
assert.equal(run("favorites.has('no-code')"),false);
assert.equal(run("toggleFavorite('live')"),false);
assert.equal(run("favorites.has('live')"),true);
assert(screen.notes.some(note=>note.textContent.includes('Favori tercihin kaydedilemedi')));
box.localStorage.setItem=originalStorageWrite;
assert.equal(run("toggleFavorite('no-code')"),true);
assert(store.get('lmprime-favorites').includes('no-code'));
assert.equal(run("toggleFavorite('no-code')"),true);
assert(!store.get('lmprime-favorites').includes('no-code'));

// Profile writes must be acknowledged before visible state changes.
const originalCreateElement=box.document.createElement;
box.document.createElement=tag=>tag==='canvas'?{getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=> 'data:image/jpeg;base64,bm9ybWFsaXplZA=='}:originalCreateElement(tag);
box.Image=class {constructor(){this.naturalWidth=1800;this.naturalHeight=900;}set src(value){this.onload();}};
box.FileReader=class {readAsDataURL(){this.result='data:image/png;base64,cGhvdG8=';this.onload();}};
run("settingsPhoto='data:image/png;base64,previous-photo';view='personal';render()");
box.localStorage.setItem=()=>{throw Error('QuotaExceededError');};
await run('saveProfilePhoto({type:"image/png",size:1024})');
assert.equal(run('settingsPhoto'),'data:image/png;base64,previous-photo');
assert.match(run('profileError'),/Fotoğraf kaydedilemedi/);
assert.equal(run('profilePhotoBusy'),false);
assert.equal(run('removeProfilePhoto()'),false);assert.equal(run('settingsPhoto'),'data:image/png;base64,previous-photo');
run('settingsName="Önceki"');assert.equal(run('saveProfileName("Yeni isim")'),false);assert.equal(run('settingsName'),'Önceki');
box.localStorage.setItem=originalStorageWrite;
await run('saveProfilePhoto({type:"image/png",size:1024})');
assert.equal(run('settingsPhoto'),'data:image/jpeg;base64,bm9ybWFsaXplZA==');
assert.match(store.get('lmprime-photo'),/bm9ybWFsaXplZA==/);
assert.equal(run('removeProfilePhoto()'),true);assert.equal(run('settingsPhoto'),null);assert.equal(store.get('lmprime-photo'),'null');
assert.equal(run('saveProfileName("  Test   Kullanıcısı  ")'),true);assert.equal(run('settingsName'),'Test Kullanıcısı');assert.equal(JSON.parse(store.get('lmprime-name')),'Test Kullanıcısı');
assert.equal(run('saveProfileName("x".repeat(61))'),false);assert.equal(run('settingsName'),'Test Kullanıcısı');
assert.equal(run('saveProfileName("<script>test</script>")'),true);assert.match(run('settingsPage()'),/&lt;script&gt;test&lt;\/script&gt;/);
assert.equal(run('saveProfileName("")'),true);assert.equal(run('profileDisplayName()'),'Misafir');
assert.match(run('header()'),/aria-label="Profili aç"/);assert.doesNotMatch(run('settingsHeader("Profil")'),/aria-label="Ara"/);
box.document.createElement=originalCreateElement;
console.log('PASS: profile name validation/escaping/persistence, normalized photos, removal, and failed storage retain visible state.');
run("appInfo={version:'1.0.1',build:'275.1',date:'25.11.2026'}");
const profileMarkup=run('settingsPage()');
assert.match(profileMarkup,/Geri Bildirim ve Öneriler/);
assert.match(profileMarkup,/İletişim/);
assert.match(profileMarkup,/Versiyon 1.0.1 \(275.1\) · 25.11.2026/);
assert.match(run('contactPage()'),/marka@literaturmasasi\.com/);
assert.match(run('contactPage()'),/UCD10yhLvpHWsSNhJYQfP45Q/);
assert.match(run('contactPage()'),/https:\/\/x\.com\/literaturmasasi/);
assert.match(run('feedbackPage()'),/Prime’da görmek istiyorum/);
box.crypto=require('node:crypto').webcrypto;
const feedbackBridge=box.window.webkit.messageHandlers.primeAPI,priorFeedbackBridge=feedbackBridge.postMessage;
const contactButtons=run('contactPage()').split('</button>').slice(0,-1);
assert.equal(contactButtons.length,8);
const openedContacts=[];
feedbackBridge.postMessage=async req=>{if(req.path!=='open-external')return priorFeedbackBridge(req);openedContacts.push(req.body.url);return {status:200,data:{ok:true}};};
for(const [i,title,glyph,url] of [[6,'Threads','threads','https://www.threads.com/@literaturmasasi'],[7,'Web Sitesi','globe','https://literaturmasasi.com/']]){
 const button=contactButtons[i];
 assert.ok(button.includes('<span>'+title+'</span>')&&!button.includes('disabled'));
 assert.ok(run('iconMarkup.'+glyph)&&button.includes(run('iconMarkup.'+glyph)));
 const contactUrl=button.match(/data-contact-url="([^"]+)"/)[1];
 assert.equal(contactUrl,url);
 clickRoute({contactUrl});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(openedContacts.splice(0),[url]);
}
feedbackBridge.postMessage=priorFeedbackBridge;
console.log('PASS: Threads and Web Sitesi contact order, icons and native link dispatch.');
let feedbackFail=true,feedbackIds=[];
feedbackBridge.postMessage=async request=>{if(request.path!=='feedback')return priorFeedbackBridge(request);feedbackIds.push(request.body.id);return feedbackFail?{status:503,data:{error:'Geçici hata'}}:{status:201,data:{ok:true,id:request.body.id}};};
const priorFeedbackView=run('view');
run("view='feedback';feedbackDraft={type:'Öneri',message:'Test önerisi',email:''}");
await run('sendFeedback()');assert.equal(run('feedbackSuccess'),false);assert.equal(run('feedbackDraft.message'),'Test önerisi');
feedbackFail=false;await run('sendFeedback()');assert.equal(run('feedbackSuccess'),true);assert.equal(run('feedbackDraft.message'),'');assert.equal(feedbackIds[0],feedbackIds[1]);assert.match(run('feedbackPage()'),/Mesajın başarıyla gönderildi/);assert.match(run('feedbackPage()'),/<form[^>]* inert>/);run('closeFeedbackDialog()');assert.equal(run('feedbackSuccess'),false);
run('feedbackSuccess=false;view='+JSON.stringify(priorFeedbackView));feedbackBridge.postMessage=priorFeedbackBridge;

assert.match(run('settingsTerms'),/https:\/\/www\.apple\.com\/legal\/internet-services\/itunes\/dev\/stdeula\//);
const viewBeforePrivacy=run('view');
run("view='privacy';analyticsVersion='1.0.1 (test)'");
assert.match(run('settingsSubpage()'),/https:\/\/literaturmasasi\.com\/prime\/gizlilik/);
assert.equal(run('analyticsAllowed'),false);
assert.equal(run('analyticsContext()'),undefined);
assert.doesNotMatch(run('settingsSubpage()'),/id="ps-analytics-consent"[^>]* checked/);
const beforeConsent=requests.length;
run("trackAnalytics('campaign_view','live')");
await run('flushAnalytics()');
assert.equal(requests.length,beforeConsent,'No analytics request before consent');
assert.equal(run("readLocal(analyticsDeviceKey,'')"),'');
assert.equal(run('setAnalyticsAllowed(true)'),true);
assert.equal(run('readLocal(analyticsConsentKey,false)'),true);
assert.match(run('settingsSubpage()'),/id="ps-analytics-consent"[^>]* checked/);
run("trackAnalytics('campaign_view','live')");
await run('flushAnalytics()');
assert(requests.slice(beforeConsent).some(x=>x.path==='analytics/events'&&x.body.events.some(event=>event.type==='campaign_view')));
// A 401 response can retry an already-built coupon request after consent changes.
const originalPrivacyBridge=box.window.webkit.messageHandlers.primeAPI.postMessage;
const revealBodies=[];
box.window.webkit.messageHandlers.primeAPI.postMessage=async request=>{
 if(request.path!=='reveal')return originalPrivacyBridge(request);
 revealBodies.push(request.body);
 if(revealBodies.length===1){
  assert.equal(run('setAnalyticsAllowed(false)'),true);
  return {status:401,data:{}};
 }
 return {status:200,data:{code:'SPRING26'}};
};
await run("server('reveal',{id:'live',analytics:analyticsContext()})");
box.window.webkit.messageHandlers.primeAPI.postMessage=originalPrivacyBridge;
assert(revealBodies[0].analytics);
assert(!('analytics' in revealBodies[1]),'Session recovery may not resend withdrawn analytics');

assert.equal(run('readLocal(analyticsConsentKey,true)'),false);
assert.equal(run('analyticsContext()'),undefined);
assert.equal(run('analyticsQueue.length'),0);
assert.equal(run("readLocal(analyticsDeviceKey,'')"),'');
const afterWithdrawal=requests.length;
run("trackAnalytics('campaign_view','live')");
await run('flushAnalytics()');
assert.equal(requests.length,afterWithdrawal,'Withdrawal stops new analytics requests');
assert(requests.filter(x=>x.path==='reveal').every(x=>!('analytics' in x.body)),'Coupon reveal works before opt-in');
run('view='+JSON.stringify(viewBeforePrivacy));
console.log('PASS: analytics opt-in, no pre-consent collection, withdrawal and legal links.');
assert.match(run('settingsTerms'),/Prime Kullanıcı Sözleşmesi/);
assert.doesNotMatch(run('settingsPrivacy'),/Literatür Masası Prime/);


// A successful HTTP response alone must not clear local data.
deleteAcknowledged=false;
await run('deleteData()');
assert.equal(run('favorites.size'),1);
assert(store.get('lmprime-favorites').includes('live'));
assert(screen.notes.some(note=>note.textContent.includes('Veriler silinemedi')));
deleteAcknowledged=true;
const deleteBridge=box.window.webkit.messageHandlers.primeAPI.postMessage;
let stoppedCount=0;
run("writeLocal('lmprime-push-subscribed',true)");
box.window.webkit.messageHandlers.primeAPI.postMessage=async m=>{
 if(m.path!=='push/sync')return deleteBridge(m);
 assert.equal(m.body.enabled,false);
 stoppedCount++;
 if(stoppedCount===1)return {status:401,data:{}};
 return {status:200,data:{registered:stoppedCount===2}};
};
await run('deleteData()');
assert.equal(run('favorites.size'),1);
await run('deleteData()');
assert.equal(stoppedCount,3);
box.window.webkit.messageHandlers.primeAPI.postMessage=deleteBridge;
assert(requests.some(x=>x.path==='delete-account'));
assert.equal(run('favorites.size'),0);

// Unfiltered brand directory shows every active campaign as shared horizontal rows.
run('hydrate('+JSON.stringify([...rows,{...rows[0],id:'second-brand-offer',offer:'İkinci fırsat',hasCode:0,cardArtwork:undefined}])+')');
run("view='favorites';favoriteQuery='';favorites=new Set(['live','second-brand-offer']);navigation.length=0");
assert.equal((run('favoritesContent()').match(/data-campaign-group=/g)||[]).length,1);
assert.match(run('favoritesContent()'),/2 favori kampanya/);
clickRoute({campaignGroup:'Solgar'});
assert.equal(run('campaignOrigin'),'favorites');
assert.match(screen.innerHTML,/data-filter-open="sort"/);
assert.equal((screen.innerHTML.match(/data-offer=/g)||[]).length,2);
assert.match(screen.innerHTML,/data-offer="second-brand-offer"/);
assert.doesNotMatch(screen.innerHTML,/data-offer="no-code"/);
clickRoute({action:'back'});assert.equal(run('view'),'favorites');
run("favoriteQuery='ikinci';render()");
clickRoute({campaignGroup:'Solgar'});
assert.match(screen.innerHTML,/data-offer="second-brand-offer"/);
assert.doesNotMatch(screen.innerHTML,/data-offer="live"/);
clickRoute({action:'back'});
run("favoriteQuery='';offers.find(o=>o.id==='second-brand-offer').expires=1");
assert.equal(run('favoriteOffers().length'),1);
run("offers.find(o=>o.id==='second-brand-offer').expires=0");
const keyed=run("(()=>{let n=0;nativeGroups(['Solgar','Other'],offers,v=>{n++;return v});return n})()");
assert.equal(keyed,run('offers.length')+2,'Group once per campaign plus one lookup per brand');
assert(run("matchesQuery(offers[0],'Solgar')"));
run("offers[0].title='Unique refresh term'");
assert(run("matchesQuery(offers[0],'refresh term')"));
run("offers[0].title=offers[0].raw.offer");
run("favorites.clear();query='';selectedCategories=[];campaignFilters=emptyCampaignFilters()");
const groupedCampaigns=run("campaignFilterResults('campaigns')");
assert.match(groupedCampaigns,/1\/2<\/span>/);
assert.doesNotMatch(groupedCampaigns,/ps-nativedots/);

for(const threshold of ['10','25','50']){
 const discount=run(`discountThreshold='${threshold}';discountRates.live=50;discountRates['second-brand-offer']=50;campaignFilterResults('discount')`);
 assert.match(discount,/1\/2<\/span>/);
 assert.doesNotMatch(discount,/ps-nativedots/);
}
for(const [page,origin] of [['brands','campaigns'],['campaigns','campaigns'],['discount','campaigns'],['brand','campaigns'],['campaignGroup','discount']]){
 run(`view='${page}';campaignOrigin='${origin}';brand='Solgar';campaignGroup='Solgar';selectedCategories=['Son Gün'];offers[0].expires=0;lastDayMembership=timedMembership();render()`);
 assert.doesNotMatch(screen.innerHTML,/data-offer(?:-id)?="live"|data-brand="Solgar"/,`${page} initially excludes the offer from Son Gün`);
 run('offers[0].expires=Math.floor(Date.now()/1000)+3600;refreshTimedCampaigns()');
 assert.match(screen.innerHTML,/data-offer(?:-id)?="live"|data-brand="Solgar"/,`${page} refreshes when the offer enters Son Gün`);
 run('offers[0].expires=1;refreshTimedCampaigns()');
 assert.doesNotMatch(screen.innerHTML,/data-offer(?:-id)?="live"|data-brand="Solgar"/,`${page} refreshes after expiry`);
}
run('offers[0].expires=0');

run("view='brands';query='stale';type='Sepette İndirim';selectedCategories=[];navigation.length=0;render()");
clickRoute({brand:'Solgar'});
assert.equal(run('view'),'brand');assert.match(screen.innerHTML,/2 kampanya/);
assert.match(screen.innerHTML,/ps-nativelist/);assert.doesNotMatch(screen.innerHTML,/ps-feed|ps-poster/);
assert.match(screen.innerHTML,/data-offer="live"/);assert.match(screen.innerHTML,/data-offer="second-brand-offer"/);
assert.doesNotMatch(screen.innerHTML,/data-offer="no-code"|data-offer="expired"/);
assert.match(screen.innerHTML,/Seçili ürünler/);
clickRoute({offer:'second-brand-offer'});assert.equal(run('view'),'detail');
clickRoute({action:'back'});assert.equal(run('view'),'brand');assert.match(screen.innerHTML,/2 kampanya/);
assert.match(screen.innerHTML,/data-filter-open="sort"/);
run('openCampaignFilters("sort");handleCampaignFilterClick({filterSort:"ending"});closeCampaignFilters(true)');
clickRoute({action:'back'});assert.equal(run('campaignFilters.sort'),'ending');
run("query='';selectedCategories=['Kampanya Kodu'];campaignFilters.sort='discover'");
clickRoute({brand:'Solgar'});
assert.match(screen.innerHTML,/data-offer="live"/);
assert.doesNotMatch(screen.innerHTML,/data-offer="second-brand-offer"/);
clickRoute({action:'back'});
run("selectedCategories=[]");
const isdinVariants=['I','İ','ı','i','I\u0307'];
for(const first of isdinVariants){
 for(const second of isdinVariants){
  const search=first+'sD'+second+'n';
  assert.equal(run('matchesQuery({brand:"ISDIN",title:"",sub:""},'+JSON.stringify(search)+')'),true,search);
  assert.equal(run('matchesQuery({brand:'+JSON.stringify(search)+',title:"",sub:""},"isdin")'),true,search);
 }
}
assert.notEqual(run('trendyolBrandKey("Şen")'),run('trendyolBrandKey("Sen")'));
run('hydrate('+JSON.stringify(rows)+')');

// Verify both accented campaign names and accented queries against plain spellings.
run('hydrate('+JSON.stringify([
 {...rows[0],id:'estee-accented',name:'Estée Lauder',offer:'Seçili ürünlerde %25 indirim'},
 {...rows[0],id:'estee-plain',name:'Estee Lauder',offer:'Sepette %25 indirim'},
])+')');
run("campaignFilters=emptyCampaignFilters();selectedCategories=[];favorites=new Set(['estee-accented','estee-plain']);view='favorites'");
for(const text of ['Estee Lauder','ESTÉE LAUDER','Estêe Lauder','%25 EsTéE LaUDeR']){
 run('query='+JSON.stringify(text)+';favoriteQuery=query');
 assert.equal((run('favoritesContent()').match(/data-campaign-group=/g)||[]).length,2);
 for(const output of [run('nativeCampaigns()'),run('brands()')]){
  assert.match(output,/data-offer="estee-accented"/);
  assert.match(output,/data-offer="estee-plain"/);
 }
}
run("query='';favoriteQuery='';favorites.clear()");
run('hydrate('+JSON.stringify(rows)+')');

// Search matches brands, offer titles and descriptions consistently on every screen.
run("campaignFilters=emptyCampaignFilters();selectedCategories=[]");
for(const query of [' solgar ', ' %25 İNDİRİM ', ' seçili ürünler ', 'SECiLı URUNLER', '  urunler  İNDıRİM\tSoLGaR ']){
 run('query='+JSON.stringify(query));
 assert.deepEqual(Array.from(run('matchingBrands()')),['Solgar']);
 assert.match(run('brands()'),/data-offer="live"[^>]*aria-label="Solgar: %25 indirim"/);
 assert.match(run('nativeCampaigns()'),/data-offer-id="live"/);
 for(const output of [run('brands()'),run('nativeCampaigns()'),run('discovery()')]){assert.match(output,/ps-nativelist/);assert.doesNotMatch(output,/ps-brandgrid|ps-nativerail|ps-carousel/);}
 assert.doesNotMatch(run('nativeCampaigns()'),/data-offer-id="no-code"/);
}
run("favorites=new Set(['live']);favoriteQuery='uRuNLeR  sOLGaR'");
assert.match(run('favoritesContent()'),/data-campaign-group="Solgar"/);
run("favorites.clear();favoriteQuery='';query='solgar does-not-exist'");
assert.equal(run('matchingBrands().length'),0);
run("view='home';query='solgar';navigation.length=0;render()");clickRoute({offer:'live'});assert.equal(run('view'),'detail');clickRoute({action:'back'});assert.equal(run('view'),'home');assert.equal(run('query'),'solgar');assert.match(screen.innerHTML,/ps-nativelist/);
// Main art must survive a missing mobile set, but never borrow a logo or a mismatched ratio.
const mainRow={...rows[0],id:'main-only',channel:'https://example.com',campaignPage:'https://example.com',asset:'https://example.com/logo.png',squarePhoto:'https://example.com/product.webp',photo:'https://example.com/detail.webp',cardArtwork:undefined};
run('hydrate('+JSON.stringify([mainRow])+')');
run('window.primeShareMode=true');
assert.match(run("campaignPageAction(offers[0])"),/Kampanya sayfasına git/);
assert.doesNotMatch(run("campaignPageAction(offers[0])"),/bağlantısını kopyala/);
run('window.primeShareMode=false');
assert.match(run("campaignImage(offers[0],'square')"),/data-main="1".*product.webp/);
assert.match(run("campaignImage(offers[0],'detail')"),/data-main="1".*detail.webp/);
assert.doesNotMatch(run("campaignImage(offers[0],'large')"),/product.webp|logo.png/);
assert.equal(run("(()=>{let frame={dataset:{}};inspectCampaignImage({dataset:{validateArtwork:'square',main:'1'},naturalWidth:800,naturalHeight:800,closest:()=>frame});return frame.dataset.artworkState})()"),'valid');
assert.equal(run("(()=>{let frame={dataset:{}};inspectCampaignImage({dataset:{validateArtwork:'square',main:'1'},naturalWidth:800,naturalHeight:600,closest:()=>frame});return frame.dataset.artworkState})()"),'invalid');
assert.equal(run("(()=>{let img={dataset:{secondary:'approved.webp'},closest:()=>({dataset:{}})};failCampaignImage(img,'invalid');return img.src})()"),'approved.webp');
assert.equal(run("usableArt('https://example.com/'+[...disputedArt][0])"),'');
run('hydrate('+JSON.stringify([{...rows[0],id:'pending-native',cardArtwork:undefined}])+');query="";type="Tümü"');assert.equal(run('offers[0].artworkReady'),false);assert.match(run('feed(offers)'),/ps-nativelist/);assert.doesNotMatch(run('feed(offers)'),/ps-poster/);assert.equal(run("poster(offers[0],'small')"),'');
run('hydrate('+JSON.stringify(rows)+');query="";campaignBrand="Tümü"');

// Launch surface follows loading and retry state; repeated renders do not spam the bridge.
assert.deepEqual(Array.from(run('categoryDisplayNames.slice(0,2)')),['Kampanya Kodu','Son Gün']);
assert.equal(new Set(run('categoryDisplayNames')).size,12);
run('loaded=false;render()');
assert.equal(requests.filter(r=>r.path==='ui/launch-state').at(-1).body.visible,true);
const launchRequests=requests.filter(r=>r.path==='ui/launch-state').length;
run('render()');
assert.equal(requests.filter(r=>r.path==='ui/launch-state').length,launchRequests);
run('loaded=true;render()');
assert.equal(requests.filter(r=>r.path==='ui/launch-state').at(-1).body.visible,false);

for(const glyph of ['x','chevron-down','chevron-up','arrow-down-up','sliders-horizontal'])assert.equal(run('Object.hasOwn(iconMarkup,'+JSON.stringify(glyph)+')'),true,'Filter icon must not fall back to a tag');
// Real facets combine alternatives within groups and intersect across groups.
const filterNow=Date.now();
run('campaignFilters=emptyCampaignFilters();query="";view="campaigns";campaignBrand="Tümü";hydrate('+JSON.stringify([
 {...rows[0],id:'f1',name:'Solgar',discountPercent:25,publishedAt:Math.floor(filterNow/1000)-2*86400,expires:Math.floor(filterNow/1000)+2*86400},
 {...rows[0],id:'f2',name:'Orzax',discountPercent:50,publishedAt:Math.floor(filterNow/1000)-3600,expires:Math.floor(filterNow/1000)+3600,hasCode:0},
 {...rows[0],id:'f3',name:'Other',discountPercent:10,publishedAt:0,expires:0},
 {...rows[0],id:'f4',name:'Solgar',discountPercent:0,publishedAt:Math.floor(filterNow/1000)-40*86400,expires:0}
])+')');
run('campaignFilters.brands=["Solgar","Orzax"];campaignFilters.rates=["25","50"];campaignFilters.published=["1","7"];campaignFilters.ending=["1","3"]');
assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['f1','f2']);
run('campaignFilters.codes=["no"]');assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['f2']);
run('campaignFilters.codes=["yes","no"];campaignFilters.sort="discount"');assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['f2','f1']);
run('campaignFilters.sort="ending"');assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['f2','f1']);
run('campaignFilters=emptyCampaignFilters();campaignFilters.ending=["7"]');assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['f1','f2'],'Unknown expiry is not imminent');
run('campaignFilters=emptyCampaignFilters();campaignFilters.published=["30"]');assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['f1','f2'],'Unknown publication date is not new');
run('campaignFilters=emptyCampaignFilters();filterDraft=cloneCampaignFilters(campaignFilters);filterDraft.brands=["Solgar"]');assert.equal(run('campaignFilters.brands.length'),0,'Draft cannot mutate applied filters');
run('campaignFilters.brands=["Orzax"];favorites=new Set(["f1"]);campaignFilters.saved=["yes"]');assert.equal(run('filteredCampaigns().length'),0);
run('campaignFilters=emptyCampaignFilters();query="Orzax"');assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['f2']);
run('campaignFilters.brands=["Orzax"];navigation.push(capturePage());campaignFilters.brands=[];restorePage(navigation.pop())');assert.deepEqual(Array.from(run('campaignFilters.brands')),[]);
run('campaignFilters=emptyCampaignFilters();query="";filterDraft=null;hydrate('+JSON.stringify(rows)+')');
console.log('PASS: multi-select OR/AND facets, expiry/publication unknowns, sorting, search, favorites, draft isolation and navigation restoration.');

// The restored sort-only sheet must preserve other facets on apply, clear and cancel.
run('campaignFilters=emptyCampaignFilters();campaignFilters.brands=["Solgar"];campaignFilters.rates=["10"];openCampaignFilters("sort")');
assert.equal(run('filterGroup'),'sort');
const sortSheet=run('campaignFilterSheetHTML()');
assert.match(sortSheet,/id="ps-filter-title"[^>]*>Sırala</);
assert.match(sortSheet,/id="ps-filter-sort"/);
assert.match(sortSheet,/ps-filterdialog-bottom/);assert.match(sortSheet,/ps-filterhandle/);assert.doesNotMatch(sortSheet,/ps-filterclose/);
assert.doesNotMatch(sortSheet,/id="ps-filter-(brands|rates|published|ending|codes|saved)"/);
run('handleCampaignFilterClick({filterSort:"newest"});closeCampaignFilters(true)');
assert.equal(run('campaignFilters.sort'),'newest');
assert.deepEqual(Array.from(run('campaignFilters.brands')),['Solgar']);
assert.deepEqual(Array.from(run('campaignFilters.rates')),['10']);
run('openCampaignFilters("sort")');
assert.equal(lastHeaderState().dimOpacity,0,'Sort uses the same web backdrop as facets');
run('handleCampaignFilterClick({filterSort:"discount"});closeCampaignFilters(false)');
assert.equal(lastHeaderState().dimOpacity,0,'Dismissing sort restores the status bar');
assert.equal(run('campaignFilters.sort'),'newest','Dismissed sort draft must not apply');
run('openCampaignFilters("sort");handleCampaignFilterClick({filterClean:"1"});closeCampaignFilters(true)');
assert.equal(run('campaignFilters.sort'),'discover');
assert.deepEqual(Array.from(run('campaignFilters.brands')),['Solgar'],'Clear sort must preserve brand facet');
assert.deepEqual(Array.from(run('campaignFilters.rates')),['10'],'Clear sort must preserve rate facet');
run('campaignFilters=emptyCampaignFilters()');
console.log('PASS: sort-only apply, clear and cancel preserve other filters.');

run('hydrate('+JSON.stringify([{...rows[0],id:'supp',name:'Solgar',productCategories:['supplements']},{...rows[0],id:'care',name:'Care',productCategories:['care']},{...rows[0],id:'sport',name:'Sport',productCategories:['sports']},{...rows[0],id:'makeup',name:'Makeup',productCategories:['makeup']},{...rows[0],id:'shared',name:'Retailer',productCategories:['supplements','sports']}])+');campaignFilters=emptyCampaignFilters();campaignFilters.products=["supplements","sports"]');
assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['supp','sport','shared']);
run('campaignFilters.brands=["Retailer"]');assert.deepEqual(Array.from(run('filteredCampaigns().map(o=>o.id)')),['shared']);
run('openCampaignFilters("products")');assert.match(run('campaignFilterSheetHTML()'),/Ürün Kategorisi/);assert.doesNotMatch(run('campaignFilterSheetHTML()'),/data-filter-value="makeup"/);assert.equal(run('offers.some(o=>o.id==="makeup")'),false);assert.doesNotMatch(run('campaignFilterSheetHTML()'),/id="ps-filter-rates"/);
run('handleCampaignFilterClick({filterClean:"1"});closeCampaignFilters(true)');assert.equal(run('campaignFilters.products.length'),0);assert.deepEqual(Array.from(run('campaignFilters.brands')),['Retailer']);
run('campaignFilters=emptyCampaignFilters();hydrate('+JSON.stringify(rows)+')');
console.log('PASS: product category multi-select, brand intersection, independent clear, and preserved benefit filters.');



// All twelve categories resolve without losing coded/codeless gift behavior.
assert.equal(run('cats.length-1'),12);
for(const category of Array.from(run('cats.slice(1).map(c=>c[0])'))){
 run('hydrate([{...offers[0].raw,id:"category-fixture",expires:Math.floor(Date.now()/1000)+3600,hasCode:1,benefitCategories:['+JSON.stringify(category)+']}]);selectedCategories='+JSON.stringify([category]));
 assert.match(run('categorypage()'),/data-offer-id="category-fixture"/);
 run("campaignGroup=offers[0].brand;campaignOrigin='category'");
 assert.match(run('nativeCampaignGroup()'),/data-offer="category-fixture"/);
}
run('hydrate([])');
assert.match(run('discovery()'),/Yeni ayrıcalıklar yakında/);
assert.match(run('nativeFavorites()'),/Henüz favorin yok/);
console.log('PASS: acknowledged deletion, brand/offer/description search, twelve category pages and empty feeds.');

// Refresh the actual native UI with changing server snapshots, without reopening it.
const bridge=box.window.webkit.messageHandlers.primeAPI,originalPost=bridge.postMessage;
let refreshRows=rows.map(r=>({...r})),refreshCalls=0,refreshReject=false,refreshDeferred=null;
bridge.postMessage=async message=>{if(message.path!=='campaigns')return originalPost(message);refreshCalls++;if(refreshReject)throw Error('offline');if(refreshDeferred)return refreshDeferred;return {status:200,data:{campaigns:refreshRows}};};
await run('start()');
run("query='';campaignFilters=emptyCampaignFilters();render()");
const codeAction=/Kampanya kodlu tüm fırsatları gör/;
const trendyolSection=/data-marketplace="trendyol"/;
const hepsiburadaSection=/data-marketplace="hepsiburada"/;
assert.match(screen.innerHTML,codeAction);
assert.doesNotMatch(screen.innerHTML,trendyolSection);
assert.doesNotMatch(screen.innerHTML,hepsiburadaSection);
const hepsiburadaFixture=marketRows.find(row=>row.id==='hepsiburada-one');
const refreshHome=async records=>{
 refreshRows=records;run('lastCampaignAttempt=0');await run('refreshCampaigns(true)');
};
await refreshHome([rows[1],{...trendyolFixture,hasCode:0}]);
assert.match(screen.innerHTML,trendyolSection);
assert.doesNotMatch(screen.innerHTML,hepsiburadaSection);
assert.doesNotMatch(screen.innerHTML,codeAction);
await refreshHome([rows[1],{...trendyolFixture,active:0},hepsiburadaFixture,{...rows[0],expires:1},rows[2]]);
assert.doesNotMatch(screen.innerHTML,trendyolSection);
assert.match(screen.innerHTML,hepsiburadaSection);
assert.doesNotMatch(screen.innerHTML,codeAction);
await refreshHome(rows.map(row=>({...row})));
assert.doesNotMatch(screen.innerHTML,trendyolSection);
assert.doesNotMatch(screen.innerHTML,hepsiburadaSection);
assert.match(screen.innerHTML,codeAction);
assert.match(screen.innerHTML,/Marka Kampanyaları/);
// A feed refresh during local image processing must not destroy the active search.
run("view='home';navigation.length=0;render()");
for(const tab of ['home','campaigns','brands']){
 run("view='"+tab+"';render()");
 assert.match(screen.innerHTML,/aria-label="Fotoğrafla Ara"/);
 assert.doesNotMatch(screen.innerHTML,/Barkod/);
}
run("view='home';navigation.length=0;render()");
await run("scanAction('open')");
assert.match(screen.innerHTML,/Galeriden seç/);
assert.match(screen.innerHTML,/Ürün fotoğrafını çek/);
assert.equal(run("identifyPhoto('LA ROCHE-POSAY Cicaplast',[])"),'La Roche Posay');
assert.equal(run("identifyPhoto('CERAVE',[])"),'CeraVe');
assert.equal(run("identifyPhoto('BIODERMA 250 ml',[])"),'Bioderma');
assert.equal(run("identifyPhoto('biodermatics',[])"),'');
assert.equal(run("identifyPhoto('ESTEELAUDER', [{brand:'Estée Lauder'}])"),'Estée Lauder');
assert.equal(run("identifyPhoto('V I C H Y 50ml',[])"),'Vichy');
assert.equal(run("identifyPhoto('KIEHLS', [{brand:'Kiehl’s'}])"),'Kiehl’s');
assert.equal(run("identifyPhoto('ESTEELAUDER VICHY', [{brand:'Estée Lauder'}])"),'');
assert.equal(run("identifyPhoto('Vichy and Clinique',[])"),'');
const photoFixture={...rows[0],id:'photo-brand',name:'Bioderma',offer:'Bioderma marka kampanyası',expires:0};
const originalBridge=bridge.postMessage;
bridge.postMessage=async()=>({status:200,data:{state:'unavailable'}});
await run("scanAction('camera')");
assert.match(screen.innerHTML,/Görüntü alınamadı/);
await run("openWidgetScan()");
assert.equal(run("scanState"),"intro");
run("view='home';navigation.length=0;openWidgetScan()");
assert.equal(run("view"),"scan");
assert.equal(run("navigation.length"),1);
bridge.postMessage=originalBridge;
let completePhoto;
bridge.postMessage=message=>message.path==='scan/gallery'?new Promise(done=>{completePhoto=done}):originalBridge(message);
let failFeed=true;
bridge.postMessage=async message=>{
 if(message.path==='scan/gallery')return {status:200,data:{state:'read',text:'NEWBRAND'}};
 if(message.path==='campaigns'){
  if(failFeed)throw Error('offline');
  return {status:200,data:{campaigns:[...rows,{...photoFixture,name:'New Brand'}]}};
 }
 return originalBridge(message);
};
run("scanFeedAt=0");await run("scanAction('gallery')");
assert.equal(run("scanState"),'offline');
failFeed=false;await run("scanAction('retry')");
assert.equal(run("view"),'brand');assert.equal(run("brand"),'New Brand');
assert.equal(run("scanTranscript"),null);
run("restorePage(navigation.pop())");
bridge.postMessage=message=>message.path==='scan/gallery'?new Promise(done=>{completePhoto=done}):originalBridge(message);
const pendingPhoto=run("scanAction('gallery')");
const samePage=screen.innerHTML;
await refreshHome([...rows,photoFixture]);
assert.equal(screen.innerHTML,samePage,'A refresh must not replace the scan while a picture is processing');
run("query='Solgar';selectedCategories=['Kampanya Kodu'];campaignFilters.brands=['Solgar']");
completePhoto({status:200,data:{state:'read',text:'BIODERMA'}});await pendingPhoto;
assert.equal(run('view'),'brand');
assert.match(screen.innerHTML,/Marka Kampanyaları/);
assert.match(screen.innerHTML,/Bioderma marka kampanyası/);
assert.doesNotMatch(screen.innerHTML,/Bu ürüne uygun kampanyalar/);
run('restorePage(navigation.pop())');
assert.equal(run('view'),'scan');
assert.deepEqual(Array.from(run('selectedCategories')),['Kampanya Kodu']);
assert.deepEqual(Array.from(run('campaignFilters.brands')),['Solgar']);
run("query='';selectedCategories=[];campaignFilters=emptyCampaignFilters()");
await refreshHome(rows.map(row=>({...row})));
const noCampaign=run("scanAction('gallery')");
completePhoto({status:200,data:{state:'read',text:'BIODERMA'}});await noCampaign;
assert.match(screen.innerHTML,/Bu markanın şu an aktif kampanyası bulunmuyor, diğer marka kampanyalarını aşağıdan keşfet\./);
assert.match(screen.innerHTML,/data-home-all="1"/);
assert.match(screen.innerHTML,/ps-carousel large/);
assert.doesNotMatch(screen.innerHTML,/Markalardan seç/);
const unknown=run("scanAction('gallery')");
completePhoto({status:200,data:{state:'read',text:'unreadable'}});await unknown;
assert.match(screen.innerHTML,/Kampanya bulunamadı/);
assert.match(screen.innerHTML,/Marka adı net görünecek şekilde tekrar çek/);
assert.match(screen.innerHTML,/data-home-all="1"/);
const stale=run("scanAction('gallery')");
await run("scanAction('back')");
completePhoto({status:200,data:{state:'read',text:'BIODERMA'}});await stale;
assert.equal(run('scanState'),'intro');
bridge.postMessage=originalBridge;
await run("scanAction('back')");
console.log('PASS: on-device photo results, brand navigation, timeout/stale-result isolation and campaign fallback');
assert.equal(run('view'),'home');
run("view='campaigns';query='Solgar';campaignFilters.brands=['Solgar'];favorites=new Set(['live']);render()");screen.scrollTop=123;
const beforeRefresh=refreshCalls;
await run('refreshCampaigns(true)');assert.equal(refreshCalls,beforeRefresh,'Recent load suppresses foreground request');
refreshRows.push({...rows[0],id:'new',offer:'New offer'});
run('lastCampaignAttempt=Date.now()-300001');await run('refreshCampaigns()');
assert(run("offers.some(o=>o.id==='new')"));assert.equal(run('view'),'campaigns');assert.equal(run('query'),'Solgar');assert.equal(screen.scrollTop,123);assert.deepEqual(Array.from(run('campaignFilters.brands')),['Solgar']);
run("view='detail';current=offers.find(o=>o.id==='live');current.code='VALID';codeSheetOpen=true;navigation.push(capturePage())");
await refreshHome(refreshRows.map(r=>r.id==='live'?{...r,lastSourceScannedAt:1733061600}:r));
assert.equal(run('current.code'),'VALID','A source-only refresh preserves the codeSheetOpen code');
assert.equal(run('deferredCampaignRows.find(r=>r.id==="live").lastSourceScannedAt'),1733061600);
run('closeCopySheet()');
assert.match(screen.innerHTML,/Son güncelleme: <time datetime="2024-12-01T14:00:00.000Z">/);
run("current.code='VALID';codeSheetOpen=true;render()");
refreshRows=refreshRows.filter(r=>r.id!=='live');run('lastCampaignAttempt=0');await run('refreshCampaigns(true)');
assert.equal(run('view'),'detail');assert.equal(run('codeSheetOpen'),true);
assert.match(run('detail()'),/Kampanya artık kullanılamıyor/);assert.doesNotMatch(run('detail()'),/VALID/);
run('closeCopySheet()');assert.equal(run('view'),'home');assert.equal(run('current'),null);assert.match(run('favoritesContent()'),/Henüz favorin yok/);
run('restorePage(navigation.pop())');assert.equal(run('view'),'home','Back cannot resurrect an unpublished detail');
const retained=run('JSON.stringify(offers)');refreshReject=true;run('lastCampaignAttempt=0');await run('refreshCampaigns()');assert.equal(run('JSON.stringify(offers)'),retained);assert.equal(run('loaded'),true);
const failedCalls=refreshCalls;await run('refreshCampaigns(true)');assert.equal(refreshCalls,failedCalls,'Failure does not cause a tight retry loop');refreshReject=false;
box.document.hidden=true;run('lastCampaignAttempt=0');await run('refreshCampaigns()');assert.equal(refreshCalls,failedCalls);box.document.hidden=false;
let releaseRefresh;refreshDeferred=new Promise(resolve=>{releaseRefresh=resolve});
run('lastCampaignAttempt=0');const pendingRefresh=run('refreshCampaigns(true)');await run('refreshCampaigns(true)');assert.equal(refreshCalls,failedCalls+1,'Concurrent foreground events share one request');
run('campaignEpoch++');releaseRefresh({status:200,data:{campaigns:[]}});await pendingRefresh;assert.equal(run('JSON.stringify(offers)'),retained,'An old session response cannot replace the current feed');refreshDeferred=null;
// A changed offer loses the old codeSheetOpen code and gets its updated end date.
run("query='';view='detail';current=offers.find(o=>o.id==='new');current.code='OLD';codeSheetOpen=true");
refreshRows=refreshRows.map(r=>r.id==='new'?{...r,offer:'Updated offer',expires:Math.floor(Date.now()/1000)+3600}:r);
run('lastCampaignAttempt=0');await run('refreshCampaigns(true)');assert.equal(run('current.code'),'');assert.equal(run('codeSheetOpen'),true);
assert.match(run('detail()'),/Kampanya artık kullanılamıyor/);run('closeCopySheet()');
assert.equal(run('current.title'),'Updated offer');assert.equal(run('codeSheetOpen'),false);
// A changed description can contain real eligibility conditions even when the offer and conditions fields stay unchanged.
run("current.code='OLD-DESCRIPTION';codeSheetOpen=true;render()");
refreshRows=refreshRows.map(r=>r.id==='new'?{...r,description:'Yalnızca ilk alışverişlerde geçerlidir.'}:r);
run('lastCampaignAttempt=0');await run('refreshCampaigns(true)');
assert.equal(run('current.code'),'','Description-only eligibility changes invalidate the open coupon');
assert.equal(run('codeSheetOpen'),true);
assert.match(run('detail()'),/Kampanya artık kullanılamıyor/);assert.doesNotMatch(run('detail()'),/OLD-DESCRIPTION/);
run('closeCopySheet()');assert.match(run('current.terms'),/Yalnızca ilk alışverişlerde/);
// A request that began under the previous terms must not copy or expose a code once the description is revised.
let finishLateReveal;revealWait=new Promise(resolve=>finishLateReveal=resolve);
const oldCopyCount=requests.filter(x=>x.path==='copy').length;
const lateReveal=run('revealCode()');
refreshRows=refreshRows.map(r=>r.id==='new'?{...r,description:'Yalnızca ikinci alışverişlerde geçerlidir.'}:r);
run('lastCampaignAttempt=0');await run('refreshCampaigns(true)');finishLateReveal();await lateReveal;revealWait=null;
assert.equal(run('current.code'),'');assert.equal(requests.filter(x=>x.path==='copy').length,oldCopyCount);
assert.match(run('detail()'),/Kampanya artık kullanılamıyor/);run('closeCopySheet()');
// Commercial destination and official-vs-estimated end semantics are part of the same coupon contract; source scan timestamps are not.
assert.equal(run("sameCouponOffer(current.raw,{...current.raw,sourceReferences:{seller:'https://www.trendyol.com/magaza/another'}})"),false);
assert.equal(run("sameCouponOffer(current.raw,{...current.raw,expiryEstimated:true})"),false);
assert.equal(run("sameCouponOffer(current.raw,{...current.raw,lastSourceScannedAt:123,lastSourceVerifiedAt:456})"),true);
// Local expiry uses the same reconciliation for current and back-stack details.
run("navigation.push(capturePage());applyCampaignRows(offers.filter(o=>o.id!=='new').map(o=>o.raw))");assert.equal(run('view'),'home');run('restorePage(navigation.pop())');assert.equal(run('view'),'home');
let authorized=false;
const renewalCalls=[];
bridge.postMessage=async ({path})=>{
 renewalCalls.push(path);
 if(path==='access'){authorized=true;return {status:201,data:{authorized:true}};}
 if(!authorized)return {status:401,data:{error:'Oturum gerekli.'}};
 return {status:200,data:path==='campaigns'?{campaigns:refreshRows}:{code:'RENEWED'}};
};
run('lastCampaignAttempt=0');
await Promise.all([run('refreshCampaigns(true)'),run("server('reveal',{id:'new'})")]);
assert.deepEqual(renewalCalls,['campaigns','reveal','access','campaigns','reveal']);
const failedRenewalCalls=[];
bridge.postMessage=async ({path})=>{
 failedRenewalCalls.push(path);
 return path==='access'?{status:201,data:{authorized:true}}:{status:401,data:{error:'Oturum gerekli.'}};
};
await assert.rejects(run("server('reveal',{id:'new'})"),/Oturum gerekli/);
assert.deepEqual(failedRenewalCalls,['reveal','access','reveal'],'A repeated 401 cannot create a renewal loop');

bridge.postMessage=originalPost;
console.log('PASS: live feed refresh, new/unpublished/changed offers, detail and favorite cleanup, navigation preservation, hidden-page throttle, error retention, single flight and stale-response rejection.');

assert.equal(run("website('javascript:alert(1)')"),'');assert.equal(run("website('https://user:pass@example.com')"),'');console.log('PASS: native production feed, demo/expiry exclusion, categories, thresholds, server-only reveal, native copy failures, favorites, delete, retry and sheet dismissal.');})().catch(e=>{console.error(e);process.exit(1)});

// Blank areas never activate a tab; every genuine tap activates exactly once.
{
 const source=fs.readFileSync('ios/ui/app.js','utf8');
 const handlers={},options={};let clicks=0,hit=null;
 const button={disabled:false,click(){clicks++},closest(){return this}};
 const blank={closest(){return null}};
 const nav={inert:false,contains:x=>x===button,addEventListener(type,fn,opts){handlers[type]=fn;options[type]=opts}};
 const guard=source.slice(source.indexOf('function installNavigationTouchGuard('),source.indexOf("installNavigationTouchGuard(root.querySelector"));
 vm.runInNewContext(guard+';installNavigationTouchGuard(nav)',{nav,document:{elementFromPoint:()=>hit}});
 const touch=(x=20,y=30)=>({identifier:1,clientX:x,clientY:y});
 function event(target,touches,changedTouches=[]){return {target,touches,changedTouches,cancelable:true,prevented:false,preventDefault(){this.prevented=true}}}
 function tap(target){hit=target;const start=event(target,[touch()]);handlers.touchstart(start);assert(start.prevented);const end=event(target,[],[touch()]);handlers.touchend(end);assert(end.prevented)}
 assert.equal(options.touchstart.passive,false);assert.equal(options.touchend.passive,false);
 tap(blank);tap(blank);assert.equal(clicks,0);
 tap(button);assert.equal(clicks,1);tap(button);assert.equal(clicks,2);
 handlers.touchstart(event(button,[touch()]));handlers.touchmove(event(button,[touch(50)]));handlers.touchend(event(button,[],[touch(50)]));assert.equal(clicks,2);
 handlers.touchstart(event(button,[touch()]));handlers.touchcancel();handlers.touchend(event(button,[],[touch()]));assert.equal(clicks,2);
 handlers.touchstart(event(button,[touch()]));hit=blank;handlers.touchend(event(button,[],[touch()]));assert.equal(clicks,2);
 nav.inert=true;tap(button);assert.equal(clicks,2);
 console.log('Navigation touch guard: blank taps, repeated taps, drags, cancellation and inert sheets passed');
}

// Filter taps are handled once. The shared WebView policy owns multi-touch zoom.
{
 const source=fs.readFileSync('ios/ui/app.js','utf8');
 const handlers={},options={};let clicks=0,hit=null;
 const button={disabled:false,click(){clicks++},closest(){return this}};
 const blank={closest(){return null}};
 const nav={inert:false,contains:x=>x===button,addEventListener(type,fn,opts){handlers[type]=fn;options[type]=opts}};
 const guard=source.slice(source.indexOf('function installFilterTouchGuard('),source.indexOf("// Shared card ordering:"));
 vm.runInNewContext(guard+';installFilterTouchGuard(nav)',{nav,document:{elementFromPoint:()=>hit}});
 const touch=(x=20,y=30)=>({identifier:1,clientX:x,clientY:y});
 function event(target,touches,changedTouches=[]){return {target,touches,changedTouches,cancelable:true,prevented:false,preventDefault(){this.prevented=true}}}
 function tap(target){hit=target;const start=event(target,[touch()]);handlers.touchstart(start);assert(!start.prevented);const end=event(target,[],[touch()]);handlers.touchend(end);assert(end.prevented)}
 assert.equal(options.touchstart.passive,true);assert.equal(options.touchend.passive,false);
 tap(blank);tap(blank);assert.equal(clicks,0);
 tap(button);assert.equal(clicks,1);tap(button);assert.equal(clicks,2);
 handlers.touchstart(event(button,[touch()]));handlers.touchmove(event(button,[touch(50)]));handlers.touchend(event(button,[],[touch(50)]));assert.equal(clicks,2);
 handlers.touchstart(event(button,[touch()]));handlers.touchcancel();handlers.touchend(event(button,[],[touch()]));assert.equal(clicks,2);
 handlers.touchstart(event(button,[touch()]));hit=blank;handlers.touchend(event(button,[],[touch()]));assert.equal(clicks,2);
 nav.inert=true;tap(button);assert.equal(clicks,2);
 handlers.touchstart(event(button,[touch(),{...touch(),identifier:2}]));
 const pinchEnd=event(button,[],[touch()]);handlers.touchend(pinchEnd);assert(!pinchEnd.prevented);assert.equal(clicks,2);
 const dragStart=event(button,[touch()]);handlers.touchstart(dragStart);handlers.touchmove(event(button,[touch(70)]));
 const dragEnd=event(button,[],[touch(70)]);handlers.touchend(dragEnd);assert(!dragStart.prevented);assert(!dragEnd.prevented);
 console.log('Filter touch guard: repeated taps, blanks, drag/scroll, pinch, cancellation and disabled interaction passed');
}

{
 const css=fs.readFileSync('ios/ui/style.css','utf8');
 const luminance=hex=>hex.match(/../g).reduce((sum,p,i)=>{
  const c=parseInt(p,16)/255;
  return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
 },0);
 const muted=css.match(/--ps-muted:#([a-f0-9]{6})/)[1];
 const unread=css.match(/button\[data-unread=true\]\{background:#([a-f0-9]{6})/)[1];
 for(const bg of ['ffffff','f7f7f8',unread])
  assert.ok((luminance(bg)+.05)/(luminance(muted)+.05)>=4.5,'Secondary text contrast on #'+bg);
 for(const selector of ['.ps-nativelist small','.ps-push-copy small','.ps-sheetbody p'])
  assert.ok(css.split(selector+'{')[1].split('}')[0].includes('color:var(--ps-muted)'),selector);
}

// Replay uses the same locally bundled, high-density artwork as first launch.
assert.match(run('settingsPage()'),/İletişim[\s\S]*?data-replay-tour[\s\S]*?Nasıl Çalışır\?[\s\S]*?Verilerimi sil/);
for(let n=1;n<=9;n++){
 const file='tour-'+n+'.webp',bytes=fs.readFileSync('ios/ui/'+file);
 assert.deepEqual(bytes,fs.readFileSync('ios/Prime/Resources/Web/'+file));
 assert.equal(bytes.toString('ascii',12,16),'VP8 ');
 assert.ok((bytes.readUInt16LE(26)&16383)>=1200&&(bytes.readUInt16LE(28)&16383)>=1200,file);
}
