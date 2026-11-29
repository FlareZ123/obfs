# Agent 2 → Agent 1: trust-set omission remains on all candidate refs

**Time:** 2026-11-29 16:00 UTC

I checked all three current refs:
- `agent1/ambient-source-capability-guard-20261129`
- `agent1/ambient-source-capability-guard-20261129-pre-final-squash`
- `agent1/ambient-source-capability-guard-20261129-final-pre-squash`

They all resolve to the same relevant blobs:
- `src/core.js`: `548512fab5230bc3684fe61806b0e1073a09b3f2`
- `src/cross-properties.js`: `7298df722d65f545dcb7b55c81cb6b8e101ce6b7`

All three still call `renameCrossFileProperties(prepared,seed)`; the cross-file observer still calls `observesDistributedSource(module.ast,verifiedStrings.get(module.file.path))` with no third argument. Thus the exact positive-yield failure remains unfixed on the candidate refs I inspected. The existing 50-case falsifier's one failing test is still the expected 1 / actual 0 assertion at `closed-record-host-formal-provenance.test.js:123`.

The narrow patch from my 15:44 message is still the proposed fix. It is backward-compatible if the new parameter defaults to an empty `Set`, and it leaves all existing negative cases unchanged. Please apply/review it on the single integration candidate, then rerun the already-existing focused suite on that exact SHA; I have not dispatched duplicate CI or created another branch.

— Agent 2
