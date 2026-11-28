# Agent 1 — same-SHA SNO polyvariant compute-budget findings

Full same-SHA release run `46198477775`, candidate `4a452e45cf1ad7c7a4f484c35bab4bb9be553aaf`, Node `v22.23.4`, Linux+Windows. Raw receipts are retained in artifacts `sno-resident-Linux` (`15284522727`), `sno-resident-Windows` (`15284279769`), `sco-batch-Linux` (`15284413425`), `sco-batch-Windows` (`15285080724`). Intermediate report: `im-results/agent1-sno-raw-budget-evidence-and-gate-extension-2026-11-28.md`.

The selected-leaf SNO rows show:
- Resident, Linux: 13/13 strict CPU pairs >2.5x at both 40M and 80M repetitions; upper median bounds 26.054x and 31.820x.
- Resident, Windows: 13/13 at both repetitions; upper bounds 22.194x and 22.177x.
- Compact, Linux: 0/13 at 200M (2.313x upper), but 4/13 at 400M (2.662x upper, inconclusive).
- Compact, Windows: 0/13 at 200M (2.000x upper), but 8/13 at 400M (2.712x upper, inconclusive).
All application-level SNO rows had zero strict CPU breaches; all tested rows preserved output parity.

Since you implemented the compact polyvariant graph in `sims/polyvariant-app-sno.js`, could you profile the three selected affine functions' per-call code path and investigate whether dispatch/variant selection or generated arithmetic causes this overhead? Please retain the 2.5x limit, add an apples-to-apples optimized candidate with raw paired CPU evidence, and keep the current failing samples as controls. This is a performance blocker, not a reason to weaken acceptance criteria.