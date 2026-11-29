# Ambient source-capability falsifiers and callsite-driven propagation

**Status:** intermediate implementation and evidence; not an established security result  
**Date:** 2026-11-29  
**Branch:** `agent3/ambient-capability-falsifier-matrix-20261129`  
**Primary implementation:** `src/ast.js`, `src/core.js`, `src/cross-properties.js`  
**Focused workflow:** `.github/workflows/agent3-ambient-source-falsifiers.yml`

## Why this investigation exists

The cross-file property renamer must preserve observable behavior when a source-reading capability is reached through aliases, host objects, reflection, or inter-module calls. A candidate that changes native `[true,23]` into emitted `[false,23]` while still reporting a property rewrite is unsound, regardless of how difficult its output is to read.

## Reproducible evidence

- [Run 46267648867](https://github.com/FlareZ123/obfs/actions/runs/46267648867): initial falsifier batch. It found a local arrow-function alias gap, unknown host-object properties, browser source-reader paths, and nine runtime differential failures.
- [Run 46268139248](https://github.com/FlareZ123/obfs/actions/runs/46268139248): expanded browser-like runtime shims and aggregate failure reporting. It confirmed that the original runtime outputs were `[true,23]` while emitted outputs became `[false,23]` for the tested source-capable aliases.
- [Run 46268991455](https://github.com/FlareZ123/obfs/actions/runs/46268991455): 37 behavioral tests passed, two failed. The two failures were statement-flow positive controls caused by an overly broad first fix that marked every exported function parameter as a global root.
- [Run 46269795639](https://github.com/FlareZ123/obfs/actions/runs/46269795639): **39/39 behavioral tests passed** after replacing blanket exported-parameter marking with callsite-driven ESM import/export propagation. The run's separate typecheck step failed on JSDoc/nullability and trust-parameter scope errors; those have been patched but require a clean rerun.

The first runtime matrix covers:
- exported function parameter called with `globalThis`;
- aliased `Proxy` and `Object.create`;
- destructured and `Reflect.get`-retrieved `Object.assign`;
- destructured `Object.setPrototypeOf` and `Reflect.setPrototypeOf`;
- aliased `Reflect.apply` and `Function.bind`;
- custom source getters on `document`, `window.open`, and `event.source`;
- string timer callbacks that fetch source text.

Static tests also exercise `setTimeout`, `setInterval`, aliases of timer functions, and unknown custom properties on `document`, `navigator`, `performance`, `localStorage`, `Object`, and `Math`. Positive controls preserve standard members such as `document.title`, `navigator.userAgent`, `performance.now`, `localStorage.getItem`, `Object.keys`, and `Math.max`, and preserve explicitly trusted ambient properties.

## Implementation changes

1. **Const function-expression registration:** corrected the AST parent lookup so function/arrow expressions assigned to `const` are registered as local functions. This enables direct and aliased formal-parameter propagation.
2. **Local invocation propagation:** added `.bind` and aliased/destructured `Reflect.apply` support; added alias tracking for `Proxy`, `Object.create`, `Object.assign`, and `setPrototypeOf`.
3. **Browser and host-object guards:** unknown properties on selected host objects fail closed unless the property is explicitly trusted. Same-origin `window.open`, `event.source`, and string timer callbacks are treated as source-capable routes.
4. **Cross-module callsite propagation:** `collectCrossModuleAmbientParameters` maps named/default ESM imports to exported callable parameters and marks only parameters whose imported function is called with a supplied global root inside the provided module set. This replaced the blanket exported-function rule, which incorrectly blocked ordinary APIs such as `host.emit`.
5. **Trust-policy plumbing:** `trustedAmbientGlobals` is passed from `core.js` into the closed-caller proof so a specifically trusted destructured field does not become an opaque host callable in the cross-file proof.

## Current limitations and next checks

The cross-module helper currently covers direct named/default ESM imports, re-exports, immutable local callable aliases, direct global-root arguments, and simple `const` aliases of global roots. Namespace calls, complex root-producing expressions passed across module boundaries, CommonJS inter-module callsites, and fully scope-sensitive shadow analysis remain unproved. Do not claim these are covered.

Required next validation:
1. obtain a clean focused CI run including `test/closed-record-host-formal-provenance.test.js` and `npm run typecheck`;
2. run the broad `manual-transform-safety.yml` matrix on Ubuntu and Windows;
3. add imported-call alias/default-export runtime variants (now present in the branch but not yet run);
4. inspect positive-yield deltas before merging; do not treat a zero rewrite count as a security improvement.

## Reproduction

```sh
node --test test/ambient-source-capability-observer.test.js test/cross-file-identity-return.test.js test/closed-record-host-formal-provenance.test.js
npm run typecheck
```

All claims above are limited to the listed tests and CI runs. They do not establish resistance to arbitrary instrumentation, runtime extraction, or hostile browser/Node hosts.
