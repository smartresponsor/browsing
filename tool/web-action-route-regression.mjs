import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {validateExpectedOutcome,assertFreshExpectation,submitReviewBinding} from '../playwright-worker/src/expected-outcome.js';
import {requireActionIdentity,attemptedActionFailure} from '../playwright-worker/src/action-identity.js';
import {revisionError,assertExpectedRevisions,hashStableJson} from '../playwright-worker/src/revision-contract.js';
import {createApprovalReceipt,consumeApprovalReceipt,approvalPayloadHash} from '../playwright-worker/src/approval-receipt.js';
import {beginActionEvidence,finishActionEvidence,inspectActionEvidence} from '../playwright-worker/src/action-evidence.js';
import {settleSubmitPostcondition} from '../playwright-worker/src/submit-postcondition.js';
import {normalizeSubmitControl} from '../playwright-worker/src/submit-control.js';
const source=readFileSync(new URL('../playwright-worker/src/worker.js',import.meta.url),'utf8');
const start=source.indexOf("app.post('/submit-after-approval'");
const end=source.indexOf('async function listManagedBrowserProcesses',start);
const guardStart=source.indexOf('const guardedPost = handler');
const guardEnd=source.indexOf('// Evidence lookup',guardStart);
assert.ok(start>=0&&end>start&&guardStart>=0&&guardEnd>guardStart);
for(const mode of ['success','click-error','precondition-error','receipt-replay','release-error','identity-loss','postprobe-error']){
 const root=await mkdtemp(join(tmpdir(),'m3-submit-route-'));
 try{
  const expected=validateExpectedOutcome({url:'https://example.invalid/done',element:{selector:'#status',text:'Received'}});
  const before={targetId:'a'.repeat(32),browserSessionId:'fixture-session',url:'https://example.invalid/form',reviewHash:'review',pageRevision:'p',formRevision:'f',visibleText:'Apply',expectedObservation:{count:0,visible:false,textMatched:false}};
  const binding={descriptor:{selector:'#submit',text:'',nth:null},fingerprint:'fixture-control'};
  const hash=approvalPayloadHash(hashStableJson,submitReviewBinding(before,expected,binding));
  const receipt=await createApprovalReceipt({root,kind:'submit',targetId:before.targetId,pageRevision:before.pageRevision,formRevision:before.formRevision,payloadHash:hash});
  const consumeArgs={root,id:receipt.id,kind:'submit',targetId:before.targetId,pageRevision:before.pageRevision,formRevision:before.formRevision,payloadHash:hash};
  if(mode==='receipt-replay')await consumeApprovalReceipt(consumeArgs);
  let handler,clicks=0,reads=0,releases=0,disposals=0,sent;
  const order=[];
  const handle={click:async()=>{clicks++;order.push('click');const files=await readdir(join(root,'action-evidence'));assert.equal(files.filter(n=>n.endsWith('.intent.json')).length,1);if(mode==='click-error')throw Error('fixture click threw after dispatch');},dispose:async()=>{disposals++;}};
  const state={responsePending:false,actionAttempted:false,
   completeResponse:async()=>{order.push('postprobe');state.responseBody={...state.responseBody,visible_session:{ok:mode!=='postprobe-error'}};if(mode==='postprobe-error')state.responseBody={...state.responseBody,ok:false,verified:false,outcome_unknown:true};},
   release:async callback=>{releases++;order.push('release');await callback(mode==='release-error');},
   send:body=>{order.push('send');sent=body;}};
  const response={destroyed:false,headersSent:false,status(){return this;},json(body){state.responsePending=true;state.responseBody=body;return this;}};
  const context={app:{post:(_route,fn)=>{handler=fn;}},visibleRequest:{getStore:()=>state},
   getPolicy:()=>({approvalReceiptRoot:root}),normalizeExecutionCorrelation:()=>({invocationId:'fixture'}),
   validateExpectedOutcome,assertFreshExpectation,submitReviewBinding,requireActionIdentity,attemptedActionFailure,revisionError,assertExpectedRevisions,hashStableJson,approvalPayloadHash,consumeApprovalReceipt,beginActionEvidence,finishActionEvidence,normalizeSubmitControl,
   expectedRevisionsFromBody:body=>({targetId:body.expectedTargetId}),
   ensurePage:async()=>({waitForLoadState:async()=>{}}),ensureNotChallenge:async()=>{},
   bindSubmitControl:async()=>({binding,handle}),assertSubmitControl:async()=>{},
   captureBoundAction:async()=>{reads++;if(!clicks)return {...before,expectedObservation:{...before.expectedObservation}};
    return {...before,targetId:mode==='identity-loss'?'b'.repeat(32):before.targetId,url:expected.url,visibleText:'Received',expectedObservation:{count:1,visible:true,textMatched:true}};},
   settleSubmitPostcondition:args=>settleSubmitPostcondition({...args,sleep:async()=>{},maxAttempts:3}),
   sendWebError:(res,e,fallback)=>res.status(409).json({ok:false,status:e.webStatus??fallback,mutation_attempted:false,automatic_retry_allowed:false})};
  runInNewContext(source.slice(guardStart,guardEnd)+'\n'+source.slice(start,end),context);
  await handler({path:'/submit-after-approval',body:{approved:true,approvalText:'SUBMIT',approvalReceiptId:receipt.id,expectedTargetId:mode==='precondition-error'?'c'.repeat(32):before.targetId,expectedOutcome:expected,selector:'#submit'}},response);
  assert.equal(releases,1);assert.equal(order.at(-1),'send');assert.ok(order.indexOf('release')<order.indexOf('send'));
  const attempted=!['precondition-error','receipt-replay'].includes(mode);
  assert.equal(clicks,attempted?1:0,mode);
  assert.equal(sent.verified===true,mode==='success',mode);
  if(attempted){
   assert.equal(disposals,1);assert.equal(sent.automatic_retry_allowed,false);
   const journal=await inspectActionEvidence(root,sent.actionEvidenceId);
   assert.equal(journal.disposition,mode==='success'?'verified':'uncertain',mode);
   assert.equal(journal.automaticRetryAllowed,false);
   await assert.rejects(consumeApprovalReceipt(consumeArgs),e=>e.webStatus==='WEB_APPROVAL_RECEIPT_REPLAYED');
   const files=await readdir(join(root,'action-evidence'));assert.equal(files.length,2);
   for(const n of files)assert.equal((await readFile(join(root,'action-evidence',n),'utf8')).includes('#submit'),false);
  }else if(mode==='precondition-error')await consumeApprovalReceipt(consumeArgs);
 }finally{await rm(root,{recursive:true,force:true});}
}
console.log('ACTUAL_GUARDED_SUBMIT_ROUTE_FIXTURE_PASS: 7 scenarios, actual receipt and durable journal, synthetic native postprobe/release, no replay');
