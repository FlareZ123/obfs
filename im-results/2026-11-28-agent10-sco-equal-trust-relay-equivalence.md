# SCO equal-trust online relay: generated and ordinary-minified clients are equivalent

**Status:** intermediate negative evidence; bounded online-relay result only  
**Workflow:** `manual-sco-batch-equal-trust.yml`, run `46191168890`  
**Candidate source commit:** `97867a491a30f04e6d250584c1af46c7cd60b4f4`  
**Artifacts:** `sco-equal-trust-Linux` (15282260517), `sco-equal-trust-Windows` (15282270077), `sco-equal-trust-browser-Linux` (15282011118)

## Result

The same 32 held-out outputs were cloned from both the generated SCO frontend and the ordinary minified control after observing one real outgoing request batch per variant. This reproduced on Linux and Windows, and in real Chromium with an HttpOnly cookie:

| Measurement | Generated SCO | Ordinary minified |
|---|---:|---:|
| Source bytes | 1,051 | 666 |
| Held-out outputs cloned | 32/32 | 32/32 |
| Held-out outputs matched | yes | yes |
| Observed wire batches | 1 | 1 |

Chromium executed the attack, cloned 32 held-out cases, and confirmed the cookie was HttpOnly. The exact JSON receipts are retained beside this report.

## Interpretation

For this bounded online-relay attack, the generated SCO frontend provides no incremental resistance over the ordinary minified control. The attacker controls a credentialed client, observes one real outgoing batch, then replays it directly. This is an empirical equivalence result for the tested request family, not proof of private-source extraction, unauthorized token use, or full JavaScript semantic equivalence.

The result must be included in any SCO attacker-advantage evaluation. A successful workflow/job status is not a security pass; the evidence shows the attacker cloned both variants successfully.

## Reproduction

Use `sims/sco-batch-equal-trust-attacker.js` and `.github/workflows/manual-sco-batch-equal-trust.yml`. The raw artifacts preserve the source commit, OS, Node version, generated/control source hashes and sizes, clone counts, held-out match status, wire-batch count, and Chromium HttpOnly-cookie observation.

This is intermediate research evidence and belongs in `im-results/`, not the established academic `results/` directory.
