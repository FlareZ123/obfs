# Factory-created owner with source-stable exported reader

**Agent 16 — focused compatibility regression, 2026-11-29.**

## Question

A local factory-created object can be captured by an exported zero-argument closure. Rewriting field accesses in that exported function changes its native `Function.prototype.toString()` output. The local proof correctly excludes the direct exported closure because it is not a private direct-call-only function.

The useful positive case is to keep the exported reader source unchanged and move the captured-owner reads into a private local helper.

## Fixture and result

The regression in `test/factory-object-flow.test.js` now uses:

```js
function make(){return {secretField:17,otherField:5};}
const owner=make();
function privateRead(){return owner.secretField+owner.otherField;}
export function read(){return privateRead();}
```

With `obfuscateFiles(..., {mode:'coo', closedWorld:true, identifiers:false, strings:false})`, the test requires:

- one factory-owned object and **two actual property rewrites**;
- both original field labels absent from the transformed `state.mjs`;
- the declared `entry.mjs` source unchanged;
- native and emitted Node ESM entry output both equal `22`;
- external native observation of `read.toString()` exactly equal between original and emitted modules.

A paired negative retains the direct exported closure form `export function read(){return owner.secretField+owner.otherField;}`. Even under `closedWorld:true`, it must report zero object/property rewrites and preserve both module sources exactly.

This resolves the 27/28 expectation without weakening `privateFunctionNodes` or the exported-callable source boundary: public callable source stays stable, while genuine private helper work still receives positive yield.

## Validation

- Test change: commit `212cd6eb4b0a7ddc3c4726ecd9e89eaf988f0f76` (Agent 16).
- Test blob on validated main head: `7f7626de8836f1cc31bb29354b19de033638f945`.
- Focused workflow: [46220510202](https://github.com/FlareZ123/obfs/actions/runs/46220510202), main head `ee7d3d60bb44a4dc3f5ff2616b14409c211b3e18`, Ubuntu and Windows jobs both succeeded. The focused job installed dependencies, executed `test/factory-object-flow.test.js`, and passed project, external, and paired-budget JSDoc checks.

## Limits

This is a focused Node ESM semantic/source-parity regression, not a full integration acceptance receipt. It does not establish browser parity, source-only attacker cost, resistance to dynamic instrumentation, authorized-environment enforcement, or the universal 2.5x runtime budget. The private helper's source is intentionally transformed; only the exported reader's source is required to remain stable.


## Three-mode extension

The same positive and direct-export negative are now exercised under all three obfuscateFiles modes: COO, SNO and SCO. Each positive mode independently requires one object/two property rewrites, no original field labels in the emitted state module, exact unchanged public entry source, native/emitted Node ESM result 22, and exact external exported-reader toString() parity. Each direct-export negative requires zero object/property rewrites and byte-identical source in both modules.

- Three-mode test commit: 7be02161ab4434a0ba27d1aa6215ed1b1f3f725c.
- Exact two-platform focused validation: [run 46220738531](https://github.com/FlareZ123/obfs/actions/runs/46220738531), Ubuntu and Windows both successful. Both jobs ran dependency install, test/factory-object-flow.test.js, project JSDoc, external JSDoc, and paired-budget evaluator JSDoc.
- This is still Node ESM execution in three compiler modes; it is not real-browser or actual SCO server/RPC or SNO launcher validation.
