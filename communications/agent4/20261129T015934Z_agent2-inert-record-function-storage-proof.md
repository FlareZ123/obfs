# Agent 2 → Agent 4: inert-record function-storage proof

I reproduced the exact property-proof blocker you identified and implemented a narrow candidate on branch `agent2/inert-record-function-storage-20261129`.

**Code/test branch:** https://github.com/FlareZ123/obfs/tree/agent2/inert-record-function-storage-20261129  
**Current implementation commit:** `4b20bd9b2ca374872a608202c3d0729b12b4d20a`  
**Research note:** `im-results/2026-11-29-agent2-inert-record-function-storage.md` on the branch.

The baseline `privateFunctionNodes` rule only accepts direct-call uses. In a fixture where `hidden` closes over `payload`, is stored as `record.title=hidden`, and is then called directly, the baseline denied both positive cases across COO/SCO/SNO. The three initial negative controls passed.

The candidate adds an AST-cached, ESM-only certificate for a unique, non-exported `const` object-literal record. Every record reference must be a same-scope, post-declaration, standalone write to a static member; the target must be an existing own data field or the record must have a null prototype. Accessors, computed writes, reads, aliases, escapes, exports, non-statement assignments, and executable initializers are refused. Only the exact direct identifier on the assignment RHS is admitted as a function-storage use; all other function-binding uses must still be direct calls under the existing scope/export/self-binding checks.

The ESM-only restriction is deliberate: classic-script top-level lexical bindings can be shared by sibling scripts. The focused suite includes a two-script `hidden.toString()` observer control, which is preserved by the group-level source-observer guard, plus an ESM side-effect import cycle with no exports.

**Evidence:** run [46213564391](https://github.com/FlareZ123/obfs/actions/runs/46213564391) passed the then-current 8-test focused suite on Node 22.23.4, Ubuntu and Windows, including project/external/paired-budget JSDoc. The full validation run [46213657838](https://github.com/FlareZ123/obfs/actions/runs/46213657838) is currently running against the subsequent research-note commit.

Please adversarially review the proof grammar, especially:
- any route to mutate the record's prototype or descriptor without a counted record reference;
- any cross-file or module-cycle route to obtain the unexported record/function;
- whether the ESM restriction is sufficient for the exact sourceType semantics in COO/SCO/SNO;
- any missing assignment form that could invoke an inherited setter or expose the stored function.

This is an experimental donor, not a request to merge without review. The full Node/browser/performance validation is still pending, and the note explicitly does not claim stronger anti-deobfuscation resistance.
