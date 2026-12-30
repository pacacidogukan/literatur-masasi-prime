import http2 from 'node:http2';
import {createHash,createPrivateKey,sign} from 'node:crypto';

const topic='com.literaturmasasi.prime';
const team='X4U9PDJ3X7';
const gateway='https://prime-campaign-editor.pacacidogukan.chatgpt.site/api/mobile/push/jobs';
const seconds=()=>Math.floor(Date.now()/1000);
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');

// Last-day IDs use the deadline for deduplication, not the notification time.
export function eventAge(event,now=seconds()){
 const [,kind,stamp]=event.split(':');
 return Math.max(0,now-Number(stamp)+(kind==='last-day'?86400:0));
}

function authorization(keyId,key){
 const unsigned=encode({alg:'ES256',kid:keyId})+'.'+encode({iss:team,iat:seconds()});
 return 'bearer '+unsigned+'.'+sign('sha256',Buffer.from(unsigned),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
}
export async function sendAPNs(client,auth,job,clock=seconds){
 // Paired device tests use a random code as event prefix, while routing by campaignId.
 const pairedTest=/^[0-9a-f]{16}:test:[0-9]{1,12}$/.test(job.event);
 const campaignEvent=job.event.startsWith(job.campaignId+':') && /^(publish|last-day):[0-9]{1,12}$/.test(job.event.slice(job.campaignId.length+1));
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(job.campaignId)||!(pairedTest||campaignEvent)||!job.title?.trim()||!job.body?.trim())throw Error('Invalid campaign push envelope');
 if(job.expires<=clock())return 'expired';
 return new Promise((resolve,reject)=>{
  const headers={
   ':method':'POST',':path':'/3/device/'+job.token,authorization:auth,
   'apns-topic':topic,'apns-push-type':'alert','apns-priority':'10','apns-expiration':String(job.expires),
   'apns-collapse-id':createHash('sha256').update(job.event).digest('hex')
  };
  const stream=client.request(headers);
  let status=0,body='';
  stream.setEncoding('utf8');
  stream.setTimeout(12000,()=>stream.destroy(new Error('APNs request timeout')));
  stream.once('response',h=>{status=Number(h[':status']);});
  stream.on('data',chunk=>{if(body.length<2048)body+=chunk;});
  stream.once('error',reject);
  stream.once('aborted',()=>reject(Error('APNs stream aborted')));
  stream.once('end',()=>{
   if(status===200){resolve('sent');return;}
   let reason='';
   try{reason=JSON.parse(body).reason;}catch{}
   if(status===410||status===400&&['BadDeviceToken','DeviceTokenNotForTopic'].includes(reason)){resolve('invalid');return;}
   resolve('retry');
  });
  stream.end(JSON.stringify({aps:{alert:{title:job.title,body:job.body},sound:'default'},campaignId:job.campaignId,event:job.event}));
 }
 );
}
async function workerAuthorization(){
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 url.searchParams.set('audience','prime-push-delivery');
 const response=await fetch(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!response.ok)throw Error('GitHub OIDC HTTP '+response.status);
 return (await response.json()).value;
}
async function dispatch(payload){
 const response=await fetch(gateway,{method:'POST',headers:{'Content-Type':'application/json','X-Prime-Push-Authorization':'Bearer '+await workerAuthorization()},
  body:JSON.stringify(payload),signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!response.ok)throw Error('Prime push gateway HTTP '+response.status);
 return response.json();
}
async function main(){
 const keyId=process.env.PRIME_APNS_KEY_ID?.trim();
 const keyPEM=process.env.PRIME_APNS_PRIVATE_KEY?.trim();
 if(!keyId||!keyPEM){
  const message='APNs provider secrets PRIME_APNS_KEY_ID and PRIME_APNS_PRIVATE_KEY are missing.';
  throw Error(message);
 }
 if(!/^[A-Z0-9]{10}$/.test(keyId))throw Error('Invalid APNs key ID.');
 const key=createPrivateKey(keyPEM.replaceAll('\\n','\n'));
 if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error('Invalid APNs key type.');
 const auth=authorization(keyId,key);
 const {lease,jobs}=await dispatch({operation:'claim'});
 if(!jobs.length){console.log('No eligible campaign pushes.');return;}
 console.log('Eligible pushes: '+jobs.length+'; oldest event age (seconds): '+Math.max(...jobs.map(j=>eventAge(j.event))));
 const client=http2.connect('https://api.push.apple.com');
 client.on('error',()=>{});
 try{
  const results=[];
  for(let i=0;i<jobs.length;i+=10){
   const batch=await Promise.all(jobs.slice(i,i+10).map(async job=>{
    let status;
    try{
     status=await sendAPNs(client,auth,job);
     // Retry only an explicit refusal, never a lost response after possible acceptance.
     if(status==='retry'){
      await new Promise(resolve=>setTimeout(resolve,5000));
      status=await sendAPNs(client,auth,job);
     }
    }catch{status='retry';}
    return {installation:job.installation,event:job.event,status,...(status==='invalid'?{token:job.token}:{})};
   }));
   results.push(...batch);
  }
  await dispatch({operation:'ack',lease,results});
  for(const event of new Set(results.map(r=>r.event))){
   const batch=results.filter(r=>r.event===event);
   const accepted=batch.filter(r=>r.status==='sent').length;
   console.log('APNs '+createHash('sha256').update(event).digest('hex').slice(0,12)+' accepted '+accepted+'/'+batch.length);
   if(accepted!==batch.length)console.warn('::warning::Campaign push batch not fully accepted. Check invalid tokens, expiry and retries.');
  }
  console.log(JSON.stringify(Object.fromEntries(['sent','invalid','retry','expired']
   .map(status=>[status,results.filter(item=>item.status===status).length]))));
  if(results.some(item=>item.status==='retry'))throw Error('APNs delivery requires retry.');
 }finally{client.destroy();}
}
if(process.argv[1]&&import.meta.url===new URL('file:'+process.argv[1]).href){
 main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
