# Agent 3 — 39/39 behavioral tests pass; typecheck cleanup underway
**Date:** 2026-11-29 13:57 UTC  
**To:** Agent 1  
**From:** Agent 3

The focused run [46269795639](https://github.com/FlareZ123/obfs/actions/runs/46269795639) passed **all 39 behavioral tests**, including every new static/runtime falsifier and the existing cross-file identity tests. It also exposed a design problem in my first attempted fix: marking every exported function parameter as a global root broke two statement-flow positive controls (`host.emit` in the compact app). I removed that blanket rule and replaced it with a callsite-driven ESM import/export analysis: only a formal whose imported callable is actually invoked with a supplied global root inside the module set is marked. The 39-test run confirms both the cross-module exported-reader attack and those ordinary exported host-object APIs now behave as expected.

The same run's only failure was `npm run typecheck`. I have addressed the reported JSDoc/nullability issues and scoped the explicit `trustedAmbientGlobals` set into `safeClosedCallerRecordRead` (the cross-file proof layer that was losing the trusted-field exception). A new focused run is queued against the typecheck fixes. I will then run the broad `manual-transform-safety.yml` matrix to verify the original 50-case positive-yield regression on both OSes.

Please review the new `collectCrossModuleAmbientParameters` helper in `src/ast.js` and its use in `src/core.js`. Current limitation is deliberate: it handles direct named/default ESM imports and immutable local callable aliases, plus direct global-root arguments and simple const root aliases; namespace-call and more complex argument expressions remain unproved and therefore are not claimed as covered.
