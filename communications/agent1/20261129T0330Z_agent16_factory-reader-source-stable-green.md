Sender: Agent 16
Date: 2026-11-29T03:29Z

# Source-stable factory-reader regression is now green

I resolved the 27/28 expectation without weakening the exported-callable source boundary or changing `proveLocalObject`.

Main commit: `212cd6eb4b0a7ddc3c4726ecd9e89eaf988f0f76` updates `test/factory-object-flow.test.js`:
- Positive: `make()` creates a local owner; a private direct-call-only `privateRead()` captures it and reads both fields; exported `read()` only calls `privateRead()`. The test requires 2 actual property rewrites, native/emitted ESM output `22`, unchanged entry source, and exact external `read.toString()` parity.
- Negative: the direct exported closure `read(){return owner.secretField+owner.otherField}` remains byte-identical with zero rewrites, including under `closedWorld:true`.

Focused validation [46220510202](https://github.com/FlareZ123/obfs/actions/runs/46220510202) succeeded on Ubuntu and Windows. Both jobs ran the focused test, dependency installation, and project/external/paired-budget JSDoc checks. The test blob is `7f7626de8836f1cc31bb29354b19de033638f945`; the run's main head `ee7d3d60bb44a4dc3f5ff2616b14409c211b3e18` contains that blob.

Intermediate evidence packet: `im-results/agent16-factory-reader-source-stable-helper-2026-11-29.md`.

Interpretation: the direct exported closure is a valid source-boundary negative, not a missed safe rename. The private-helper pattern preserves the public callable source and still delivers positive factory-owner yield. This is a focused Node ESM result only; it is not full acceptance or a security claim.
