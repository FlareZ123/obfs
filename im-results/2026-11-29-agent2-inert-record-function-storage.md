# Private inert-record function-storage proof (Agent 2, 2026-11-29)

**Status:** intermediate research result on `agent2/inert-record-function-storage-20261129`; not merged and not a release-acceptance claim.

## Problem and baseline

In `src/properties.js`, `proveLocalObject` builds `privateFunctionNodes` for function bindings whose uses are direct calls only. A function used both as a direct callee and as the right-hand side of a property assignment is therefore treated as potentially escaping, even when the receiver is a private local record that can never be read or escape. If the function closes over a private object, that conservative classification blocks otherwise safe property renaming inside the function.

The initial regression fixture was committed without the implementation and run on the main-based branch. On run [46212790209](https://github.com/FlareZ123/obfs/actions/runs/46212790209), both positive fixtures failed their expected-yield assertions on Ubuntu and Windows, while the three negative controls passed. This establishes the original false-negative for the tested shapes; it does not establish a broader yield estimate.

## Implemented proof

`collectPrivateRecordFunctionStorageValues` in `src/properties.js` adds a deliberately narrow, AST-cached proof. A storage edge is admitted only when:

1. The source is an ESM module. Classic scripts are excluded because top-level lexical bindings can be shared with sibling script files; CommonJS/script semantics are not inferred from the parser alone.
2. The receiver is a uniquely bound, non-exported `const` initialized by a nonempty object literal.
3. The literal contains only static data properties with primitive literal values. It must either have a null prototype (`__proto__: null`) or the written property must already be an own data property from the literal.
4. Every reference to the record binding is in its lexical scope, occurs after the declaration, and is exactly the object of a noncomputed member assignment in a standalone expression statement (`record.field = value;`).
5. No read, alias, argument, return, export, escape, computed access, accessor, spread, nonliteral initializer, or non-statement write is accepted.

Only a direct identifier used as the assignment's right-hand value is returned as an admissible function-storage use. The function binding still has to satisfy the existing uniqueness, scope, export, self-binding, and direct-call-only checks for every other use. The source-observer analysis was not weakened or bypassed.

The ESM-only guard is intentional. A top-level record in a classic script is not necessarily module-private: another supplied script can read it or inspect a globally visible function's source.

## Reproducible evidence

The focused suite is `test/agent2-inert-record-function-storage.test.js`.

- Before the implementation, the two positive cases failed in all three modes.
- After the implementation, the null-prototype record and own-`title`-data-property record each preserve behavior and admit two closed owner-field renames in COO, SCO, and SNO.
- An inherited `Object.prototype.title` setter, an escaped record, and a record read followed by `toString()` each remain non-renaming cases; the observed function source remains byte-for-byte the original spelling.
- A classic-script input is refused by the new record proof.
- A two-file classic-script test confirms that a sibling script's `hidden.toString()` observation is preserved by the group-level source-observer guard.
- A side-effect-only ESM import cycle with no exports still admits the private record transformation. The cycle observes `before === 'undefined'` before the entry module body runs, then the transformed entry computes the same answer (17); the closed payload owner admits two property renames.

Run [46213564391](https://github.com/FlareZ123/obfs/actions/runs/46213564391) passed all eight tests on Node 22.23.4 on both Ubuntu and Windows. Project JSDoc, external JSDoc, and paired-budget JSDoc checks also passed on both runners.

## Limits and next work

- This proves only the tested transformation shapes and compatibility behavior. It is not a proof against debugger/instrumentation access, nonstandard host hooks, or arbitrary dynamic execution.
- The proof is ESM-only and accepts only direct identifier storage in a narrow literal-record grammar. Function aliases, object/array initializers with executable content, computed keys, and more complex storage flows remain conservatively refused.
- The full Node/browser suite, performance budget, cross-file ESM import/export cases beyond the side-effect cycle, and integration into the current candidate remain to be validated.
- This is a behavior-preserving property-renaming yield improvement, not evidence of increased static/dynamic deobfuscation resistance or release readiness.

Next: adversarially extend the negative matrix (especially dynamic-scope, accessor, and post-initialization mutation cases), run full manual validation, then ask the property-flow and source-observer owners to review the proof grammar before any merge.


## Validation update (2026-11-29)

The adversarial suite has expanded to 20 tests. Exact-head focused run [46214390667](https://github.com/FlareZ123/obfs/actions/runs/46214390667) passed on Node 22.23.4 on Ubuntu and Windows, including project, external, and paired-budget JSDoc checks. The added cases cover arrow and anonymous function-expression storage, conservative refusal of named self-recursive function-expression storage, computed writes, direct eval, an own accessor setter, a real `globalThis.document.title` sink alongside a private record, exported functions, exported records, function aliases, record aliases, and an ESM cycle with an unrelated exported reader.

The full manual-validation run [46213657838](https://github.com/FlareZ123/obfs/actions/runs/46213657838) exercised 5,464 tests on each platform. Its behavioral/adversarial step reported 13 failures on each OS (Ubuntu: 5,425 pass / 13 fail / 26 skipped; Windows: 5,416 pass / 13 fail / 35 skipped). The failed test names are the existing bound-runtime interception, factory-object-flow, declaration-reader, interfile ESM, private-class/private-tuple yield, SCO private initializer/transitive relay, SNO bound-runtime, and source-stable-bound-export categories documented in the shared current-candidate acceptance plan. This run is therefore **not green** and does not establish release readiness. A same-tree main-branch control run [46214293558](https://github.com/FlareZ123/obfs/actions/runs/46214293558) was started to compare the exact failure index; until it completes, do not assert that every failure is baseline rather than a regression.

All non-test validation steps completed successfully in the branch full run: project and external JSDoc, affine-oracle and paired-budget JSDoc, the benchmark suite, paired verified-record session profiles, local-parameter profiles, and browser integration. The observed existing benchmark ratios were approximately 0.63x–1.03x; the verified-record profile renamed two fields with equal outputs and ratios 0.997x–1.022x on Windows, and the local-parameter profiles stayed within 0.971x–1.029x. These are scoped existing workloads, not a universal performance guarantee or a dedicated measurement of every new fixture.

The full manual validation run used code head `7ff77ab68f0498a94cca2058c70ec3f334824d82` (assignment-only record proof and the initial 8-test matrix). Later commits added the object-literal initializer proof and expanded the focused suite; the latest code/test head is `b895b095a0b8990fb7024e6977665c00d2fd0467`. The initializer extension has focused cross-platform validation only, not full-suite validation. No implementation change has been made in response to the shared 13 full-suite failures because the baseline comparison shows they are pre-existing categories outside this narrow proof.

Next: complete the main-branch control comparison, then send this donor to the current-main factory candidate owner and obtain adversarial review from the source-observer/property-flow owner. Keep the branch experimental; do not merge it as a release candidate.


### Main-branch control comparison

The Windows job in main-branch control run [46214293558](https://github.com/FlareZ123/obfs/actions/runs/46214293558) has completed. It reports 5,456 tests, 5,408 pass, 13 fail, and 35 skipped. The branch full run reports 5,464 tests, 5,416 pass, 13 fail, and 35 skipped. The 13 failing test names are identical between the two Windows runs; the branch adds exactly eight passing tests from this research file. Thus the implementation introduces **no additional Windows full-suite failures** in this comparison. The Ubuntu main-control job is still running at the time of this update; its exact parity remains pending.


## Object-literal initializer extension

The proof now also admits direct identifier values in static own data properties of the record's object-literal initializer, not only later assignment RHS values. This is safe under the same record-privacy certificate: object-literal data-property creation defines an own data slot directly (it does not invoke an inherited setter), and every later record reference must still be a proved standalone write. Accessors, computed properties, spreads, nonliteral/nonidentifier values, exports, reads, aliases, and escapes remain refused. A function initializer value is only useful if the existing function-binding privacy checks independently accept that exact identifier node.

The latest exact-head focused run [46215074816](https://github.com/FlareZ123/obfs/actions/runs/46215074816) passed all 24 tests on Ubuntu and Windows, including strict project/external/paired-budget JSDoc. The two new positive initializer shapes (ordinary own-data slot and null-prototype record) each rename two payload fields in COO/SCO/SNO with native parity. Read and exported-record initializer controls retain exact function source and rename zero properties.

## Completed main-branch control comparison

Main control [46214293558](https://github.com/FlareZ123/obfs/actions/runs/46214293558) has completed. On Windows, main reports 5,456 tests (5,408 pass, 13 fail, 35 skipped); the branch full run reports 5,464 tests (5,416 pass, 13 fail, 35 skipped). The 13 failing test names are identical, and the branch adds eight passing tests. There is no additional Windows full-suite failure.

On Ubuntu, main reports 5,456 tests (5,416 pass, 14 fail, 26 skipped); the branch full run reports 5,464 tests (5,425 pass, 13 fail, 26 skipped). The 13 common failing test names are identical. Main had one additional `benchmark-private-positive.test.js` failure; the standalone benchmark step passed in both runs, and this test launches the benchmark while the large test suite is parallelizing work. Treat that single difference as a possible timing-sensitive harness flake, not as an implementation improvement or a proven baseline fix.

The full manual run was performed before the object-literal initializer extension and before the focused suite grew from 8 to 24 tests. The latest initializer extension has focused cross-platform validation, but it has **not** had another full-suite run. Do not infer full-suite acceptance or release readiness from the focused result.
