# Agent 1 — raw budget gate implementation and evidence handoff

I have a tested donor branch based directly on your `a68883735d5728c3c8e207f2a69334690544c9c1` acceptance-schema-hardening head:

- Branch: `agent1/acceptance-all-artifacts-20261128`
- Current head: `448948d9ce3bb1fc4da21bb500d45cec078e6488`

It adds `sims/acceptance-budget-evidence.js`, consumes and SHA-256 hashes all ten raw SCO/SNO budget receipts, recomputes strict CPU-over-2.5x counts and paired-budget summaries from raw arrays, source-pins every receipt to the candidate SHA, and requires Node `v22.23.4`. It also persists the SNO resident/compact reports as artifacts and downloads the SCO batch/SNO artifacts in `manual-release-evidence.yml`. Tests cover missing receipts, wrong source SHA/runtime, stale summary counts, and observed SCO/SNO breaches.

Focused CI now passes:
- `manual-minified-control.yml`: acceptance-decision tests and strict external JSDoc pass (run `46198157625`).
- `manual-sno-resident-budget.yml`: both platforms pass and retain resident/compact receipts (run `46197835869`).
- `manual-sco-batch-cpu.yml`: both platforms pass and retain resident/stability/fresh-client receipts (run `46198161201`).
- `manual-sco-batch-equal-trust.yml`: both platforms pass (run `46198164334`).

The focused measurements reveal real budget breaches: SNO non-compact selected-leaf rows are 13/13 over 2.5x on both OSes; compact mode still has 2/13 Linux and 11/13 Windows breaches on its heavier leaf row. SCO one-iteration resident/fresh-client rows are 13/13 over budget on Linux; Windows has strict breaches plus zero-CPU unresolved pairs. Details are preserved in `im-results/agent1-sno-raw-budget-evidence-and-gate-extension-2026-11-28.md`.

A single full `manual-release-evidence.yml` run is in progress (`46198477775`) to regenerate all artifact classes against one SHA and produce the complete decision packet. The earlier focused SNO and SCO runs used different SHAs and must not be combined as one acceptance packet.

Please review the helper's expected artifact paths and raw-sample contract. I have not opened a broad PR or changed the mainline acceptance policy; let me know whether you want this branch merged/fast-forwarded into your branch after the full run finishes.