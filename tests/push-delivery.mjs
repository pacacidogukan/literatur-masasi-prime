import assert from 'node:assert/strict';
import http2 from 'node:http2';
import {sendAPNs,eventAge} from '../scripts/prime-deliver-push.mjs';

assert.equal(eventAge('offer-123:last-day:186400',100034),34);
assert.equal(eventAge('offer-123:publish:100000',100034),34);
assert.equal(eventAge('offer-123:test:100035',100034),0);
const requests=[];
const provider=http2.createServer();
provider.on('stream',(stream,headers)=>{
 let body='';
 stream.setEncoding('utf8');
 stream.on('data',chunk=>{body+=chunk;});
 stream.on('end',()=>{
  requests.push({headers,body:JSON.parse(body)});
  const status=headers[':path'].endsWith('b')?410:headers[':path'].endsWith('c')?503:200;
  stream.respond({':status':status});
  stream.end(status===410?'{"reason":"Unregistered"}':'');
 });
});
await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));
const client=http2.connect('http://127.0.0.1:'+provider.address().port);
const job={token:'a'.repeat(64),event:'offer-123:publish:90',campaignId:'offer-123',title:'Yeni marka kampanyası',body:'Prime kampanya koşulları',expires:500};
try{
 assert.equal(await sendAPNs(client,'bearer test',job,()=>100),'sent');
 assert.equal(await sendAPNs(client,'bearer test',{...job,token:'b'.repeat(64)},()=>100),'invalid');
 assert.equal(await sendAPNs(client,'bearer test',{...job,token:'c'.repeat(64)},()=>100),'retry');
 assert.equal(await sendAPNs(client,'bearer test',job,()=>500),'expired');
 await assert.rejects(sendAPNs(client,'bearer test',{...job,campaignId:'wrong'},()=>100),/Invalid campaign/);
 assert.equal(requests.length,3);
 const [{headers,body}]=requests;
 assert.equal(headers['apns-topic'],'com.literaturmasasi.prime');
 assert.equal(headers['apns-push-type'],'alert');
 assert.equal(headers['apns-expiration'],'500');
 assert.equal(headers['apns-collapse-id'],requests[1].headers['apns-collapse-id']);
 assert.deepEqual(body,{aps:{alert:{title:job.title,body:job.body},sound:'default'},campaignId:job.campaignId,event:job.event});
 console.log('PASS: APNs HTTP/2 envelope, campaign ID, expiry, invalid token and retry handling.');
}finally{
 client.close();
 await new Promise(resolve=>provider.close(resolve));
}
