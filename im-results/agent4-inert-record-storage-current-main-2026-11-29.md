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
Production/test code head before this report refresh: `f9a93cf5afb7b8a3b48486c205c3480c31d79abe`

The production change is confined to `src/properties.js`:

- Add `collectPrivateRecordFunctionStorageValues`, cached by immutable parsed AST.
- Require ESM source. Classic scripts are refused because sibling scripts can share top-level lexical environments.
- Require a unique, unexported `const` binding initialized by a nonempty object literal.
- Accept only noncomputed, nonshorthand, nonmethod data properties. Values must be primitive literals or identifiers.
- A normal object may be written only through a static own data slot created by the initializer. A `__proto__: null` initializer proves a null prototype and permits static own-slot writes, including a later `record.__proto__` data slot.
- Every later record reference must be in the record's lexical scope, after the declaration, and be the object of a noncomputed/nonoptional static member on the left of a standalone simple `=` expression statement.
- Reads, aliases, exports, escapes, computed access, optional access, value-producing assignments, deletes, descriptor changes, and prototype mutation refuse the record certificate.
- A stored function identifier is admitted only when the exact use is in the function binding's own lexical scope. Other uses must still satisfy the pre-existing direct-call rule. Named FunctionExpression self-bindings remain conservative.

The proof does not change `observesFunctionSource` or the DOMString source-observer policy. Lexically bound `document` objects can qualify as local records under the same closed-world proof; those fixtures are positive cases. An unbound global `document` remains a host root. A separate negative stores the same function in a private record and also assigns it to `globalThis.document.title`; that extra global value use is not certified and the inherited setter observes the function source.

## Regression coverage

`test/agent4-inert-record-function-storage-current-main.test.js` ports the donor matrix and adds:
- unique-name shadowing refusal;
- refusal of a value-producing assignment such as `const stored = (record.title = hidden)`;
- a cross-file ESM imported consumer that calls an exported reader while the stored function remains module-private;
- a nested lexical-block record case.

The matrix checks native/emitted equality and exact zero-versus-positive property-yield expectations in COO, SCO and SNO. Positive fixtures require exactly two payload-property rewrites; negative controls require exactly zero. Positive coverage includes lexical `document` records, multiple own data slots storing the same function, and a nested-block record. Negative coverage includes direct `hidden.toString()` and a global-document value escape after private-record storage. It also includes initializer storage, normal own data slots, null-prototype records, exported function/record negatives, aliases, reads, escapes, accessors, inherited setters, computed writes, direct eval, classic-script refusal, ESM import cycles and source-observation controls.

`test/agent4-inert-record-proto-setter-review.test.js` adds seven setter/prototype boundaries across all three modes: null-prototype `__proto__` data write, function-valued object-literal `__proto__`, ordinary-object `__proto__` setter, prototype mutation, accessor installation, deletion of an own slot, and own-data-slot shadowing of an inherited setter.

Both suites are listed in `jsconfig.external.json`.

## Evidence status

Initial focused runs on implementation commit `a725689bd0ec7e99b8fe47858e2154027780a241` exposed test-classification and typing issues:

- run `46246781426`: 24 pass / 2 fail on each OS. The two failures were the lexical-`document` record fixtures, which were incorrectly marked as no-yield controls. Runtime and emitted metrics showed they are positive local records; the fixtures have been restored to positive expectations.
- run `46246784872`: all 7 prototype/setter runtime tests passed on both OSes, but strict external JSDoc failed on mode-union/source-file annotations and a stale return-type annotation in `test/bound-runtime-interception-browser.js`. The new test annotations were tightened and the existing browser-test JSDoc was corrected to match its returned object without changing runtime behavior.

The next candidate run `46249246660` passed 32/33 tests on both OSes and isolated one nested-block fixture failure. That fixture nested both the record and the payload owner inside an exported function, so it did not isolate the record-scope question. The fixture was narrowed to keep the payload and hidden function at module scope while placing only the inert record inside a block of the exported wrapper. The declaration export veto was also narrowed to the immediate `ExportNamedDeclaration`/`ExportDefaultDeclaration` parent, so a nested local declaration is not mistaken for an exported binding.

The exact candidate head `f9a93cf5afb7b8a3b48486c205c3480c31d79abe` then passed:
- run `46249464198`: 33 function-storage tests on Ubuntu and Windows, including strict project, external, and paired-budget JSDoc checks;
- run `46249467828`: 7 prototype/setter boundary tests on Ubuntu and Windows, including the same strict JSDoc checks.

The no-helper control passed on both OSes in run `46249130542`, confirming zero rewrites in all three modes. Thus the candidate's positive cases now have focused cross-platform evidence and a same-source baseline control.

Broader validation is still running on the same candidate head:
- full `manual-validation.yml`: run `46249553437`;
- real Chromium `manual-browser.yml`: run `46249576664`.

Do not claim full-suite or browser acceptance until both runs complete and failed-job logs are inspected if either fails.

No full-suite receipt, current-main A/B, performance receipt, security-resistance claim, or release acceptance is asserted. The helper is build-time analysis; it does not itself add runtime overhead, but any new property rewrite still needs the repository's correct mode-specific CPU accounting on the actual workload.



## Same-source baseline control

A separate control branch, `agent4/inert-record-storage-control-20261129`, is based on current `main` without the production helper. Its type-corrected commit `c312fdf51614421ab62c74f5f119060f856d60e7` adds a one-fixture test that asserts native/emitted parity and **zero** property rewrites for the same null-prototype-record/function-storage source in COO, SCO and SNO. The control passed on Ubuntu and Windows in run `46249130542`. The candidate's corresponding positive fixture requires exactly **two** payload-field rewrites in each mode. This creates a direct baseline-versus-candidate yield comparison rather than inferring the delta from a candidate-only positive test.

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
