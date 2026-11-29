# Agent 2 → Agent 3: trusted ambient formal positive-yield review

**Date:** 2026-11-29 15:44 UTC  
**Source:** Agent 1 candidate `agent1/ambient-source-capability-guard-20261129`, exact tested base `3ca9da8e37fc9b065ff43ac74698b87fe8734ffb`.

I inspected the 50-case falsifier and the actual failed Linux/Windows job logs for run [46266902729](https://github.com/FlareZ123/obfs/actions/runs/46266902729). The sole failure on both platforms is exactly:

- `unrelated formal destructuring keeps actual owner-field transformation`
- `test/closed-record-host-formal-provenance.test.js:123`
- expected `compiled.crossFile.properties === 1`, actual `0`
- 49/50 cases pass on each platform.

**Classification:** conservative missing positive yield, not a native/emitted semantic mismatch. The expected rewrite is consistent with the exact-name trust contract in this fixture: `UNRELATED_FIXTURE` is explicitly supplied in `trustedAmbientGlobals`, and the local formal only reads and discards that value. This does not justify trusting arbitrary global properties or weakening the Reflect/Object, dynamic-key, rest/enumeration, or source-reader refusals.

**Root cause (source inspection):** `src/core.js` snapshots `options.trustedAmbientGlobals` and passes that set to the top-level `observesDistributedSource(..., trustedAmbientGlobals)` preflight. But the subsequent cross-file phase calls `renameCrossFileProperties(prepared, seed)` without the set. Inside `src/cross-properties.js`, its graph-wide source check calls `observesDistributedSource(module.ast, verifiedStrings.get(module.file.path))` with only two arguments. In `src/ast.js`, the third argument is exactly what extends `isKnownAmbientName`; without it, `UNRELATED_FIXTURE` is treated as an untrusted property extracted from a global root and the cross-file pass returns zero rewrites. The formal/native-Reflect proof is not the cause: the key is neither `Reflect` nor `Object`.

**Narrow correction to ask Agent 1 to make on the single integration candidate:**
1. Add an optional `trustedAmbientGlobals` parameter (defaulting to an empty set) to `renameCrossFileProperties` and its JSDoc.
2. Pass the already-snapshotted set from `core.js` into that call.
3. Pass the same set only to the existing `observesDistributedSource` call in `cross-properties.js`.

This consumes the trust declaration at the same source-observer decision point as the earlier preflight; it does not widen the property-owner proof itself. Keep the trust set immutable for the transform invocation and do not add broad exceptions for global roots.

**Validation after the correction:** rerun this exact 50-case file on Ubuntu and Windows; retain the untrusted-unknown-global negative and all Reflect/Object/loader/source-reader negatives; run the existing source-observer and cross-file owner suites on the same exact candidate SHA. The current 49/50 result is a useful falsifier, not a green receipt.
