import assert from 'node:assert/strict';
import { sessionIdentity, sameActionIdentity, requireActionIdentity, verifiedClickTransition, attemptedActionFailure } from '../playwright-worker/src/action-identity.js';
import { settleClickTransition } from '../playwright-worker/src/click-transition-settle.js';
import { settleSubmitPostcondition } from '../playwright-worker/src/submit-postcondition.js';
const context = {}, other = {};
const before = { targetId: 'a'.repeat(32), browserSessionId: sessionIdentity(context), url:'https://example.test/form', pageRevision:'a', formRevision:'a', controlState:{checked:false} };
assert.equal(sessionIdentity(context),before.browserSessionId);
assert.notEqual(sessionIdentity(other),before.browserSessionId);
assert.equal(sameActionIdentity(before,{...before}),true);
for(const after of [{...before,targetId:'b'.repeat(32)},{...before,targetId:'fallback:abc'},{...before,browserSessionId:sessionIdentity(other)},{...before,browserSessionId:null}]) {
  assert.equal(verifiedClickTransition(before,{...after,url:'https://example.test/confirmation'}),false);
  assert.throws(()=>requireActionIdentity(before,after));
}
assert.equal(verifiedClickTransition(before,{...before,pageRevision:'b',formRevision:'b'}),false);
assert.equal(verifiedClickTransition(before,{...before,controlState:{checked:true}}),true);
assert.equal(verifiedClickTransition(before,{...before,url:'https://example.test/next'}),true);
let calls=0;
const settled=await settleClickTransition({before,initialAfter:{...before,pageRevision:'b'},verifyTransition:verifiedClickTransition,timeoutMs:200,pollMs:10,capture:async()=>{calls++;return {...before,controlState:{checked:true}};}});
assert.equal(calls,1);assert.equal(settled.settled,true);
calls=0;
const lost=await settleSubmitPostcondition({before,requireIdentity:true,readSnapshot:async()=>{calls++;return {after:{...before,targetId:'b'.repeat(32)},visibleText:'Thank you for applying'};},sleep:async()=>{}});
assert.equal(calls,1);assert.equal(lost.verified,false);assert.equal(lost.retrySafe,false);
calls=0;
const recovered=await settleSubmitPostcondition({before,requireIdentity:true,readSnapshot:async()=>{calls++;if(calls===1){const e=new Error('lost');e.webStatus='WEB_TARGET_STALE';throw e;}return {after:before,visibleText:'Thank you for applying'};},sleep:async()=>{}});
assert.equal(calls,1);assert.equal(recovered.verified,false);
const verified=await settleSubmitPostcondition({before,requireIdentity:true,readSnapshot:async()=>({after:{...before,url:'https://example.test/confirmation'},visibleText:'Thank you for applying'}),sleep:async()=>{}});
assert.equal(verified.verified,true);
for(const kind of ['click','submit']) {const q=attemptedActionFailure(kind,null);assert.equal(q.outcome_unknown,true);assert.equal(q.automatic_retry_allowed,false);assert.equal(q.mutation_attempted,true);assert.equal(q.verified,false);}
let lostClickReads=0;
await assert.rejects(settleClickTransition({before,initialAfter:before,requireIdentity:true,verifyTransition:verifiedClickTransition,timeoutMs:200,pollMs:10,capture:async()=>{lostClickReads++;return lostClickReads===1?{...before,targetId:'b'.repeat(32)}:{...before,url:'https://example.test/success'};}}),e=>e.webStatus==='WEB_TARGET_STALE');
assert.equal(lostClickReads,1);
await assert.rejects(settleClickTransition({before,initialAfter:{...before,browserSessionId:'changed'},requireIdentity:true,verifyTransition:verifiedClickTransition,capture:async()=>{throw Error('must not poll');}}),e=>e.webStatus==='WEB_TARGET_STALE');
console.log('ACTION_IDENTITY_FIXTURE_PASS');
