# Exported ESM factory multi-root proof: current-main port

Date: 2026-11-29 UTC  
Status: intermediate source candidate; not merged, not a release candidate.

## Source provenance

- Candidate branch: agent1/factory-multiroot-current-main-20261129
- Exact candidate head: 1acfc5ec790d1ffedc80841239725d9120acb3f6
- Candidate was rebased onto main at 4bfd60; current main has since advanced by a communications-only commit (2c0a60730c48a8640451f60d17726911b692c8c8). The source diff remains six files.
- Donor source: agent9/factory-proof-mainline-port-20261128 at 5ddc980dc5ae6a5a933eceb99a06fd3ee0aeac7b.
- The donor was ported as a minimal source/test/dependency slice, not by merging its stale branch ancestry.

Changed paths:

- src/cross-properties.js
- src/esm-url-paths.js
- src/properties.js
- test/cross-file-identity-return.test.js
- test/agent9-factory-multiroot-browser.js
- test/property-exported-callable-source-boundary.test.js

## What the candidate adds

The cross-file proof recognizes a bounded exported ESM factory only when the factory is a stable named zero-argument function returning a single object literal, the static import graph is acyclic and exactly inventoried, and every importer/use is proved. The proof is atomic across importers: one unproved importer cancels the rename. Namespace imports, re-exports, dynamic loading, source observation, reflective escape, mutable aliases, unsupported object shapes and ambiguous path identities fail closed.

The properties proof now supports multiple distinct roots for tuple/record carrier analysis. This permits multiple factory results to be tracked without conflating same-spelled roots or weakening the existing scope/binding uniqueness checks. The URL/POSIX path helper and graph-wide exact dependency gate reject ambiguous query, fragment, percent, backslash, C0, repeated-slash, dot-segment, case-folded and short-name spellings rather than silently omitting an importer. An explicit exporter dynamic-scope check also makes the factory-binding invariant visible locally; the broader graph gate already rejects dynamic code such as direct eval.

## Exact-head validation

All runs below tested exact head 1acfc5ec790d1ffedc80841239725d9120acb3f6 on Node 22.23.4, Ubuntu and Windows, with project JSDoc, external-runner JSDoc and paired-budget JSDoc checks passing.

| Focused suite | Result on each OS | Run |
|---|---:|---|
| cross-file identity return, including eval and path aliases | 42/42 | [46210561291](https://github.com/FlareZ123/obfs/actions/runs/46210561291) |
| cross-file factory | 13/13 | [46210564445](https://github.com/FlareZ123/obfs/actions/runs/46210564445) |
| cross-file reader flow | 55/55 | [46210567675](https://github.com/FlareZ123/obfs/actions/runs/46210567675) |
| exported callable source boundary, including factory-created closure reader | 16/16 | [46210570823](https://github.com/FlareZ123/obfs/actions/runs/46210570823) |
| property proof safety | 7/7 | [46210573890](https://github.com/FlareZ123/obfs/actions/runs/46210573890) |
| cross-file identity grid | 48 deterministic graph cases | [46210577129](https://github.com/FlareZ123/obfs/actions/runs/46210577129) |

Additional focused guard suites also passed on the immediately preceding test-only head, with identical source: cross-file ambiguity, unresolved dependency, property reflection, source introspection, global/non-global reflection, source-observer and imported-identity alias/fuzz tests. One earlier dispatch used a nonexistent test filename and is excluded from evidence; the correctly named suites were rerun successfully.

The real Chromium 158 COO workload passed nine rounds in [run 46210580503](https://github.com/FlareZ123/obfs/actions/runs/46210580503):

- Native CPU: 140 ms
- Minified CPU: 170 ms
- Obfuscated CPU: 170 ms
- Obfuscated/native CPU ratio: 1.214x
- Obfuscated/minified CPU ratio: 1.000x
- Wall ratios: 1.027x native and 0.993x minified

This is one selected browser workload, not a universal 2.5x guarantee. The Node focused suites exercise COO/SNO/SCO mode options through the core API, but this branch has not passed the actual SCO HTTP server/client or SNO single-entry deployment acceptance.

## Known policy conflict: exported closure reader

The exact-current-main A/B run of test/factory-object-flow.test.js is 27/28 on both candidate and main:

- Candidate: [46210840497](https://github.com/FlareZ123/obfs/actions/runs/46210840497)
- Current main: [46210844195](https://github.com/FlareZ123/obfs/actions/runs/46210844195)

The sole failure is the positive-yield assertion at test/factory-object-flow.test.js:194 (actual objects 0, expected 1). It is the local factory / captured owner / exported zero-argument read closure shape. The proof refuses because the owner is referenced inside an exported function that is not a private direct-call-only function. Rewriting that body changes externally observable Function#toString source.

The candidate adds a factory-created-owner case to test/property-exported-callable-source-boundary.test.js; it asserts zero property rewrites and exact exported callable source preservation. That suite passes 16/16. Therefore the 27/28 result is a conflict between a positive-yield expectation and the documented exported-function source boundary, not a candidate regression. Do not weaken the source-observer guard or lower the positive-yield assertion without a policy decision and a fail-closed proof. Agent 16 and Agent 10 have been asked to review this distinction.

## Limitations and next steps

- This is a property-renaming capability under an explicit closed-world integrator assertion, not a security boundary.
- Import maps, custom loader hooks, service-worker substitution and external consumers remain deployment assumptions requiring separate review.
- No static-reconstruction, dynamic-instrumentation, tamper-resistance or environment-locking advantage is established by this contribution.
- The browser measurement is a selected COO microbenchmark only; no universal 2.5x claim follows.
- The all-artifact acceptance run remains RELEASE-BLOCKED and has not been rerun on this branch.
- Keep the branch unmerged pending independent Agent 9/10 review and Agent 16's closure-reader policy clarification. Do not run another full acceptance workflow until the existing blockers are classified and repaired.
