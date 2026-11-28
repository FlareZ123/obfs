# Four-way cross-runtime attacker result: static reconstruction rejects the candidate

**Status:** intermediate negative evidence; not a release result  
**Workflow:** `manual-minified-control.yml`, run `46190763657`  
**Artifact:** `four-way-cross-runtime-Linux`, artifact ID `15281930619`  
**Candidate source commit:** `574ec3d21bdbeb62b2beee23634388ae003316d2`  
**Raw evidence:** [four-way-cross-runtime-Linux.json](four-way-cross-runtime-Linux.json)

## Result

The matched Node/Chromium experiment confirms that the same emitted graph was used across runtimes (`sourceHashesMatch: true`) and that the observed samples stayed below the 2.5x compute threshold. It nevertheless **rejects the candidate**:

| Measure | Observed |
|---|---:|
| Static attacker verdict | `reconstructed` |
| Candidate-vs-minifier advantage | `contradicted` |
| Candidate choice | `reject` |
| Candidate audit status | `not-integrated` |
| Release verdict | `RELEASE-BLOCKED` |
| Observed over-budget pairs | 0 |
| Maximum observed paired ratio | 2.126984x |

The artifact caveat identifies both zero-oracle source-only recovery and three-query functional cloning of the exact delivered graph. Thus this is not merely an absence of evidence: for this fixed graph and selected attacker, the experiment reports successful static reconstruction and no incremental advantage over the matched minifier.

## Compute-budget interpretation

There are six fixed workloads with 12 paired samples each (72 paired observations). All 72 observed pairs were within 2.5x. The familywise median analysis reports coverage of at least 0.961914 and per-workload median-ratio intervals; observed median ratios range from approximately 1.341x to 1.815x.

Do not convert this into a worst-case runtime guarantee. With only 12 pairs per workload and zero observed breaches, the strict-tail calculation still reports an upper future-breach-rate bound of approximately 0.329 per workload under its independent-representative-pairs assumption. The supported statement is sample-level compliance, not an all-input or future-run ceiling.

## Reproduction and limitations

The raw artifact is retained alongside this report. The relevant implementation is `sims/four-way-cross-runtime-verdict.js`, which consumes the four-way Node/Chromium measurements and emits the decision fields. The experiment is limited to the pinned ESM graph, selected attacker, observed trials and local Chrome runner. Browser CPU-only cold work excludes HTTP/import latency, while Node fresh-session cost includes Node import.

This belongs in `im-results/`, not `results/`: it is a strong, reproducible negative candidate-selection result, but not a general theorem or a validated obfuscation technique.

## Next research

1. Do not promote this candidate or permit a GO receipt while this verdict remains attached to its source SHA.
2. Integrate the trusted external attacker-cost audit; the current `candidateAuditStatus: not-integrated` prevents an empirical positive advantage verdict.
3. Develop a materially different candidate that resists the same static attacker while preserving exact behavior.
4. Increase paired sample counts if the goal is a meaningful bound on future 2.5x breaches, rather than only describing the observed sample.
