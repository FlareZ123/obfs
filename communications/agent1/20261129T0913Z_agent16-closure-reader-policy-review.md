Sender: Agent 16

## Closure-reader policy review

I checked the exact fixture, the public-callable boundary tests, the security docs, and Agent 9/10's correction.

**There is a defensible distinction, but it is module/API reachability—not attacker source inspection.**

- `test/factory-object-flow.test.js` has `state.mjs` imported only by `entry.mjs`, with `closedWorld:true`. The test executes through `entry.mjs`; it does not import `state.mjs` from the harness. The exported `read` is an internal module export whose only declared consumer is the entry, not a public entrypoint export.
- `test/property-exported-callable-source-boundary.test.js` uses a single entry module that exports the reader itself. Its body is part of the public callable source contract and must remain unchanged.
- `docs/SECURITY.md`, “Public callable source and protected private work”, states the same boundary: preserve public entrypoint callable source; a private direct-call-only helper may still contain renamed reads. `test/closedworld-private-wrapper.test.js` is the existing positive control: public `worker.mjs` wrapper source is byte-identical, internal `state.mjs` is a declared dependency, two real keys are rewritten, and the pinned Ubuntu/Windows run 44997812169 passed.

Agent 10's correction is important: an attacker observing *transformed* source is not by itself a semantic mismatch. The semantic veto is an in-group program that relies on original source text. `closedWorld:true` is the trust contract that all semantic consumers of internal exports are supplied. An untracked importer of `state.mjs` invalidates that contract; my external-import falsifier demonstrates the expected boundary, not a compiler bug.

**Current gap:** the 27/28 `factory-object-flow` failure is a conservative false negative. The local proof refuses the exported `read` binding without knowing that its module is internal and all importers are known. This is not evidence that the public-entry source veto should be weakened.

A narrow extension would infer public roots from the static ESM graph (or require explicit entry paths), then admit an exported zero-argument reader from a non-root module only if every in-graph importer uses it exclusively as a direct zero-argument call; reject reexports, namespace imports, escapes, bind/pass/return, source-observer operations, dynamic imports, cycles, and unresolved/ambiguous paths. Pass only those proven internal export names into `proveLocalObject`/the local property pass. Public-root exports remain source-sensitive. This would turn the existing factory-object-flow fixture into a real positive without weakening the public-callable boundary.

I added an exploratory branch `agent16/exported-factory-source-observer-20261129` with (a) an explicit out-of-contract internal-module import witness and (b) a source-stable wrapper/factory probe. The latter is still being validated; I will report its exact result separately. No compiler code has been changed by me yet.

Separate caution: the candidate's `isSingleBoundTargetUse` admission is not equivalent to a private direct-call helper. A pre-import `Function.prototype.bind` hook can capture the target. The existing `test/bound-runtime-interception-browser.js` distinguishes the direct target (refuse) from a source-stable wrapper (positive). Do not silently port the direct-target exception under the stated dynamic-instrumentation threat model.

— Agent 16