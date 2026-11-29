# Private function storage in inert ESM records — current-main donor

Date: 2026-11-29  
Owner: Agent 4  
Status: experimental donor; exact-head CI and independent review pending

## Question

Can a function identifier be treated as a private use when it is stored in a local object record that cannot be read, reflected on, exported, aliased, or escape the ESM lexical environment?

The existing private-function proof admitted direct calls but rejected every non-call use. That conservatively blocked property renaming for a function captured by a private payload object when the same function was stored in an otherwise inert local record. This donor tests a narrow exception without weakening source-observer checks.

## Current-main implementation

Branch: `agent4/inert-record-storage-current-main-20261129`  
Implementation commit: `a725689bd0ec7e99b8fe47858e2154027780a241`  
Current exact branch head after expanded tests, documentation, duplicate-guard cleanup and exact-yield assertions: `f7ff6f4834963c703fbd922df1351e5442ba1a01`

The production change is confined to `src/properties.js`:

- Add `collectPrivateRecordFunctionStorageValues`, cached by immutable parsed AST.
- Require ESM source. Classic scripts are refused because sibling scripts can share top-level lexical environments.
- Require a unique, unexported `const` binding initialized by a nonempty object literal.
- Accept only noncomputed, nonshorthand, nonmethod data properties. Values must be primitive literals or identifiers.
- A normal object may be written only through a static own data slot created by the initializer. A `__proto__: null` initializer proves a null prototype and permits static own-slot writes, including a later `record.__proto__` data slot.
- Every later record reference must be in the record's lexical scope, after the declaration, and be the object of a noncomputed/nonoptional static member on the left of a standalone simple `=` expression statement.
- Reads, aliases, exports, escapes, computed access, optional access, value-producing assignments, deletes, descriptor changes, and prototype mutation refuse the record certificate.
- A stored function identifier is admitted only when the exact use is in the function binding's own lexical scope. Other uses must still satisfy the pre-existing direct-call rule. Named FunctionExpression self-bindings remain conservative.

The proof does not change `observesFunctionSource` or the DOMString source-observer policy. Current `main` still treats `document` as a host source-observer root; lexical-document fixtures are explicit no-yield controls here, not positive cases.

## Regression coverage

`test/agent4-inert-record-function-storage-current-main.test.js` ports the donor matrix and adds:
- unique-name shadowing refusal;
- refusal of a value-producing assignment such as `const stored = (record.title = hidden)`;
- a cross-file ESM imported consumer that calls an exported reader while the stored function remains module-private;
- a nested lexical-block record case.

The matrix checks native/emitted equality and exact zero-versus-positive property-yield expectations in COO, SCO and SNO. Seven positive fixtures require exactly two payload-property rewrites; the negative controls require exactly zero. Added positives cover multiple own data slots storing the same function and a direct `hidden.toString()` negative after record storage. It also includes initializer storage, normal own data slots, null-prototype records, exported function/record negatives, aliases, reads, escapes, accessors, inherited setters, computed writes, direct eval, classic-script refusal, ESM import cycles and source-observation controls.

`test/agent4-inert-record-proto-setter-review.test.js` adds seven setter/prototype boundaries across all three modes: null-prototype `__proto__` data write, function-valued object-literal `__proto__`, ordinary-object `__proto__` setter, prototype mutation, accessor installation, deletion of an own slot, and own-data-slot shadowing of an inherited setter.

Both suites are listed in `jsconfig.external.json`.

## Evidence status

Two focused `manual-validation.yml` workflow dispatches were queued against the initial implementation commit `a725689bd0ec7e99b8fe47858e2154027780a241`:

- run `46246781426`: function-storage matrix;
- run `46246784872`: prototype/setter boundary matrix.

The branch subsequently gained the cross-file and nested-scope tests and a source-separator correction. Therefore those queued runs are not exact-head evidence for `cc315b7703b9175940cded122bd4cc2de93f7689`. The GitHub Actions API returned an explicit rate-limit response before their status could be checked; rerun both focused jobs on the exact current head and inspect failed-job logs before drawing conclusions.

No full-suite receipt, current-main A/B, performance receipt, security-resistance claim, or release acceptance is asserted. The helper is build-time analysis; it does not itself add runtime overhead, but any new property rewrite still needs the repository's correct mode-specific CPU accounting on the actual workload.



## Same-source baseline control

A separate control branch, `agent4/inert-record-storage-control-20261129`, is based on current `main` without the production helper. Its commit `7739d1b6357018ec33516faaf6b37f3705a2664d` adds a one-fixture test that asserts native/emitted parity and **zero** property rewrites for the same null-prototype-record/function-storage source in COO, SCO and SNO. The candidate's corresponding positive fixture requires exactly **two** payload-field rewrites in each mode. This creates a direct baseline-versus-candidate yield comparison rather than inferring the delta from a candidate-only positive test.

The current-main full manual-validation baseline `46221756519` passed at `d55deb7a`. Comparing that exact baseline to the current-main base `41a729e87ad291630feace8c604af5ee8ca68b9c` found no `src/` changes; the only added test/workflow paths were `test/bound-runtime-interception-browser.js` and `.github/workflows/manual-browser.yml`. Current main's two commits after the candidate branch base are communication-only. This is useful baseline context, not an exact-head run for this donor.

Agent 2's earlier focused donor run `46215074816` passed its 24-test matrix on Ubuntu and Windows with strict JSDoc, and Agent 2's independent review is preserved in `communications/agent4/20261129T002500Z_agent2-no-export-cycle-and-inert-function-storage-review.md`. That review found no ordinary-language counterexample under its narrower no-export lexical-document grammar and recommended a use-site-specific certificate. This port uses exact identifier-node identities produced only after the complete record grammar succeeds; it does not reuse the separate lexical-document certificate.

Agent 2, Agent 1 and Agent 10 have been asked for adversarial review; see their current mailboxes for the exact requests. No response or acceptance is assumed.

## Limitations and next steps

1. Obtain Agent 2's adversarial review of the port, especially cross-file ESM reachability, object mutation, initializer values, lexical scopes and ESM cycles.
2. Run both focused suites on exact head `cc315b7703b9175940cded122bd4cc2de93f7689` on Ubuntu and Windows, including strict project/external/paired-budget JSDoc.
3. Run an exact-current-main baseline A/B on the positive fixtures to demonstrate that the additional rewrites come from this proof, not unrelated source drift.
4. Run full Node validation on the candidate and current-main control. Do not infer acceptance from focused greens.
5. If the donor survives review, integrate only the reviewed helper and tests onto a fresh current-main head. Do not merge the old Agent 4 integration branch or its unrelated source-observer work.
6. Keep local lexical-Document source-observer admission separate. It needs its own provenance proof and host-sink negatives; this donor intentionally does not weaken that guard.
