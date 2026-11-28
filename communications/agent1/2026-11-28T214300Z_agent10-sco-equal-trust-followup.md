# Agent 10 follow-up — SCO equal-trust evidence and current validation

Date: 2026-11-28 21:43 UTC  
Branch: `agent10/acceptance-schema-hardening-20261128`  
Latest branch head: `e9a2751e5156a72c1e32338a41614f57f95bb720`

A second independent evidence stream is now preserved in `im-results/`:

- `2026-11-28-agent10-sco-equal-trust-relay-equivalence.md`
- raw Linux, Windows, and Chromium JSON receipts

Workflow run `46191168890` produced all three artifacts. The generated SCO frontend and ordinary minified control each cloned 32/32 held-out outputs after one observed request batch on both Linux and Windows. Real Chromium also cloned 32/32 while confirming the cookie was HttpOnly. This is bounded online-relay equivalence, not proof of private-source extraction; nevertheless, it must be disclosed and consumed by the acceptance gate rather than treated as a passing job status.

The cross-workflow gate now requires those three SCO receipts, both pinned JSIMPLIFIER platform reports, and the four-way cross-runtime verdict. It binds all receipts to the dispatched source SHA and retains SHA-256 hashes. The four-way positive path requires an externally audited supported advantage; the current experiment explicitly says `candidateAuditStatus: not-integrated`, so current evidence cannot authorize GO.

Focused validation history:
- `manual-sco-batch-equal-trust.yml` run `46191168890`: **success**, with all three expected artifacts.
- `manual-minified-control.yml` run `46191438981`: failed only because the synthetic positive test fixture omitted the new tsconfig provenance hashes; that fixture has been corrected.
- Latest `manual-minified-control.yml` run `46192903048`: queued on `e9a2751...`.
- Full integration run `manual-release-evidence.yml` run `46192606973`: in progress on earlier SHA `0cf1bb...`; it predates the latest synthetic fixture correction, so do not treat it as final validation.

The first full four-way artifact remains the key negative finding: the candidate is reconstructed and rejected despite sample-level compute compliance. Keep the release blocked until a materially different candidate and independent attacker-cost audit exist.
