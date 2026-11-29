import assert from "node:assert/strict";
import fs from "node:fs";
import { settleClickTransition } from "../playwright-worker/src/click-transition-settle.js";

const definitions = fs.readFileSync(new URL("../mcp-server/src/web-domain-tool-definitions.cjs", import.meta.url), "utf8");
const worker = fs.readFileSync(new URL("../playwright-worker/src/worker.js", import.meta.url), "utf8");
const contract = fs.readFileSync(new URL("../mcp-server/src/capability-contract.js", import.meta.url), "utf8");

for (const token of [
  "canonicalName: 'web.page.click'",
  "capabilityName: 'web.click'",
  "expectedTargetId: z.string().optional()",
  "expectedPageRevision: z.string().optional()",
  "expectedFormRevision: z.string().optional()",
  "correlation: webExecutionCorrelationSchema.optional()",
]) {
  assert.equal(definitions.includes(token), true, `web.click definition invariant missing: ${token}`);
}

for (const token of [
  "const before = await capturePageArtifact(target, { screenshot: false });",
  "assertExpectedRevisions(expectedRevisionsFromBody(req.body), before);",
  "const after = await capturePageArtifact(target, { screenshot: false });",
  "WEB_CLICK_TRANSITION_VERIFIED",
  "WEB_CLICK_POSTCONDITION_UNVERIFIED",
  "retrySafe: false",
  "Do not automatically repeat the click.",
]) {
  assert.equal(worker.includes(token), true, `web.click runtime invariant missing: ${token}`);
}

assert.equal(
  contract.includes("executionCorrelation: 'console-owned-optional', postcondition: 'transition-observed-or-explicitly-unverified'"),
  true,
  "web.click contract must require Console-owned optional correlation and explicit transition verification semantics",
);

let captureCount = 0;
const before = {
  targetId: "target-1",
  url: "https://example.test/results",
  pageRevision: "page-a",
  formRevision: "form-a",
};
const initialAfter = { ...before };
const settled = await settleClickTransition({
  before,
  initialAfter,
  timeoutMs: 200,
  pollMs: 10,
  capture: async () => {
    captureCount += 1;
    return captureCount < 2
      ? { ...before }
      : { ...before, pageRevision: "page-b" };
  },
});
assert.equal(settled.settled, true, "delayed SPA revision change must be observed within the bounded settling window");
assert.equal(settled.transition.pageRevisionChanged, true, "settling must report the observed revision transition");
assert.equal(captureCount, 2, "settling must poll read-only evidence without replaying the click");

for (const token of [
  "settleClickTransition({",
  "observedDelayedTransition: settled.settled",
  "capture: () => captureBoundAction(target, { screenshot: false, allowLoginInspection: googleSso }, handle, expected)",
]) {
  assert.equal(worker.includes(token), true, `web.click settling invariant missing: ${token}`);
}

let completed=false;
const late=await settleClickTransition({before,initialAfter:before,timeoutMs:30,pollMs:10,
 capture:async()=>{await new Promise(r=>setTimeout(r,65));completed=true;return {...before,url:"https://example.test/late"};}});
assert.equal(completed,true,"pending observation must finish before release");
assert.equal(late.deadlineExceeded,true);assert.equal(late.settled,false);
assert.deepEqual(late.transition,{});
console.log("Web click revision/transition regression passed.");

