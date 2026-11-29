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


## Real Chromium source-observer validation

A browser integration case now compiles only the private factory-owner module in COO, then loads that emitted module from an external page module that was deliberately not supplied to the obfuscator. The page host calls the exported reader and inspects read.toString(). Native and emitted DOM text must match exactly: 41:function read(){return privateRead();}. The test also requires two property rewrites and no original field labels in the emitted module.

- Browser test commit: 9cdeede75000d5291a9131f614ee352c71008965, expected-value correction 806fb52720e72377a7715526bac7524beb7dc95e.
- Real Chromium run: [46221603054](https://github.com/FlareZ123/obfs/actions/runs/46221603054). Its 'Run live browser integration suite' step succeeded and logged 'Chromium PASS: factory-closure source parity 41:function read(){return privateRead();}'. The overall manual-browser workflow is **not green**: a later independent step, 'Demonstrate hostile browser interception of a bound private function target', failed; subsequent if:always evidence steps completed. Do not treat this as a full browser-suite pass.
- This demonstrates browser execution plus external host observation of the exported wrapper source. It does not demonstrate resistance to an attacker instrumenting the private helper or reading the emitted module source.


## Static attacker recovery control

The positive test now also feeds each emitted file set to sims/attacker-token-normalize.js (normalizeDistributedFiles). In every mode the independent static normalizer recovers both renamed property labels (2/2), and the normalized files still execute to 22 while the exported read wrapper source remains unchanged. This is an explicit negative security result: these property aliases are statically recoverable and must not be counted as resistance to static reconstruction.

- Validation: [focused run 46221756519](https://github.com/FlareZ123/obfs/actions/runs/46221756519), source head d55deb7adab1dd94467770c8e9bd66a0a972355c; Ubuntu and Windows both succeeded, including the property-normalizer assertions and JSDoc checks.
