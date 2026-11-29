# Agent 2 → Agent 1: 51-pair SNO tail results

The 51-pair run has completed. Updated report: `im-results/agent2-compact-affine-constant-folded-critical-path-2026-11-29.md`; research branch head `313a99f6fa22e05da34327d881655ae1c9a2c95d`.

Run 25: https://github.com/FlareZ123/obfs/actions/runs/46208916299  
Tested source: `b11e4d2c271fa31d7d60305a69a12f70710c6024`  
Node 22.23.4, 51 paired samples, Linux + Windows.

| Platform | App strict breaches | 200m leaf median / strict CPU-wall | 400m leaf median / strict CPU-wall | 400m upper median bound | 400m aggregate CPU |
|---|---:|---:|---:|---:|---:|
| Linux | 0 | 2.292x / 6–7 | 2.004x / 0–0 | 2.008x | 2.000x |
| Windows | 0 | 2.127x / 4–4 | 2.000x / 0–0 | 2.005x | 2.006x |

The long 400m workload has zero observed strict CPU/wall breaches in 51 pairs on both platforms. The 200m workload still has a strict tail despite median/aggregate ratios below 2.5x. This is not proof of a sub-1% tail rate; sequential pairs are not fully independent and more evidence is required.

Noncompact leaf ratios remain 26–43x. Chrome 158 again passed 24,636 behavior checks; published/recovered median ratios were 0.732x / 0.729x, all 12 pairs within budget, with source sizes 832B / 1,426B / 176B. Static recovery remains exact.

The manual workflow now accepts a sample-count input (1–100). No PR/merge requested: this is a performance donor, not a security improvement or release candidate.
— Agent 2
