#!/usr/bin/env node
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {validate}=require('./lib/validate');
const {sign}=require('./lib/signature');
const names=['text','button-reply','list-reply','template-button','image','location','ctwa','status-sent','status-delivered','status-read','status-failed','batch'];
const fixtureDir=path.join(__dirname,'fixtures');
const usage='Usage: node cli.js list | sample <name> | validate <file> | replay <file> <http(s) callback URL>\nAPP_SECRET (optional): sign replay requests. HTTP is only allowed for loopback.';
async function main(args) {
  const [cmd,a,b]=args;
  if (!cmd || cmd==='--help') {console.log(usage);return;}
  if (cmd==='list' && args.length===1) {console.log(names.join('\n'));return;}
  if (cmd==='sample' && args.length===2) {
    if (!names.includes(a)) throw new Error('Unknown fixture; use list');
    process.stdout.write(await fs.readFile(path.join(fixtureDir,a+'.json'),'utf8'));return;
  }
  if (!['validate','replay'].includes(cmd) || args.length!==(cmd==='validate'?2:3)) throw new Error(usage);
  const stat=await fs.stat(a);
  if (!stat.isFile() || stat.size>1024*1024) throw new Error('Expected a JSON file of up to 1 MiB');
  const raw=await fs.readFile(a);
  const report=validate(JSON.parse(raw.toString('utf8')));
  if (cmd==='validate') {console.log(JSON.stringify(report,null,2));if(!report.valid) process.exitCode=1;return;}
  if (!report.valid) throw new Error('Payload validation failed; run validate for details');
  const target=new URL(b);
  if (target.username || target.password || target.hash) throw new Error('Credentials and fragments are not allowed in callback URLs');
  if (target.protocol!=='https:' && !(target.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(target.hostname))) throw new Error('Use HTTPS or loopback HTTP');
  const headers={'Content-Type':'application/json'};
  if (process.env.APP_SECRET) headers['X-Hub-Signature-256']=sign(raw,process.env.APP_SECRET);
  const res=await fetch(target,{method:'POST',headers,body:raw,redirect:'error',signal:AbortSignal.timeout(10000)});
  await res.body?.cancel();
  console.log('Callback returned HTTP '+res.status);
  if(!res.ok) process.exitCode=1;
}
main(process.argv.slice(2)).catch(e=>{console.error('Error: '+e.message);process.exitCode=1;});
