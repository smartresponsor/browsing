import assert from "node:assert/strict";
import fs from "node:fs";

const definitions = fs.readFileSync(new URL("../mcp-server/src/web-domain-tool-definitions.cjs", import.meta.url), "utf8");
const worker = fs.readFileSync(new URL("../playwright-worker/src/worker.js", import.meta.url), "utf8");

for (const token of [
  "canonicalName: 'web.browser.bind'",
  "capabilityName: 'web.browser_bind'",
  "targetId: z.string().min(1).optional()",
]) {
  assert.equal(definitions.includes(token), true, `Target binding definition invariant missing: ${token}`);
}

for (const token of [
  "targetId: item.id",
  "activeTargetId,",
  "async function bindBrowserTarget({ targetId, index, url, urlContains } = {})",
  "if (targetId) {",
  "await getPageTargetId(candidate) === String(targetId)",
  "revisionError('WEB_TARGET_STALE'",
  "status: 'WEB_TARGET_BOUND'",
  "targetId: boundId,",
  "sendWebError(res, error, 'WEB_TARGET_BIND_FAILED')",
]) {
  assert.equal(worker.includes(token), true, `Exact target binding invariant missing: ${token}`);
}

const inventoryFunction = worker.slice(worker.indexOf("async function listBrowserTargets()"), worker.indexOf("async function bindBrowserTarget("));
assert.equal(inventoryFunction.includes("await ensurePage()"), false, "Read-only target inventory must never attach, navigate or launch a browser");
assert.equal(inventoryFunction.includes("listRawCdpTargets(getPolicy())"), true, "Inventory must retain native target identity even without an automation binding");
const bindFunction = worker.slice(worker.indexOf("async function bindBrowserTarget("), worker.indexOf("async function waitForReadiness("));
assert.ok(bindFunction.includes("if (!selected && targetId && getPolicy().externalVisibleChrome)"));
assert.ok(bindFunction.includes("await connectExternalVisibleChrome("));
assert.ok(bindFunction.includes("await recovered.connectedBrowser.close().catch(() => {})"));
assert.equal(bindFunction.includes("launchPersistentContext"), false);
const targetId = "A".repeat(32);
const events = [];
const mockPage = id => ({ id, isClosed: () => false, url: () => "https://example.test/", title: async () => "Test", bringToFront: async () => events.push("foreground") });
const recoveredPage = mockPage(targetId);
const oldConnection = { close: async () => events.push("old-closed") };
const recoveredConnection = { close: async () => events.push("recovered-closed") };
const sandbox = {
  browser: { pages: () => [mockPage("B".repeat(32))] },
  connectedBrowser: oldConnection, page: null,
  ensurePage: async () => {},
  getPolicy: () => ({ externalVisibleChrome: true }),
  getManagedUserDataDir: () => "unused",
  connectExternalVisibleChrome: async () => ({ connectedBrowser: recoveredConnection, context: { pages: () => [recoveredPage] } }),
  getPageTargetId: async page => page.id,
  revisionError: (status, message) => Object.assign(new Error(message), { webStatus: status }),
};
const { runInNewContext } = await import("node:vm");
runInNewContext(bindFunction + "\nthis.runBind = bindBrowserTarget;", sandbox);
const result = await sandbox.runBind({ targetId });
assert.equal(result.status, "WEB_TARGET_BOUND");
assert.equal(result.bound.targetId, targetId);
assert.equal(result.bound.index, 0, "Recovered target index must reflect recovered context");
assert.equal(sandbox.connectedBrowser, recoveredConnection);
assert.equal(events.includes("old-closed"), false);
sandbox.browser = { pages: () => [mockPage("B".repeat(32))] };
sandbox.connectedBrowser = oldConnection;
sandbox.connectExternalVisibleChrome = async () => ({ connectedBrowser: recoveredConnection, context: { pages: () => [mockPage("C".repeat(32))] } });
await assert.rejects(sandbox.runBind({ targetId }), error => error.webStatus === "WEB_TARGET_STALE");
assert.equal(events.includes("recovered-closed"), true);
assert.equal(sandbox.connectedBrowser, oldConnection);
// Execute both real source functions in the same sandbox: the native guard
// must allow exact explicit bind recovery, not other operations.
const ensureSource = worker.slice(worker.indexOf("async function ensurePage("), worker.indexOf("async function ", worker.indexOf("async function ensurePage(")+1));
assert.ok(ensureSource.includes("exactReattachTargetId === verifiedTargetId"));
const stale = mockPage("B".repeat(32));
const admitted = mockPage(targetId);
const original = {pages:()=>[stale]};
const oldLive = {isConnected:()=>true,close:async()=>events.push("old-closed")};
let reconnects=0;
const guard={ok:true,evidence:{targetId}};
const integrated={
  browser:original,connectedBrowser:oldLive,page:stale,
  visibleRequest:{getStore:()=>guard},
  getPolicy:()=>({externalVisibleChrome:true}),
  assertSessionWindow:async()=>{},
  getPageTargetId:async p=>p.id,
  getManagedUserDataDir:()=> "unused",
  connectExternalVisibleChrome:async()=>{reconnects++;return {connectedBrowser:recoveredConnection,context:{pages:()=>[admitted]}};},
  revisionError:(status,message)=>Object.assign(new Error(message),{webStatus:status}),
};
runInNewContext(ensureSource+"\n"+bindFunction+"\nthis.runBind=bindBrowserTarget;this.runEnsure=ensurePage;",integrated);
await assert.rejects(integrated.runEnsure(),e=>e.webStatus==="WEB_TARGET_STALE");
await assert.rejects(integrated.runEnsure({exactReattachTargetId:"C".repeat(32)}),e=>e.webStatus==="WEB_TARGET_STALE");
assert.equal(reconnects,0);
const recovered=await integrated.runBind({targetId});
assert.equal(recovered.bound.targetId,targetId);
assert.equal(reconnects,1);
assert.equal(integrated.page,admitted);
// A target that changes between selection and publication must not be bound.
const drift=mockPage(targetId);
drift.bringToFront=async()=>{drift.id="D".repeat(32);};
sandbox.browser={pages:()=>[drift]};
sandbox.connectedBrowser=oldConnection;
await assert.rejects(sandbox.runBind({targetId}),e=>e.webStatus==="WEB_TARGET_STALE");
assert.equal(sandbox.page,undefined);
console.log("Web exact target binding regression passed (native guard, reattach, identity drift).");

