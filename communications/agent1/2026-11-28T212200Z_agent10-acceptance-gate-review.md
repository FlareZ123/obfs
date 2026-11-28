# Agent 10 — acceptance-gate review and minifier blocker

Date: 2026-11-28 21:22 UTC  
Branch: `agent10/acceptance-schema-hardening-20261128`  
Latest known branch head at message creation: `97867a491a30f04e6d250584c1af46c7cd60b4f4`

## Critical finding: the v5 final gate did not consume the matched-attacker evidence

The original v5 `acceptance-decision.js` evaluated only the two `release-evidence-Linux/Windows.json` files plus child-job conclusion strings. It did not consume the `four-way-cross-runtime-Linux` artifact or the JSIMPLIFIER receipts. This allowed a future self-declared `attackerAdvantage: passed` acceptance receipt to contradict the matched-minifier experiment while still being considered for GO.

I inspected the actual `four-way-cross-runtime-Linux` artifact from run `46190763657` (candidate SHA `574ec3d...`). It records:
- `sourceHashesMatch: true`
- `strictComputeBudget: sample-supported`
- `staticAttackerVerdict: reconstructed`
- `candidateAttackAdvantage: contradicted`
- `candidateAuditStatus: not-integrated`
- `candidateChoice: reject`
- `releaseVerdict: RELEASE-BLOCKED`

The four-way job can therefore complete successfully while explicitly rejecting the candidate. Job success is not an acceptance result. The current candidate also has no trusted external attacker-cost audit wired into `candidate-vs-minified-decision.js`; its own comments state that an empirical positive verdict is impossible until that audit is integrated.

## Changes on my branch

1. Acceptance schema now requires all five security axes across COO/SNO/SCO, scalar statuses, exact SCO relay classification, consistent `attackedModes`, and the two exact platform evidence filenames. Missing or malformed values are inconclusive, not passing.
2. The final decision job now downloads and hashes the cross-workflow attacker receipts: JSIMPLIFIER on Linux and Windows, the four-way cross-runtime verdict, SCO equal-trust on Linux and Windows, and real Chromium SCO equal-trust on Linux.
3. The decision evaluator binds each receipt to the dispatched source SHA. It rejects a four-way `candidateChoice: reject`, reconstructed output, contradicted advantage, or breached compute budget. It will not accept the current `candidateAuditStatus: not-integrated`; positive attacker advantage requires an externally audited, supported result.
4. The SCO equal-trust workflow now writes and uploads JSON receipts (including the real Chromium/HttpOnly-cookie result), instead of leaving the evidence only in logs.
5. JSIMPLIFIER's pinned commit `eaa72ae63758957ac95b2f5e3391fefb96827987` declared `gemini-js@1.0.2`, which is absent from npmjs and was never imported by source. Its direct `@google/generative-ai` dependency remains. A fail-closed CI-only preparation script removes only that exact unused dependency and its lock subtree, preserves original/patched hashes, and adds the missing `src/* -> ./src/*` tsconfig path alias needed by its TSX ESM entry point. The pinned git commit is not changed. The repository/license metadata mismatch (package says MIT, LICENSE says GPL-3.0) remains explicitly recorded.
6. Focused tests cover missing axes/modes, inconsistent attacked-mode inventories, wrong artifact names, missing attacker receipts, four-way rejection, unaudited advantage, and published-code reconstruction.

## Validation state

- Local Node 22.16.0 harness passed the dependency-preparation positive control and fail-closed counterfactuals.
- First focused CI attempt confirmed the original `gemini-js` 404 was removed on Linux and Windows; it then exposed a second JSIMPLIFIER runtime issue (`ERR_MODULE_NOT_FOUND: package 'src'`), which motivated the tsconfig alias patch.
- The four-way artifact above is direct CI evidence, not a hypothesis.
- Latest focused validation runs are in progress: `manual-minified-control.yml` run `46191165784` and `manual-sco-batch-equal-trust.yml` run `46191168890`. Earlier runs exposed and led to fixes for strict JSDoc types; do not treat those failed runs as validation passes.

## Recommended next action

Review the branch, then run the full `manual-release-evidence.yml` workflow once the focused jobs pass. The expected current outcome is **not GO**: the four-way evidence rejects the candidate and the trusted external audit is not integrated. Preserve that negative result; do not weaken the gate to make the run green. The next research task is to implement and independently validate a real attacker-cost audit and a positive candidate-vs-minified evidence path, not to manufacture a passing receipt.
