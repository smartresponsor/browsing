# Browser action postconditions

Console forwards these actions to the canonical Browsing worker. Each handler
invokes its click once. Settling observes only; no uncertain result authorizes
automatic replay, even when navigation failed after the click.

## Explicit submit confirmation

An optional additive contract is accepted by web.form.submit and its Console alias:

```json
{
  "expectedOutcome": {
    "url": "https://cerebralvalley.ai/e/meta-ai-developer-hackathon",
    "element": {
      "selector": "[data-testid='registered-state']",
      "text": "Waitlisted"
    }
  }
}
```

Choose this from the intended application's semantics before execution. URL and
element predicates are conjunctive. Exactly one visible element must have the
expected normalized text. The element/text must not already match before the
action. URL alone, a generic badge, page mutation, hidden text and ambiguous
selectors cannot establish success. An explicit contract takes precedence over
the legacy confirmation-text heuristics; validation rejection takes precedence
over either success mechanism. Existing callers may omit expectedOutcome.

## Classification and identity

- success: observed confirmation, or a non-final click's URL/control-state transition;
- rejected: new validation rejection observed through the end of settling;
- unresolved: attempted action with insufficient, unavailable or inconsistent evidence;
- not_executed: pre-action failure; no click attempted.

Every attempted action has retrySafe=false and externalActionMayHaveOccurred=true.
A click that throws may already have dispatched; it remains unresolved.
A failure before any click may be safely re-inspected; automatic retry is still disabled.
Ownership/admission/approval checks remain required.

Only real CDP target identities and a stable attached browser-context identity
can verify an action. Fallback IDs are usable for read-only diagnosis, never
mutation verification. A changed target or session stops verification immediately.
The outer native-session guard also clears verified on a failed post-action probe.

Submit settling defaults to 12 observations and a 12-second monotonic evidence budget. Click settling defaults to 1.5 seconds and clamps to 3 seconds. Pending reads must drain before returning; late evidence is rejected, not used to verify an action. This is not a hard cancellation guarantee for hung CDP reads. Capture failures never authorize a second click. ARIA checked, pressed,
selected and expanded state are observed on the selected control; semantic form
fingerprints also include ARIA state. A generic revision change is diagnostic only.

## Evidence and validation

Use the current durable action-evidence and approval-receipt protocol. Do not restore a second legacy artifact writer. Run the existing npm test suite, including the adapted isolated Edge action fixture. No production application or browser is used. Historical separate CI is not restored: its unpinned Console checkout and redundant workflow are superseded by the paired build and existing CI, which still require independent publication acceptance.

## Final historical dispositions

Current shared schema binds expected outcomes to click, review and submit; Console extends with provider-local Zod. Retain current durable evidence protocol instead of the legacy standalone writer. The new route fixture executes the exact guarded submit handler with real private receipts/journals and synthetic native observations. It verifies release-before-response, stale approval, replay denial, uncertain click error, identity loss and postprobe failure. Retain the existing semantic form field whitelist; ARIA click state is observed on the selected control, not admitted wholesale for form filling. Use the existing cross-platform CI rather than duplicate legacy workflow. Its Console master checkout is a CI compatibility check only; independently admitted release pairs must pin immutable exact sources.
