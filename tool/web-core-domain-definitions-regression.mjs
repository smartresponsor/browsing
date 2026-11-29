import assert from "node:assert/strict";

import { createWebCoreDomainToolDefinitions } from "../mcp-server/src/web-domain-tool-definitions.js";
import { webCapabilityContract } from "../mcp-server/src/capability-contract.js";

const definitions = createWebCoreDomainToolDefinitions();
const contractByName = new Map(webCapabilityContract.tools.map((tool) => [tool.name, tool]));

assert.equal(definitions.length, 17, "Core Console-consumable Web domain surface must have 17 definitions");
assert.equal(new Set(definitions.map((tool) => tool.canonicalName)).size, definitions.length, "Core domain canonical names must be unique");
assert.equal(new Set(definitions.map((tool) => tool.consoleName)).size, definitions.length, "Console-prefixed Web names must be unique");

for (const tool of definitions) {
  assert.ok(["read", "write"].includes(tool.access), `Invalid Web definition access: ${tool.canonicalName}`);
  assert.equal(
    tool.consoleName.startsWith(tool.access === "read" ? "read_.web." : "write.web."),
    true,
    `Console name access prefix mismatch: ${tool.consoleName}`,
  );

  const contract = contractByName.get(tool.capabilityName);
  assert.ok(contract, `Missing Capability Contract entry for definition: ${tool.capabilityName}`);
  assert.equal(tool.route, contract.route, `Worker route mismatch for ${tool.capabilityName}`);
  assert.equal(contract.visibility, "public", `Console-consumable Web capability must be public: ${tool.capabilityName}`);
  assert.ok(tool.inputSchema && typeof tool.inputSchema.safeParse === "function", `Missing Zod input schema: ${tool.canonicalName}`);
  assert.equal(typeof tool.toPayload, "function", `Missing payload mapper: ${tool.canonicalName}`);
}

for (const required of [
  "read_.web.browser.targets",
  "write.web.browser.bind",
  "read_.web.page.capture",
  "read_.web.page.capture.dom",
  "read_.web.page.capture.form",
  "read_.web.form.inspect",
  "write.web.page.click",
  "write.web.form.proposal.preview",
  "write.web.form.fill",
  "write.web.form.upload",
  "write.web.form.review.snapshot",
  "write.web.form.submit",
]) {
  assert.ok(definitions.some((tool) => tool.consoleName === required), `Required Console Web domain definition missing: ${required}`);
}

const proposal = definitions.find(tool => tool.consoleName === 'write.web.form.proposal.preview');
const nonemptyFields=[{fieldId:'fixture-field',proposedValue:'synthetic fixture value',checked:false}];
assert.equal(proposal.inputSchema.safeParse({fields:nonemptyFields,browserSession:'visible',targetId:'A'.repeat(32)}).success,true,
  'Nonempty field records must parse under the installed Zod version; empty arrays hide record API incompatibility');
const fill=definitions.find(tool=>tool.consoleName==='write.web.form.fill');
assert.equal(fill.inputSchema.shape.fields.safeParse(nonemptyFields).success,true,
  'Fill must preserve typed values in nonempty field records');
assert.equal(fill.inputSchema.shape.fields.safeParse(['invalid-field-record']).success,false);
assert.equal(proposal.inputSchema.safeParse({fields: [], browserSession: 'visible', targetId: 'A'.repeat(32)}).success, true,
  'Proposal must accept explicit visible session and exact target to avoid isolated fallback');
assert.equal(proposal.inputSchema.safeParse({fields: [], browserSession: 'visible', targetId: 'invalid'}).success, false,
  'Invalid target IDs must fail schema validation');
for (const name of ['write.web.form.fill','write.web.form.upload','write.web.form.review.snapshot','write.web.form.submit']) {
  const definition = definitions.find(tool => tool.consoleName === name);
  assert.equal(definition.inputSchema.shape.browserSession.safeParse('visible').success, true,
    `${name} must explicitly select the visible worker`);
}

const expectation={url:'https://example.invalid/done',element:{selector:'#status',text:'Received'}};
for(const name of ['write.web.page.click','write.web.form.review.snapshot','write.web.form.submit']){
 const def=definitions.find(t=>t.consoleName===name);
 const base=name.endsWith('.submit')?{approved:true,approvalText:'SUBMIT'}:{};
 const parsed=def.inputSchema.safeParse({...base,expectedOutcome:expectation});
 assert.equal(parsed.success,true,name);
 assert.deepEqual(def.toPayload(parsed.data).expectedOutcome,expectation);
 for(const invalid of [{url:expectation.url},{element:{selector:' ',text:'ok'}},{...expectation,url:'javascript:alert(1)'},{...expectation,unknown:true},{...expectation,url:'https://u:p@example.invalid/'}])
  assert.equal(def.inputSchema.safeParse({...base,expectedOutcome:invalid}).success,false,name);
}
console.log(`Web core domain definitions regression passed: ${definitions.length} Console-consumable tools.`);

