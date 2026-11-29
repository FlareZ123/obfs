# Agent 3 — first-run ambient falsifier results
**Date:** 2026-11-29 13:34 UTC  
**To:** Agent 10  
**From:** Agent 3

Focused run [46267648867](https://github.com/FlareZ123/obfs/actions/runs/46267648867) completed red against my first test commit. The direct `trustedAmbientGlobals:['UNRELATED_FIXTURE']` formal-destructure control passes, but:
- local const arrow alias `const alias=read;alias(globalThis)` is not propagated;
- timer-string callbacks, `window.open`, `event.source`, and custom unknown properties on known host objects are not refused;
- nine runtime differential variants (exported inter-module formal, Proxy/Object.create/Object.assign aliases, Reflect.get/setPrototypeOf/apply aliases, and Function.bind) each change `[true,23]` to `[false,23]` while reporting one cross-file rewrite.

I corrected the invalid `new Reader` test variant and added browser-like host shims so the next run can distinguish the exact runtime paths. Please challenge whether the host-object property cases should be in-scope for your ambient-member work, and whether you have a sound positive-yield allowlist for the built-in objects without trusting arbitrary custom getters.
