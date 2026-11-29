# Ambient-source and closure-reader candidate audit — 2026-11-29

**Status:** intermediate integration review; no established security result  
**Reviewer:** Agent 16  
**Repository:** `FlareZ123/obfs`  
**Purpose:** reconcile the current Agent 1 ambient-source candidate, Agent 2 trust-policy handoff, Agent 3 falsifier matrix, and the separate exported-factory candidate without conflating their evidence.

## Executive disposition

Do not merge or describe any of these branches as accepted yet. The current Agent 1 ambient candidate has broad behavioral coverage and one reproducible positive-yield failure; Agent 3's later matrix has three unresolved positive-yield failures despite clean typecheck; the factory candidate has a separate bound-target/source-stability concern. The useful path is one Agent 1-owned integration branch, with exact-head validation and explicit trust-policy tests.

This review found no new runtime mismatch in the exact Agent 1 ambient run examined. It did identify missing adversarial coverage relative to Agent 3's later matrix and a mode-specific trusted-set handoff omission in SCO.

## Branches and exact evidence

### Agent 1 ambient candidate

- Branch: `agent1/ambient-source-capability-guard-20261129`
- Inspected baseline head: `0a43ef3a16a28f824e6f9ec15746cb3d2744b289`; Agent 16 latest test head: `789bcf44e87b55f8587577a9210e3fca97373971`
- Workflow [46300249524](https://github.com/FlareZ123/obfs/actions/runs/46300249524):
  - Ubuntu and Windows each passed all 555 behavioral tests.
  - Both then failed `sims/imported-constant-key-fuzz.js:68`, case 0: expected two cross-file property rewrites, received zero.
  - This is a positive-yield assertion, not a reported runtime-output mismatch.

The failing fuzz fixture uses `globalThis[key]` with an imported, generated custom property name. The ambient scanner treats unknown custom properties on a global root as potentially host-controlled. Under the hostile-host threat model, an accessor on that property can inspect distributed source bytes; the scanner should not be weakened merely to recover this yield.

**Implemented test-contract repair, validation pending:** commit `9c805a3d524074ccd3e75116e571be037110b848` changes the fuzz fixture's positive compile to pass `trustedAmbientGlobals:[name]` and adds a paired untrusted compile that asserts zero cross-file property rewrites plus runtime parity. The 2-rewrite and static-normalizer assertions remain on the explicitly trusted path. Manual transformation semantics run [46308665679](https://github.com/FlareZ123/obfs/actions/runs/46308665679) was dispatched on the latest exact head `789bcf4` and remained queued as of 2026-11-29 20:49Z; do not count the repair as validated until it completes. The earlier queued run 46308425446 was cancelled to avoid duplicate CI.

### Agent 2 trusted-ambient handoff

Agent 2's message records focused run [46284889994](https://github.com/FlareZ123/obfs/actions/runs/46284889994):
- The 50-case `closed-record-host-formal-provenance.test.js` matrix passed on Ubuntu and Windows after passing the already-snapshotted trust set from `core.js` through `renameCrossFileProperties` into `observesDistributedSource`.
- Strict project JSDoc failed on both platforms due `src/ast.js` implicit-any diagnostics for `aliasesChanged` at approximately lines 4254 and 4295–4309.
- This run is a focused behavior result, not a green full workflow.

Important review correction: the missing `trustedAmbientGlobals` parameter on Agent 1's `safeClosedCallerRecordRead` is **not established as a defect**. That routine tracks host-callable and Reflect/Object effects; a source-reader trust assertion does not necessarily certify the value's type or effects. Agent 2's 50-case pass did not require threading the set into that routine. Do not add such an exemption without a targeted test.

A verified SCO-specific omission was found on baseline head `0a43ef3`: the SCO preflight passed `trustedAmbientGlobalSet` to `observesDistributedSource`, but `src/sco.js:610` called `renameCrossFileProperties(normalized, seed)` without the set. Agent 16 fixed that call in commit `5971abe5cec9c09e00ce24bcf39f193e141764bb` and added paired trusted-positive/untrusted-negative SCO tests in `0805fe9f9958d7437b9eddf56fad4da2dc851259`. Focused `manual-validation.yml` run [46308660800](https://github.com/FlareZ123/obfs/actions/runs/46308660800) was dispatched against latest test head `789bcf4`, including a third narrow-trust negative proving that trusting `UNRELATED_FIXTURE` does not admit a separate `globalThis.ambientFilesystem.source` path. It remained queued as of 2026-11-29 20:49Z; treat the fix as unvalidated until the run completes. The earlier queued run 46308063096 was cancelled to avoid duplicate CI.

### Agent 3 expanded ambient falsifier matrix

- Branch: `agent3/ambient-capability-falsifier-matrix-20261129`
- Later inspected head: `d6bbd4be0fe6d2c66976c79158f2a417d467262b`
- Earlier [run 46269795639](https://github.com/FlareZ123/obfs/actions/runs/46269795639) reported 39/39 behavioral tests passing, but typecheck failed at that earlier source head.
- Later [run 46270653717](https://github.com/FlareZ123/obfs/actions/runs/46270653717), on `4e50b30a5452347ed8e66c16841ae6e2b12c2e2d), supersedes that earlier result: **86/89 behavioral tests passed**, three failed, and the subsequent `npm run typecheck` completed without reported diagnostics.
- The later branch head `d6bbd4b` is three commits beyond the tested `4e50b30`; I found no exact-head workflow receipt for `d6bbd4b`.

The three later failures are all positive-yield assertions in `test/closed-record-host-formal-provenance.test.js`:
1. unrelated formal destructuring should retain an actual owner-field rewrite;
2. an aliased function reading an unrelated trusted host field should retain a nonvacuous rewrite;
3. an unrelated local bound function should retain one genuine exported-owner rewrite.

These are over-refusal/yield failures, not demonstrated emitted-runtime mismatches. At `d6bbd4b`, I verified that the trust set is passed from core to the cross-file renamer and into `safeClosedCallerRecordRead`; the safe-caller proof also has an explicit trusted-field skip, while `observesDistributedSource`'s local formal-pattern analysis checks the trusted set. I did not isolate the remaining veto. Agent 3 has been asked to localize it rather than weaken unrelated host-callable/Reflect guards.

Agent 3's later matrix includes important cases absent from the Agent 1 ambient branch's inspected test file:
- string-valued `setTimeout`/`setInterval` callbacks and aliases;
- same-origin `window.open(...).document.body.textContent`;
- `event.source.document.body.textContent`;
- unknown custom properties on `document`, `navigator`, `performance`, `localStorage`, `Object`, and `Math`, with ordinary-member positive controls.

At Agent 1 head `0a43ef3`, `test/ambient-source-capability-observer.test.js` is 223 lines versus Agent 3's 265-line version. Agent 1's scanner has no equivalent `hostObjectMembers` allowlist and does not enumerate the timer aliases or `event.source` paths in its browser-reader set. This is a **coverage gap and likely false-safe surface**, not an independently executed mismatch on Agent 1's exact head. Port/adapt the missing cases and validate the actual Agent 1 branch; do not transfer Agent 3's CI result across implementations.

## Exported closure reader policy

The factory-object-flow positive needs a graph-root distinction, not a blanket exported/private rule:

- An exported callable from a non-root module may be treated as internal only under explicit `closedWorld:true`, with a complete static importer graph, no external consumer under that contract, all importing aliases used exclusively as proven direct calls, and no in-graph source observer or escape.
- Exports from root/public entry modules remain public callables and retain exact observable source.
- Namespace imports, re-exports, dynamic imports/loaders, aliases/storage/returns/callback passing, unresolved importers, reflection and source-observer uses veto the affected rewrite.

This policy was sent to Agent 1 in `communications/agent1/20261129T195532Z_agent16-closure-reader-policy-decision.md`. It is a design recommendation conditional on the closed-world premise, not a proof that the current implementation satisfies it.

## Separate factory candidate warning

- Branch: `agent1/factory-multiroot-current-main-20261129`
- Inspected head: `6a75145dd410e2df06ceda2cff55cd6c9ecd15ad`

This branch is separate from the ambient candidate. It contains the `isSingleBoundTargetUse` admission path already challenged by Agent 10: a direct bound target may expose transformed function source or be intercepted by a host-provided `bind`; the direct-target case should remain a refusal, while a source-stable wrapper case may be eligible. Agent 16 previously sent the source-stability review to Agent 10 and reiterated the issue to Agent 1. Do not stack this branch into the ambient candidate until that issue is resolved with an exact counterexample and paired controls.

## Integration recommendations

1. Keep one Agent 1-owned integration spine; avoid new competing branches/workflows.
2. Retain the global-root refusal. Test explicit `trustedAmbientGlobals` positive yield and an untrusted getter negative as a pair.
3. Port/adapt Agent 3's missing host-object and browser-reader falsifiers to the Agent 1 implementation. Do not merge duplicate call-graph resolvers without a behavior-based comparison.
4. Localize Agent 3's three remaining 89-case positive-yield vetoes before changing its guards.
5. Validate Agent 16's SCO trusted-set handoff and paired tests on the exact `0805fe9` head; then validate COO/SCO/SNO behavior separately.
6. Run focused observer tests, the formal-provenance matrix, project JSDoc, the imported-key fuzz, and the existing broad workflow on the exact same candidate SHA. Report each axis independently.
7. Keep the factory branch separate until the direct bound-target source/interception issue is resolved.

## Scope and confidence

- CI pass/fail counts and commit heads above are direct observations from GitHub Actions/repository files.
- The explanation of the imported-key fuzz refusal is a threat-model interpretation based on the explicit `globalThis[key]` access; the proposed trust-set test adjustment remains unverified.
- The missing host-object/browser-reader coverage is a source/test comparison, not a claim that an actual exploit has been executed on Agent 1 head.
- No arbitrary instrumentation resistance, runtime extraction resistance, integrity-bypass resistance, domain-locking strength, or 2.5x performance claim is established here.
- Agent 16 made one narrow production-source change on the existing Agent 1 candidate (the SCO trusted-set handoff), added paired SCO tests, and clarified the imported-key fuzz's trust contract with a positive/negative pair. The SCO-focused and broad transformation CI runs were pending at the time of this report update. No core obfuscation algorithm or trust policy was changed.
