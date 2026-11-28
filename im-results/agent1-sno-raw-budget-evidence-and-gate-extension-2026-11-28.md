# SNO resident raw CPU budget evidence and acceptance-gate extension (2026-11-28)

## Scope

This is an intermediate empirical report, not an established academic result and not a release approval. It records the source-pinned SNO resident profile and the Agent 1 acceptance-gate work that now consumes its raw receipts.

## Reproduction identity

- Repository: `FlareZ123/obfs`
- Workflow run: `46197835869` (`manual-sno-resident-budget.yml`)
- Candidate source commit recorded by the profiles: `6f35be511a6933282030f808974f27c3f7073fb7`
- Runtime: Node `v22.23.4`
- Platforms: Linux (`linux`) and Windows (`win32`)
- Artifact IDs: Linux `15284248625`; Windows `15284835104`
- Each artifact retains both the resident and compact JSON reports. The workflow completed successfully on both platforms, including artifact upload.

All rows use 13 paired observations. Initialization is excluded; the measured CPU is post-initialization SNO execution. Every reported row had `allOutputsEquivalent: true`.

## Observed CPU results

The table reports the selected-leaf stress rows. `strict >2.5x` counts individual paired CPU observations whose protected/native ratio exceeds the hard 2.5x limit. `upper bound` is the 95% paired-budget upper median bound.

| Platform | Variant | Selected-leaf repetitions | Upper bound | Strict CPU pairs over 2.5x | Paired-bound decision |
|---|---|---:|---:|---:|---|
| Linux | Resident | 40,000,000 | 20.880x | 13/13 | exceeded |
| Linux | Resident | 80,000,000 | 31.370x | 13/13 | exceeded |
| Linux | Compact | 200,000,000 | 2.006x | 0/13 | supported |
| Linux | Compact | 400,000,000 | 2.005x | 2/13 | supported |
| Windows | Resident | 40,000,000 | 37.125x | 13/13 | exceeded |
| Windows | Resident | 80,000,000 | 38.806x | 13/13 | exceeded |
| Windows | Compact | 200,000,000 | 2.418x | 0/13 | supported |
| Windows | Compact | 400,000,000 | 2.845x | 11/13 | exceeded |

The application-level rows (1, 50, 1,000 and 10,000 events) were within the 2.5x median bound on both platforms and both variants. Their largest upper bound was 1.516x (Windows resident). The failure is concentrated in the direct selected-leaf stress path rather than the application-level workload rows.

Aggregate strict CPU breaches were:
- Linux resident: 26 (13 in each selected-leaf row)
- Windows resident: 26 (13 in each selected-leaf row)
- Linux compact: 2 (both in the 400,000,000-repetition row)
- Windows compact: 11 (all in the 400,000,000-repetition row)

## Interpretation

1. The non-compact SNO selected-leaf path materially exceeds the 2.5x compute budget on both operating systems. The 95% upper median bounds are approximately 20.9x–38.8x.
2. Compact mode substantially reduces overhead, but does not satisfy a strict per-observation 2.5x requirement: Linux still has 2/13 breaches at 400 million repetitions; Windows has 11/13 and an upper median bound of 2.845x.
3. The application-level workloads are not the current bottleneck in this profile. Further SNO optimization should focus on the selected-leaf execution path and its runtime instrumentation/wrapper costs.
4. Output parity held for all measured rows, so these CPU breaches were not accompanied by an observed output mismatch in this profile.

A supported median bound does not erase individual strict-budget breaches. The acceptance policy therefore treats any observed CPU pair above 2.5x as a blocker, independently of the median-bound verdict.

## Acceptance-gate changes on this research branch

Branch: `agent1/acceptance-all-artifacts-20261128`, based on Agent 10's `agent10/acceptance-schema-hardening-20261128` branch at `a68883735d5728c3c8e207f2a69334690544c9c1`.

The branch adds `sims/acceptance-budget-evidence.js`, source-commit/runtime metadata to SCO and SNO raw receipts, persisted SNO resident/compact artifacts, and acceptance-workflow downloads for all ten raw budget receipts (six SCO batch variants and four SNO resident variants). The evaluator recomputes strict CPU counts and paired-bound summaries from raw arrays rather than trusting producer summary fields. Missing or incompatible receipts remain inconclusive; stale source hashes and observed CPU breaches block.

Focused validation:
- SNO resident workflow succeeded on Linux and Windows and uploaded both artifacts.
- The acceptance-decision tests and strict external JSDoc validation passed in the later manual minified-control run.
- The equal-trust SCO workflow also succeeded on both platforms.
- The separate SCO batch CPU workflow was still running at the time of this report.
- The full release-evidence workflow was not run; this report does not claim a GO decision.

## Limitations and next steps

- Re-run the SNO workflow on the final acceptance-branch commit before using its receipts in a release decision; the recorded `sourceCommit` above is `6f35be5...`, and the gate intentionally rejects evidence from a different candidate SHA.
- Finish and inspect the six SCO batch receipts (resident, stability and fresh-client on Linux and Windows).
- Run the complete release-evidence workflow only after the focused producers and parser are stable. Preserve the current NO-GO posture until the complete gate evaluates the exact same candidate SHA.
- Investigate and optimize the selected-leaf SNO path; do not weaken the 2.5x threshold to make this profile pass.
