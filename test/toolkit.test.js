'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {validate}=require('../lib/validate');
const {sign,verify,equalToken}=require('../lib/signature');
const {createServer}=require('../app');
const dir=path.join(__dirname,'../fixtures');
const fixture=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
const text=()=>fixture('text');
const message=p=>p.entry[0].changes[0].value.messages[0];

for(const f of fs.readdirSync(dir)) test('fixture validates: '+f,()=>{
  const report=validate(JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')));
  assert.equal(report.valid,true,JSON.stringify(report.errors));
  assert.deepEqual(report.warnings,[]);
});
test('batch counts all entries',()=>assert.deepEqual(validate(fixture('batch')).counts,{entries:2,changes:2,messages:1,statuses:1}));
test('invalid root and empty arrays rejected',()=>{
  for(const p of [null,[],42,{}, {object:'whatsapp_business_account',entry:[]}]) assert.equal(validate(p).valid,false);
});
test('path-specific diagnostic',()=>{
  const p=text();delete message(p).text.body;
  assert.equal(validate(p).errors[0].path,'$.entry[0].changes[0].value.messages[0].text.body');
});
test('timestamp and location checked',()=>{
  const p=fixture('location');message(p).timestamp=123;message(p).location.latitude=91;
  assert.equal(validate(p).errors.length,2);
});
test('unrecognised type is a warning',()=>{
  const p=text();message(p).type='future_type';
  const r=validate(p);assert.equal(r.valid,true);assert.equal(r.warnings.length,1);
});
test('unsupported event field warns and does not pretend full validation',()=>{
  const p=text();p.entry[0].changes[0]={field:'account_update',value:{}};
  const r=validate(p);assert.equal(r.valid,true);assert.equal(r.warnings.length,1);
});
test('malformed nested values do not throw',()=>{
  const p=text();p.entry[0].changes[0].value.messages=[null,{},42];
  assert.equal(validate(p).valid,false);
});
test('HMAC known vector and exact-byte checks',()=>{
  const raw=Buffer.from('The quick brown fox jumps over the lazy dog');
  const sig=sign(raw,'key');
  assert.equal(sig,'sha256=f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
  assert.equal(verify(raw,'key',sig),true);
  assert.equal(verify(Buffer.concat([raw,Buffer.from(' ')]),'key',sig),false);
  for(const s of [undefined,'sha256=short','bad',sig+'00']) assert.equal(verify(raw,'key',s),false);
  assert.equal(verify(raw,'wrong',sig),false);
});
test('empty verify token cannot authenticate',()=>{
  assert.equal(equalToken('',''),false);assert.equal(equalToken(null,undefined),false);
  assert.equal(equalToken('hello','hello'),true);assert.equal(equalToken('bad','hello'),false);
});
test('unsigned server requires explicit opt-in',()=>assert.throws(()=>createServer(),/APP_SECRET/));

async function withServer(t, opts={}) {
  const logs=[];
  const server=createServer({verifyToken:'test-token',appSecret:'local-test-secret',logger:s=>logs.push(s),...opts});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return {url:'http://127.0.0.1:'+server.address().port,logs};
}
const signed=(raw)=>({method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':sign(raw,'local-test-secret')},body:raw});
test('challenge works at legacy and new routes; wrong/missing token rejected',async t=>{
  const {url}=await withServer(t);
  for (const route of ['/','/webhook']) {
    const r=await fetch(url+route+'?hub.mode=subscribe&hub.challenge=1234&hub.verify_token=test-token');
    assert.equal(r.status,200);assert.equal(await r.text(),'1234');
  }
  assert.equal((await fetch(url+'/?hub.mode=subscribe&hub.challenge=1234')).status,403);
  assert.equal((await fetch(url+'/?hub.mode=subscribe&hub.challenge=1234&hub.verify_token=wrong')).status,403);
});
test('signed events acknowledged and sensitive payload excluded from default logs',async t=>{
  const {url,logs}=await withServer(t);
  const raw=JSON.stringify(text());
  assert.equal((await fetch(url+'/',signed(raw))).status,200);
  assert.equal(JSON.parse(logs[0]).counts.messages,1);
  assert.equal(logs.join('').includes('15550100001'),false);
  assert.equal(logs.join('').includes('Hello from'),false);
});
test('missing/tampered signatures rejected before parsing',async t=>{
  const {url}=await withServer(t);const raw=JSON.stringify(text());
  assert.equal((await fetch(url+'/',{method:'POST',headers:{'Content-Type':'application/json'},body:raw})).status,401);
  const request=signed(raw);request.body=raw+' ';
  assert.equal((await fetch(url+'/',request)).status,401);
});
test('malformed JSON, wrong content type and routes',async t=>{
  const {url}=await withServer(t);
  assert.equal((await fetch(url+'/',signed('{'))).status,400);
  assert.equal((await fetch(url+'/',{method:'POST',body:'oops'})).status,415);
  assert.equal((await fetch(url+'/nope')).status,404);
  assert.equal((await fetch(url+'/',{method:'PUT'})).status,405);
  assert.equal(await (await fetch(url+'/health')).text(),'ok');
});
test('strict mode rejects invalid structure; permissive mode logs it',async t=>{
  const strict=await withServer(t,{strict:true}); const loose=await withServer(t);
  assert.equal((await fetch(strict.url,signed('{}'))).status,422);
  assert.equal((await fetch(loose.url,signed('{}'))).status,200);
  assert.equal(JSON.parse(loose.logs[0]).valid,false);
});
test('oversize request is rejected',async t=>{
  const {url}=await withServer(t,{maxBytes:32});
  assert.equal((await fetch(url,signed('x'.repeat(100)))).status,413);
});
test('local unsigned option allows unsigned events',async t=>{
  const {url}=await withServer(t,{appSecret:undefined,allowUnsigned:true});
  assert.equal((await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(text())})).status,200);
});
function cli(args,env={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[path.join(__dirname,'../cli.js'),...args],{env:{...process.env,APP_SECRET:'',...env}});
    let stdout='',stderr='';
    child.stdout.on('data',d=>stdout+=d); child.stderr.on('data',d=>stderr+=d);
    child.on('error',reject);child.on('close',code=>resolve({code,stdout,stderr}));
  });
}
test('CLI sample, list and validation',async()=>{
  const list=await cli(['list']);assert.equal(list.code,0);assert.match(list.stdout,/ctwa/);
  const sample=await cli(['sample','text']);assert.equal(validate(JSON.parse(sample.stdout)).valid,true);
  const valid=await cli(['validate',path.join(dir,'text.json')]);assert.equal(valid.code,0);
  assert.equal((await cli(['sample','../package'])).code,1);
});
test('CLI signed replay uses real HTTP and raw bytes',async t=>{
  const {url,logs}=await withServer(t);
  const r=await cli(['replay',path.join(dir,'text.json'),url+'/webhook'],{APP_SECRET:'local-test-secret'});
  assert.equal(r.code,0,r.stderr);assert.match(r.stdout,/HTTP 200/);assert.equal(logs.length,1);
});
test('CLI refuses insecure remote HTTP',async()=>{
  assert.equal((await cli(['replay',path.join(dir,'text.json'),'http://example.invalid'])).code,1);
});
