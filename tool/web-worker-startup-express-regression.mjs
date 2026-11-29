import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtempSync,cpSync,readFileSync,writeFileSync,chmodSync,unlinkSync,rmSync,symlinkSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const consoleRoot=process.argv[2];
assert.ok(consoleRoot?.startsWith('/home/alex/smartresponse/mcp/.worktrees/'));
const temp=mkdtempSync(join(root,'playwright-worker','.startup-fixture-'));
const marker=join(temp,'marker'),generation='a'.repeat(32);
const token=randomBytes(32).toString('hex'),drain=randomBytes(32).toString('hex');
let child,port,logs='';
async function start(){
 const reserve=createServer();reserve.listen(0,'127.0.0.1');await once(reserve,'listening');port=reserve.address().port;
 assert.ok(port>1024&&![3333,3334,3335,8791,8793,8795,9223,9224,9230].includes(port));
 await new Promise(r=>reserve.close(r));
 child=spawn(process.execPath,[join(temp,'src/worker.js')],{cwd:temp,env:{PATH:'/usr/bin:/bin',HOME:temp,PORT:String(port),BROWSER_MCP_WORKER_PORT:String(port),BROWSER_MCP_CONSOLE_ROOT:consoleRoot,BROWSER_MCP_REMOTE_DEBUGGING_PORT:'9223',BROWSER_MCP_EXTERNAL_VISIBLE_BROWSER:'true',BROWSER_MCP_HEADLESS:'true',BROWSER_MCP_USER_DATA_DIR:join(temp,'profile'),BROWSER_MCP_BROWSER_WORKER_TOKEN:token,BROWSER_MCP_WORKER_DRAIN_TOKEN:drain,CONSOLE_MCP_VISIBLE_OS_LEASES:'required',CONSOLE_MCP_VISIBLE_LEASE_ROOT:join(temp,'lease')},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
 // Do not send any requests until the exact fixture process owns its port.
 const {execFileSync}=await import('node:child_process');
 for(let i=0;i<100;i++){
  assert.equal(child.exitCode,null,'fixture worker exited');
  const ss=execFileSync('/usr/bin/ss',['-H','-ltnp','sport = :'+port],{encoding:'utf8',timeout:2000});
  if(ss.trim()){
   assert.equal(ss.trim().split('\n').length,1);
   assert.ok(ss.includes('127.0.0.1:'+port)&&ss.includes('pid='+child.pid+','),'fixture listener mismatch');
   return;
  }
  await delay(50);
 }
 throw Error('fixture listener timeout');
}
async function stop(){
 if(child?.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await Promise.race([once(child,'exit'),delay(5000).then(()=>{throw Error('fixture cleanup timeout')})]);}
 child=null;
}
async function post(route,auth=token,control=drain){
 assert.ok(['/worker-drain-status','/worker-resume','/worker-drain','/lease-v1/not-a-route'].includes(route),'status/control routes only');
 const headers={'content-type':'application/json'};
 if(auth)headers.authorization='Bearer '+auth;if(control)headers['x-browser-worker-drain-token']=control;
 const r=await fetch('http://127.0.0.1:'+port+route,{method:'POST',headers,body:'{}',signal:AbortSignal.timeout(3000),redirect:'error'});
 return {status:r.status,body:await r.json()};
}
async function closed(){
 const {status,body}=await post('/worker-drain-status');
 assert.equal(status,200);assert.equal(body.ingressProtocol,1);assert.equal(body.ingressGeneration,generation);assert.equal(body.ingressState,'quiescing');assert.equal(body.drained,true);assert.equal(body.activeOperations,0);
}
try{
 // Copy exact worker code, substitute only the marker reader default in
 // disposable source. No production marker, service or browser is touched.
 cpSync(join(root,'playwright-worker/src'),join(temp,'src'),{recursive:true});
 writeFileSync(join(temp,'package.json'),'{"type":"module"}\n');
 const source=join(temp,'src/worker-ingress.js'),original=readFileSync(source,'utf8');
 const old="export const MARKER='/var/lib/console-mcp-deployment-quiesce';";
 assert.equal(original.split(old).length,2);
 let changed=original.replace(old,'export const MARKER='+JSON.stringify(marker)+';');
 const sig='readWorkerIngressMarker(path=MARKER,uid=0)';
 assert.equal(changed.split(sig).length,2);
 changed=changed.replace(sig,'readWorkerIngressMarker(path=MARKER,uid='+process.getuid()+')');
 writeFileSync(source,changed);
 writeFileSync(marker,generation+'\n',{mode:0o644});chmodSync(marker,0o644);
 await start();await closed();
 assert.equal((await post('/worker-drain-status','','')).status,401);
 assert.equal((await post('/worker-drain-status',token,'')).status,403);
 assert.equal((await post('/worker-resume')).body.drained,true);
 await closed();await stop();await start();await closed();
 chmodSync(marker,0o666);assert.equal((await post('/worker-drain-status')).body.ingressState,'unavailable');
 assert.equal((await post('/worker-resume')).body.drained,true);
 chmodSync(marker,0o644);unlinkSync(marker);symlinkSync('/dev/null',marker);
 assert.equal((await post('/worker-drain-status')).body.drained,true);unlinkSync(marker);
 assert.equal((await post('/worker-drain-status')).body.status,'WORKER_ACTIVE');
 assert.equal((await post('/worker-drain')).body.drained,true);
 assert.equal((await post('/worker-resume')).body.status,'WORKER_ACTIVE');
 console.log('WORKER_STARTUP_EXPRESS_PASS (real worker, disposable marker-path/UID substitution, restart, status/control only)');
}finally{
 try{await stop();}finally{if(child?.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await once(child,'exit');}rmSync(temp,{recursive:true,force:true});}
}
