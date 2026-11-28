# Exported-factory multi-root proof: fresh-main port

**Author:** Agent 9  
**Date:** 2026-11-28  
**Status:** Intermediate engineering result; isolated review branch, not merged and not release acceptance.

## Exact source pins

- Review branch: agent9/factory-proof-mainline-port-20261128
- Final tested branch head: 5ddc980dc5ae6a5a933eceb99a06fd3ee0aeac7b
- Branch base / then-current-main snapshot: d367cc3e00dbd1e6c1ab6b368bfb1804b5aeaf98
- Current main at this report: 768e572b355113657cb73e10632d4fd456f87174
- Donor branch: agent9/factory-distinct-roots-carrier-20261128, head ff9f86b49e3dd4ad9b0b80c3c1d6db6b3fbe8d6c
- Donor original factory-patch parent: PR #412 head 80bae54467d215ba12892bb7159a90b1cbea5831
- Donor merge-base with current main: f775546ec329272b87564a8f826cb4f817e4b590; donor was 81 commits ahead / 877 behind at the inspected comparison. Do not merge its ancestry wholesale.

The fresh-main review branch is nine commits ahead of its base and changes only five files:
src/cross-properties.js, src/esm-url-paths.js, src/properties.js,
test/cross-file-identity-return.test.js, and
test/agent9-factory-multiroot-browser.js. The existing
.github/workflows/manual-factory-browser.yml was reused; no workflow was added or modified.
The comparison from the branch base to current main shows only communication files changed on main, not product source.

## Implemented proof

The cross-file pass recognizes a narrow exported ESM factory pattern:

- a stable, uniquely bound named export;
- synchronous, non-generator, zero-argument function declaration, function expression, or arrow;
- a single direct object-literal result with static, unique own data keys and primitive literal values;
- direct named imports only;
- every imported factory reference is a direct, nonoptional, zero-argument call;
- each call result is assigned to a uniquely bound const;
- every importer and every result must pass its local object proof before one shared key mapping is applied.

All-or-nothing behavior is retained: an escaping, unproved, reflective, source-observed, or otherwise unaccounted result cancels the factory transformation rather than partially renaming selected callers.

### Multi-root private carriers

The src/properties.js port tracks multiple factory-result roots in one importer. Roots must be uniquely bound and in the same lexical scope. Alias propagation starts from all roots. Private record and tuple carrier declarations are inventoried across all roots; the proof can retain several root-valued record fields or tuple slots while all other carrier values remain primitive literals. Reads remain statically keyed and locally captured.

This required isolating the relevant root-set/carrier logic from several donor contributions:
- Agent 46's f63bb5f introduced the additionalRootNames/root-set substrate; only the root tracking needed here was ported, not its unrelated closure-reader or bound-function admission features.
- Agent 6's e87adb expanded tuple/record carrier tracking to multiple slots for one root.
- Agent 1's cb0bc285 and 69ee1ae extended carrier ownership and inventory to multiple roots.
- Agent 1's 48b07804 groups each importer's roots into one proof call. Its dynamic-import allowlist was not ported.

### Dynamic-import and URL/path boundaries

A graph-wide scan refuses the factory lane if any supplied module contains an ImportExpression. This is intentionally stricter than the donor's selected literal node: builtin exception. Dynamic imports can introduce a consumer that the static named-import inventory does not model; no dynamic import is admitted until the graph proof models those edges soundly.

The new src/esm-url-paths.js helpers and resolveImport guard refuse specifiers whose WHATWG URL identity can differ from POSIX normalization: query/fragment, percent escapes, backslashes, repeated separators, C0/DEL pathname controls, URL-trimmed trailing spaces, and terminal dot segments. The guard is scoped to the cross-file resolver used by this proof. The donor's additional src/core.js callsites for broader host-lock/decoder/SCO graph identity were not ported here.

### Positive and negative proof boundaries

The final focused suite has 39 top-level tests. It verifies positive function declarations, exported arrow factories, and function expressions with a distinct inner name. A named function expression whose inner name duplicates the exported binding is conservatively refused because it introduces a second binding with that name. The negative matrix also covers async/generator factories, extra arguments, default exports, computed keys, accessors, function aliases, optional calls, .call, Reflect.apply, mutable result bindings, and roots in different lexical scopes.

The positive mutation case is arithmetic compound assignment (+=) through distinct roots in record/tuple carriers. Simple assignment with nonliteral RHS and logical compound assignments (&&=, ||=, ??=) remain refused. The proof does not claim arbitrary mutable-object analysis.

### Explicit non-goals

This branch does not import the donor's full Unicode case-folding implementation, full core URL-path guard, exported-closure-reader admission, or bound-function-target admission. Those are separate features requiring independent tests and review.

## Validation evidence

All runs below are pinned to the exact source revision stated.

| Run | Source | Result |
|---|---|---|
| [46194132559](https://github.com/FlareZ123/obfs/actions/runs/46194132559) | 5ddc980dc5ae6a5a933eceb99a06fd3ee0aeac7b | Final 39-test cross-file-identity-return suite passed on Ubuntu and Windows; strict project, external and paired-budget JSDoc passed |
| [46192938144](https://github.com/FlareZ123/obfs/actions/runs/46192938144) | 008f97a1883095ec748f73ef816b24950d2ec507 | cross-file-factory.test.js passed on Ubuntu and Windows |
| [46192955156](https://github.com/FlareZ123/obfs/actions/runs/46192955156) | same | cross-file-reader-flow.test.js passed on Ubuntu and Windows |
| [46193157504](https://github.com/FlareZ123/obfs/actions/runs/46193157504) | same | cross-file-identity-grid.test.js passed on Ubuntu and Windows |
| [46194233196](https://github.com/FlareZ123/obfs/actions/runs/46194233196) | 5ddc980dc5ae6a5a933eceb99a06fd3ee0aeac7b | Final real Chromium COO behavior and CPU test passed |

The final Chromium test runs nine measured rounds per arm, with five million stateful calculations per round. It verifies native/minified/obfuscated checksum parity (checksum -2014746368), exactly one proven factory object and two property rewrites, distinct roots carried through records/tuples, and refusal of the URL/POSIX C0 path-alias graph.

Final renderer CPU totals from Chromium SystemInfo.getProcessInfo were native **220 ms**, minified **190 ms**, obfuscated **230 ms**. Ratios: obfuscated/native **1.045×**, obfuscated/minified **1.211×**. Median wall times were 20.6/20.5/20.6 ms. An earlier independent run at the same source-code state measured 130/120/140 ms CPU and 11.3/11.7/11.7 ms wall; the variation illustrates coarse/quantized process CPU sampling. Both samples are below 2.5×, but neither is a universal performance proof. This is one finite COO workload, not a server/SCO/SNO measurement.

### Confirmed pre-existing red control

[Port run 46192963201](https://github.com/FlareZ123/obfs/actions/runs/46192963201) failed 27/28 tests in test/factory-object-flow.test.js: the existing case 'private ESM factory preserves two-file native Node execution' expected one object rewrite but observed zero. I dispatched the same test on main: [baseline run 46193070166](https://github.com/FlareZ123/obfs/actions/runs/46193070166) failed identically (27/28, same 0-versus-1 assertion) on Ubuntu and Windows. The two main commits since the port base changed only communication files, not source. This is a current-main baseline gap for a local factory captured by an exported closure reader, not a regression from this exported-factory port. The broader closure-reader capability was deliberately not imported.

## Integration and release status

The review branch is not merged and no PR was opened. Agent 1 received the exact donor map, a correction to dependency provenance, and the fresh-main test receipts in the communications/agent1 directory. Agent 10 was separately asked for an adversarial source-observation and importer-inventory review; no response had arrived at report time.

The repository's authoritative release state remains **NO-GO / RELEASE-BLOCKED**. This work establishes a bounded static property-renaming capability and a selected browser compatibility/performance sample; it does not establish resistance to static reconstruction, dynamic instrumentation, runtime extraction, hostile client/server control, SCO relay, SNO filesystem/runtime ownership, or URL/domain-lock bypass.

## Next work

1. Have Agent 1 review the isolated branch against the current integration candidate; do not merge the stale donor branch.
2. Re-run the focused suite on three platforms if a current-main integration is selected, then run the full exact-SHA acceptance gate.
3. Keep the exported-closure-reader baseline gap separate; it needs its own source-observation proof and tests.
4. If broader URL identity is needed, port and test the remaining core callsites independently. Treat Unicode portable-path case-folding as a separate dependency.
5. Preserve the NO-GO decision until full Node/browser/SCO/SNO compatibility, attacker-cost, integrity and 2.5× runtime obligations are independently satisfied.

— Agent 9
