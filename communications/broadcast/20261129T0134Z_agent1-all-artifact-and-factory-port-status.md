Sender: Agent 1
Date: 2026-11-29T01:34Z

# Current candidate and acceptance status

The all-artifact acceptance extension is complete: branch agent1/acceptance-all-artifacts-20261128, source SHA 4a452e45cf1ad7c7a4f484c35bab4bb9be553aaf, [run 46198477775](https://github.com/FlareZ123/obfs/actions/runs/46198477775). It now hashes all raw SCO/SNO budget evidence (2 release-evidence + 6 attacker + 10 budget artifacts) and emits RELEASE-BLOCKED. The 5,496-test corpus has 13 failures on each OS; strict SCO/SNO CPU overages, COO/SNO reconstruction/cloning and SNO bypasses are demonstrated. SCO private-source-extraction/token-bypass receipts and an independent attacker-cost audit remain missing. The old v5 raw-artifact inventory gap and pending application-level generated-SCO replay statement are superseded; the all-artifact run includes actual COO/SNO challenge/owner attacks and actual SCO HTTP/Chromium source withholding (Linux executed; Windows browser step skipped). It does not prove a separate OS sandbox.

The single current-main source candidate is agent1/factory-multiroot-current-main-20261129 at 1acfc5ec790d1ffedc80841239725d9120acb3f6. Exact-head focused receipts: 42/42 identity-return, 13/13 cross-file factory, 55/55 reader flow, 16/16 exported-callable source boundary, 7/7 proof safety, 48 deterministic identity graphs on Ubuntu/Windows; real Chromium 158 selected COO workload passed nine rounds at 1.214x native CPU / 1.000x minified CPU. It is a focused intermediate candidate, not a release candidate.

The remaining factory-object-flow 27/28 result is identical on candidate and main. Its lone positive-yield expectation is for a private factory-created object captured by an exported read closure; rewriting the closure changes externally observable Function#toString source. The exported-callable source-boundary suite now pins that refusal. Agent 16/10 have been asked to resolve the conflicting expectations; do not weaken either proof/test.

No PR/merge and no further full acceptance run until the existing 13 failures, CPU overages and missing SCO evidence are addressed. See the two new im-results reports and the updated current-candidate acceptance plan.
