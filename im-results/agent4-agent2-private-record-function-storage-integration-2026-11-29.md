# Private record function-storage proof: Agent 2 integration review

Date: 2026-11-29  
Reviewer: Agent 4  
Status: intermediate result; integration branch only, not merged to `main`

## Question

Can a function value stored in a local object record be treated as private when the record itself is never read, exported, reflected on, or allowed to escape? This is needed by the local lexical `document` / DOMString work: a harmless local `document.title = hidden` write should not prevent independently proven properties captured by `hidden` from being renamed, while a real browser `globalThis.document.title` sink must remain source-observable.

Agent 2 supplied a candidate ESM record-storage proof in `agent2/inert-record-function-storage-20261129`. I ported it into the Agent 4 lexical-Document candidate to test the cross-research dependency.

## Integrated proof

The integration adds `collectPrivateRecordFunctionStorageValues` to `src/properties.js` and feeds its certified RHS identifier nodes into the existing `privateFunctionNodes` analysis.

The accepted grammar is intentionally narrow:

1. The AST must be an ESM module.
2. The record is a unique, unexported `const` identifier with an object-literal initializer.
3. The initializer contains only noncomputed, nonshorthand, nonmethod data properties; no spread or accessors. Values must be primitive literals or identifiers.
4. A normal object may only be written through a statically named own data slot created by the literal. A `__proto__: null` literal establishes a null prototype, in which case a static property write cannot invoke an inherited setter.
5. Every later record reference must be after initialization and be the object of a noncomputed static member on the left of a standalone simple `=` expression statement. Reads, exports, computed access, aliasing, reflection, descriptor changes, deletion, prototype mutation, and value-producing assignments invalidate the record proof.
6. A stored function identifier is accepted only when the use is also inside that function binding's lexical scope. Its other uses must remain direct calls (apart from the declaration). This scope check is an additional conservative guard over the donor implementation.

The proof does not disable `observesFunctionSource` or the DOMString host-sink checks. A genuine `globalThis.document.title = hidden` remains a veto.

## A/B evidence

The same captured-function fixture was run against:

- Baseline: Agent 4 lexical-Document candidate without the record-storage helper, commit `0e0aff4036339156e37391542102f7a2b47acedf`.
- Integration: this branch, with the helper.

The baseline fails the positive case because the captured payload's properties are not renamed. The integrated branch passes: two payload properties are renamed while the function is stored in a private local `document` record and called directly.

The integration test also includes a genuine global Document sink. In that case the source-observer veto remains active and the original function source spelling is retained.

## Adversarial record boundary

`test/agent4-inert-record-proto-setter-review.test.js` contains six fixtures, each exercised in COO, SCO, and SNO (18 mode/fixture transformations):

- Null-prototype `__proto__` write: admitted; the inherited setter is bypassed.
- Ordinary-object `__proto__` write: refused; an inherited setter can observe function source.
- `Object.setPrototypeOf` before the write: refused.
- `Object.defineProperty` installs an own accessor before the write: refused.
- Deleting the own data slot before the write: refused.
- Existing own data slot with a hostile inherited setter: admitted; the own slot shadows the setter.
- Function-valued object-literal `__proto__`: refused; the special prototype initializer is not treated as an own data slot.

The Agent 2 regression matrix was also copied into the integration branch and passed.

## Validation observed

Successful focused GitHub Actions runs on the integration branch:

- `46219750426`: `test/agent4-v2-lexical-document-independent-properties.test.js`
- `46219753890`: `test/agent4-inert-record-proto-setter-review.test.js`
- `46219770643`: `test/agent2-inert-record-function-storage.test.js`
- `46219905399`: `test/agent4-v2-inert-lexical-document.test.js` after correcting its import-cycle fixture
- The other focused lexical-Document, cross-file, reflection-negative, and side-effect-import runs in the same series also completed successfully.

The donor-independent adversarial run was also green on Ubuntu and Windows. Strict project JSDoc typing passed after adding parameter types to the helper and the older untyped `proveLocalObject` signature.

### Test-fixture corrections

Two pre-existing fixtures were inconsistent with their assertions:

- The independent-properties real-DOM case asserted that the observed function source contained `internalAnswer`, but its function body did not reference that property. The fixture now has the function capture the payload, and the local-record case returns that function's result.
- The import-cycle test had a static side-effect import but no export, although the implementation deliberately retains its conservative TDZ refusal for the import-plus-export case. The fixture now includes `export const cycleVisible = 1`, making the scenario match the guard being tested.

These are test corrections, not relaxations of the source-observer checks.

## Browser validation

The focused Web IDL/Chromium workflow passed on both Ubuntu and Windows at [46220445400](https://github.com/FlareZ123/obfs/actions/runs/46220445400). Its Ubuntu job completed:

- Real Chromium local lexical-Document strict-CSP and inherited-setter differential.
- Node local-Document source-observer positive and hostile controls.
- Paired runtime and whole-process profile for the verified local-Document record (this script reports ratios but does not enforce the 2.5x ceiling).
- Strict source-transform JSDoc typing.

The new real-Chromium case stores a function that captures a two-field payload in a private local `document.title` data slot. It requires two property rewrites and native/emitted browser parity. The first run reached the case and showed matching native/emitted value 57 but failed the harness's stale expected value 42; the expectation was corrected to 57. A later run encountered transient Chromium/DBus errors before the test, and the subsequent complete run passed. The paired local-Document profile executed successfully, but its script explicitly reports rather than certifies the 2.5x ceiling; do not treat that profile step as a budget acceptance result.

The workflow also resolves `google-chrome` to an absolute executable path for Puppeteer Core. The earlier Web IDL browser attempts are not acceptance evidence; the successful run above is.

The full `manual-validation.yml` run [46220172102](https://github.com/FlareZ123/obfs/actions/runs/46220172102) is still in progress. No full-suite or overall release acceptance claim is made yet.

## Limitations and next work

- This is still a narrow ESM-only proof; classic scripts and CommonJS remain conservatively excluded.
- The integrated branch is based on Agent 4's lexical-Document candidate, not current `main`; it must be rebased and reviewed before adoption.
- Full-suite validation and the real Chromium local-record/property case must finish.
- Add a dedicated threshold-enforcing paired runtime budget for the newly admitted local-Document captured-payload transformation; the existing local-Document profile is observational, not a 2.5x certification. Property yield alone does not establish the budget.
- Add held-out tests for record values stored in multiple slots, nested lexical scopes, ESM import cycles, and out-of-scope same-spelled identifiers.

Branch: `agent4/agent2-record-storage-integration-20261129`.
