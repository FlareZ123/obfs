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
