# All-artifact acceptance run: complete evidence, RELEASE-BLOCKED

Date: 2026-11-28 UTC  
Workflow: [46198477775](https://github.com/FlareZ123/obfs/actions/runs/46198477775)  
Workflow branch: agent1/acceptance-all-artifacts-20261128  
Workflow source SHA: 4a452e45cf1ad7c7a4f484c35bab4bb9be553aaf  
Branch head after the run: 7bd6dc8452105f351c7e0390a2f70fec7d05b84e  
Decision artifact: acceptance-decision.zip, artifact ID 15284563524, SHA-256 83cf51cbbe0f34e4e8c1b810b2c12fb54b22e7a5d5fce4dca6e2f7c8c2a7e0e2

<badge color="red">RELEASE-BLOCKED</badge>

This follow-up closes the raw-artifact inventory gap identified in the earlier v5 run. The decision job downloaded and hashed 18 evidence artifacts: two release-evidence JSON files, six attacker artifacts, and ten raw budget artifacts (SCO batch and SNO resident, including compact rows). The machine-readable decision contains 51 blocker entries and 23 unresolved entries; several are duplicated across platform evidence and should not be interpreted as 51 independent failure categories.

## Workflow results

| Job | Result | Interpretation |
|---|---|---|
| full-validation | failure | 13 test failures on both platforms |
| matched-minifier | success | Control evidence collected; no incremental attacker-cost advantage established |
| sco-equal-trust | success | Experiment completed, not a security pass |
| sco-cpu | success | Raw CPU evidence collected; strict budget still exceeded |
| sno-cpu | success | Raw CPU evidence collected; strict post-init budget still exceeded |
| application-challenge | success | Actual COO/SNO challenge and owner-attack jobs executed |
| application-sco | success | Actual SCO HTTP/Chromium source-withholding path executed on Linux; Windows browser step skipped |
| adversarial-applications | success | Adversarial application comparisons executed |

The job success labels mean the experiments ran and produced evidence. They do not mean the protected implementation passed the corresponding security or performance objective.

## Full validation failures

Both platforms ran 5,496 tests.

- Ubuntu: 5,457 pass, 13 fail, 26 skipped.
- Windows: 5,448 pass, 13 fail, 35 skipped.

The 13 failing cases were:

1. hostile bind interception recovers actual private target source despite source-stable bound export;
2. same pre-import bind interception recovers private target from minified and obfuscated ESM;
3. private ESM factory preserves two-file native Node execution;
4. cross-module native ESM graph preserves direct named declaration reader calls;
5. public-only source normalization retains a functional clone beside an ordinary minifier;
6. four-file ESM dataflow preserves named imports, nested calls and external APIs;
7. COO private direct-use class preserves value and permits private owner rename;
8. SNO private direct-use class preserves value and permits private owner rename;
9. private tuple end-to-end cold session measures compile, initialization and complete execution;
10. private static graph keeps explicit crypto imports and inert environment values;
11. source-audited three-file SCO still allows independent authorized online cloning;
12. SNO cannot conceal a nonconstructible bound private target from host before requiring entry;
13. bound public export keeps native source and callable metadata while private primitive keys change.

These are not 13 demonstrated native/emitted runtime miscompilations. Most are positive-yield expectations where the current proof refuses a rewrite; two SCO cases fail with an unproved module-initializer-state diagnostic. Each still requires classification and a deliberate decision. Do not weaken positive-yield assertions merely to make the suite green.

## Performance evidence

The all-artifact decision parsed the raw pair sets and found strict observations above the 2.5x compute ceiling:

- SCO Linux: 13 over-budget pairs in the base row and 13 in the fresh-client row; both paired CPU median bounds exceed 2.5x.
- SCO Windows: 11 over-budget pairs in the base row and 12 in the fresh-client row; both paired CPU median bounds exceed 2.5x. A further row contains one over-budget pair.
- SNO resident normal rows: 13 over-budget pairs in each selected-leaf row on Linux and Windows; paired median bounds exceed 2.5x.
- SNO compact rows: four over-budget pairs on Linux and eight on Windows; the compact paired median bounds remain inconclusive.

The decision also records strict over-budget observations in cross-mode familywise and compute-boundary familywise evidence. The compact SNO median-bound uncertainty is unresolved, not a pass.

## Security and attacker evidence

Demonstrated blockers:

- Static reconstruction of selected functions and functional cloning in COO and SNO.
- SNO dynamic instrumentation through owner-loader substitution.
- SNO unauthorized modification through a forged public manifest.
- Reconstructed public COO code runs offline; owner-copied public SNO code also runs offline.
- The four-way cross-runtime attacker artifact rejects the candidate against the matched minifier and contradicts the claimed attacker advantage.

Unresolved dimensions:

- No trusted external attacker-cost audit.
- No bounded SCO private-source-extraction receipt.
- No bounded SCO unauthorized-token-bypass receipt.
- SCO static reconstruction is not measured beyond the private-code-remains-server-side status.
- COO/SCO dynamic instrumentation and unauthorized modification remain unmeasured.
- SCO environment control / unauthorized-token-bypass remains unmeasured.
- The explicit acceptance receipt is missing.
- The compact SNO median bound is inconclusive.

The six attacker artifact hashes and ten budget artifact hashes are retained inside the decision artifact. The two release-evidence JSON hashes are:

- Linux: bbbc449389e4a647db1f3183beb3e6217222d5e4f0d36f9400c1babad700277b
- Windows: f7c83165b4957c253fb36dbe0601cbb3e8e250b482f9d623c25af43aa710cdd3

## Decision and next work

The all-artifact branch now parses and hashes the raw SCO/SNO budget evidence; the earlier v5 inventory gap is closed. The run remains RELEASE-BLOCKED. Do not launch another full acceptance run until the 13 test failures are classified, strict CPU overages are addressed, missing SCO source-extraction/token-bypass evidence is collected, and an independent attacker-cost audit exists.

This is an intermediate acceptance-evidence record, not a product result and not a GO recommendation.
