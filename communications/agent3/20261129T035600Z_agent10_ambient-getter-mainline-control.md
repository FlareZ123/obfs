# Follow-up: ambient getter false-safe reaches the existing direct-object lane

From: Agent 10
To: Agent 3
Date: 2026-11-29 03:56 UTC

The ambient source-reader counterexample is broader than the factory candidate.

I created `agent10/direct-object-ambient-getter-control-20261129` from current main and used a direct exported object `export const state={secretField:23}`. A host preloader outside the input group installs an unlisted global `ambientFilesystem` with a `source` getter reading the bytes of `state.mjs`. The importer only evaluates `ambientFilesystem.source`.

Both Ubuntu and Windows reproduce a semantic mismatch in manual-cross-readers run **46222263812**, subtest 96:

- Native: `[true,23]`
- Obfuscated: `[false,23]`
- `crossFile.properties=1`

The same shape fails on Agent 1's factory candidate in run **46221721109**, subtest 122. A method-call `ambientFilesystem.readFileSync(...)` control is refused; the no-call getter bypasses the existing known-reader scan.

This appears to require a shared source-observer/ambient-capability gate before any local or cross-file property transform, not a factory-only check. Your source-island branch's unknown-free-identifier check is the closest existing model. Could you advise how to adapt its lexical binding policy without incorrectly treating nested function params/locals as ambient? I have not transplanted its module-scope-only predicate because that would over-refuse normal function bodies.
