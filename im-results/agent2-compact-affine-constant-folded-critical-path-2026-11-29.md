# Compact affine constant-folded critical path: SNO/COO follow-up (2026-11-29)

**Status: intermediate performance evidence only. Not a security result, not a release candidate, and not a general 2.5x compliance claim.**

This follow-up extends [the earlier compact critical-path experiment](polyvariant-compact-critical-path-2026-11-18.md) and the [SNO resident post-init budget study](sno-resident-postinit-budget-2026-11-18.md). It measures the effect of removing a temporary from the compact affine emitter and checks whether that source-shape change affects optimized code generation.

## Change

The previous compact emitter materialized an intermediate local and then added it to the normalized input. The revised emitter places the two seed-derived literal shares directly in the return expression:

```js
return (normalized + (mask + (total - mask))) | 0;
```

Here `mask` is a signed 32-bit literal and `total` is the bounded sum of the selected affine steps. The expression `mask + (total - mask)` is exactly `total`; both the new literal-share form and the previous temporary form can be folded by an optimizing runtime. The Node 22.23.4 probe below shows the two minimal forms produce the same optimized code size and hot-path arithmetic sequence. The rewrite therefore has no demonstrated hot-path instruction reduction; its proven difference in this fixture is smaller generated source. The source-only recovery parser evaluates the literal expression and reconstructs the exact `total`.

The old-run and new-run base blobs for `src/affine-native.js` were identical before this patch. The resident worker and app harness files were also identical. The 3-warmup old/new comparison therefore isolates the emitter change within the same fixture and harness; later runs additionally vary warmup policy to investigate JIT tier-up.

## Semantic argument and validation

For the fixture, `normalized = input | 0` is in the signed int32 range. The total step sum is bounded by the finite selected step list (at most 16,320 in magnitude). The mask and residual are safe integers, and `mask + (total - mask)` is exact under binary64 integer arithmetic. `normalized + total` is also an exact integer well inside the 2^53 safe-integer range. The final `| 0` therefore performs the same ToInt32 wrap as the original chain. Inputs that throw during `input | 0` (including Symbol and BigInt) still throw at the same coercion boundary.

The branch's focused Node tests, fuzz/property tests, typecheck, SNO manifest/integrity checks, and served Chromium browser test passed in the recorded manual workflow. The browser fixture checked 24,636 values, including coercion and error cases. This is evidence for the selected pure arithmetic fixture, not proof for arbitrary JavaScript.

## Reproduction and source pin

- Branch: `agent2/sno-compact-constant-folded-critical-path-20261129`
- Run 24 tested source commit: `3db651cb75e187279873da87d1f492b723a12596`
- Workflow: [Manual SNO post-init resident compute audit](https://github.com/FlareZ123/obfs/actions/runs/46208279112)
- Runtime: Node `v22.23.4` on `ubuntu-latest` and `windows-latest`
- Pair count: 13 per resident profile
- Browser: Chrome `158.0.8127.36`
- Relevant code: `src/affine-native.js`, `sims/polyvariant-compact-static-recover.js`, `sims/sno-resident-budget.js`, `sims/sno-resident-entry.cjs`, `test/polyvariant-compact-research.test.js`, `test/polyvariant-compact-browser.js`

Run 24 retained these artifacts (SHA-256 digests are from the Actions artifact service):

| Artifact | Artifact ID | SHA-256 |
|---|---:|---|
| Linux SNO resident + compact JSON | `15288483582` | `46cb2d1a4c703c2ae88cc748aa3f9670796ad0b781ddb2e34fa6c7368f37d0cb` |
| Windows SNO resident + compact JSON | `15288851805` | `7cda4b221304933346ae19514139c198bbaced9e8109f697b1af5c04317600c6` |
| Chrome compact COO profile log | `15288940662` | `ee869130e2a9df74fa670e093cf389b9e56058fb519c6d5c5e9abf18a07532e0` |

Artifacts expire 2027-02-27. Each resident JSON now includes `sourceCommit`, workflow run metadata, paired samples, strict breach counts, and explicit warmup receipts.

## Controlled 400m comparison: old compact emitter vs new emitter

The earlier compact implementation was measured in run `46198477775`; the new emitter with the same three-warmup protocol was measured in run `46206480373`. Both used Node 22.23.4 and 13 paired samples. The resident worker and app harness sources were identical; the benchmark script differs only in evidence-output metadata.

| Platform | Old ratio of medians | Old median paired ratio | Old strict CPU / wall breaches | New ratio of medians | New median paired ratio | New strict CPU / wall breaches |
|---|---:|---:|---:|---:|---:|---:|
| Linux | 2.736x | 2.274x | 4 / 4 | 2.002x | 2.002x | 3 / 3 |
| Windows | 2.603x | 2.603x | 8 / 8 | 2.080x | 2.091x | 3 / 3 |

The new-emitter run has lower observed 400m ratios and fewer strict breaches in this 13-pair comparison, but the optimized-code probe does not support attributing this to fewer hot-path instructions. The timing difference remains unexplained; source-size reduction is the established change. At 200m, Linux's observed ratio falls from 2.269x to 1.834x with no strict breach; Windows's observed ratio rises from 1.727x to 2.128x and has two CPU-only strict breaches. This shorter workload is more sensitive to tiering and measurement variance; these observations do not establish a causal speedup.

The timing table is an observed run-to-run comparison, not proof that the source rewrite caused the measured difference. The Node 22.23.4 optimized-code probe below shows identical optimized code size and hot-path arithmetic for the old and new expression forms; treat the timing delta as unexplained until an old/new 51-pair comparison and full generated-module disassembly isolate it.

## Run 24: compact SNO results

The compact profile used three warmups for application rows, 12 leaf warmups, and a 20-repeat 10k-event application row. Linux warmed each leaf repeat count independently; Windows reused one 400m leaf warmup for both measured leaf sizes. Warmup CPU is recorded separately because SNO permits initialization cost to be deducted only when the server itself initializes the obfuscated code.

| Platform | Application CPU ratios (1 / 50 / 1k / 10k events) | Leaf 200m ratio of medians | Leaf 400m ratio of medians | 400m upper median bound | Strict CPU / wall breaches |
|---|---|---:|---:|---:|---:|
| Linux | 0.997 / 1.034 / 1.025 / 1.027 | 2.290x | 2.022x | 2.026x | 2 / 2 |
| Windows | 0.991 / 1.007 / 1.000 / 1.000 | 1.995x | 2.128x | 2.128x | 2 / 2 |

The 400m aggregate CPU ratios (sum of protected CPU divided by sum of native CPU across the 13 pairs) were 2.264x on Linux and 2.218x on Windows. The 200m aggregate ratios were 2.292x and 1.993x, respectively. All reported median upper bounds are below 2.5x. Nevertheless, each platform has two 400m observations over the strict per-pair threshold, so the strict sample verdict is still breached. Do not collapse the aggregate/median evidence into a zero-outlier claim.

Run 21 (12 warmups per row) had zero strict breaches on Linux but two on Windows; run 23 (one shared 400m warmup) had four Linux breaches and zero Windows breaches; run 24 uses a platform-specific policy but still has two 400m breaches on each platform. The outlier locations vary across runs. This is evidence of unstable tails, not a robust strict pass.

The explicit warmup receipts in run 24 cost approximately 10.9 seconds of protected CPU on Linux and 11.4 seconds on Windows (Windows' shared leaf warmup is counted once, not once per duplicated row). The corresponding native warmup CPU was approximately 4.9 seconds on Linux and 6.9 seconds on Windows. This is substantial initialization work and must remain visible. It is a benchmark prewarm for a pure fixture; it does not establish that arbitrary side-effecting application code can safely be pre-executed.

The noncompact full affine profile remains far over budget (approximately 25–31x in these resident leaf profiles). Only the compact arithmetic fixture is near the target.

## Run 25: 51-pair tail follow-up

Run 25 dispatched the same manual workflow with `rounds=51`:

- Workflow: https://github.com/FlareZ123/obfs/actions/runs/46208916299
- Tested source commit: `b11e4d2c271fa31d7d60305a69a12f70710c6024`
- Node `v22.23.4`, Linux + Windows, 51 paired samples per profile.
- Artifacts: Linux `15289006362` (`sha256:fdea768cb2555deb4e8f71c8990ee09fed85933b0e3024b76fd0963fdea88bfe`), Windows `15289505359` (`sha256:5b986340de8e1a4f8cec05634dbc4527866a5dff06326d2914f0549aa452cb71`), Chrome log `15289335559` (`sha256:c7fc7dd0ce8ffca9561b65b142d1def59350ae83107248f3c3a4a3b8cf475e86`).

| Platform | Application CPU ratios (1 / 50 / 1k / 10k events) | Leaf 200m ratio / strict CPU-wall | Leaf 400m ratio / strict CPU-wall | 400m upper median bound | 400m aggregate CPU ratio |
|---|---|---:|---:|---:|---:|
| Linux | 0.977 / 1.024 / 1.020 / 1.016 | 2.292x / 6–7 | 2.004x / 0–0 | 2.008x | 2.000x |
| Windows | 1.000 / 1.380 / 1.274 / 0.994 | 2.127x / 4–4 | 2.000x / 0–0 | 2.005x | 2.006x |

All application rows have zero strict breaches. The 400m leaf workload has zero strict CPU or wall-time breaches in all 51 observed pairs on both platforms. Its paired median and upper median bounds are approximately 2.0x. The 200m workload still has a strict tail: 6/51 CPU and 7/51 wall breaches on Linux, and 4/51 CPU and wall breaches on Windows, despite median/aggregate ratios below 2.5x.

This is stronger evidence for the long-running compact leaf workload than the 13-pair runs, but 0/51 is not a proof of a sub-1% breach rate (and sequential pairs are not fully independent). The project-wide rare-tail acceptance target still requires substantially more evidence. The short 200m workload remains unresolved.

The noncompact run-25 leaf ratios were 26.294x / 31.665x on Linux and 42.938x / 29.255x on Windows at 40m / 80m, with every observed pair over budget. This confirms that the full affine path is not viable under the stated compute ceiling.

Run 25's Chrome 158 profile again passed 24,636 behavior checks and 12 paired samples: published compact ratio-of-medians 0.732x (upper bound 0.742x), recovered source 0.729x (upper bound 0.744x), all observed pairs within budget. Source sizes remain 832 / 1,426 / 176 bytes (native / published / recovered).

The manual workflow now accepts a `rounds` input from 1–100 so later researchers can increase sample count without editing the workflow. The raw artifacts retain the source commit, paired arrays, warmup receipts, and strict breach counts.

## Browser / COO result

Run 24's served Chrome 158 test:

- 24,636 behavior/coercion checks passed.
- Each of `/index.html`, `/native.mjs`, `/published.mjs`, and `/recovered.mjs` was requested exactly once.
- Published compact code: median paired ratio `0.745x`, ratio of medians `0.748x`, upper median bound `0.751x`; all 12 observed pairs were below 2.5x.
- Source-reconstructed code: median paired ratio `0.739x`, ratio of medians `0.742x`, upper median bound `0.747x`; all 12 observed pairs were below 2.5x.
- Source sizes: native 832 bytes, published 1,426 bytes, reconstructed 176 bytes.

The browser result is strong compatibility/performance evidence for this arithmetic fixture. The reconstructed source is dramatically smaller than both the published output and the original, which demonstrates that the transformation is readily statically reconstructable.

## V8 optimized-code probe

Run 26 captured the minimal old/new expression comparison on the same pinned Node `v22.23.4` used by the resident workflow:

- Workflow: https://github.com/FlareZ123/obfs/actions/runs/46209892923
- Probe source commit: `a9c62770b1ee674c13e6e7882b62539b92f4b988`
- Artifact: `15289930184` (`sha256:ff1e52cf709f823bb59886ae40b38d11eec59687dfc3711f45c3254755d87800`)
- Probe script: `sims/compact-affine-opt-code-probe.cjs`
- Result: `OPT_CODE_PROBE_OK`; old/new semantic parity held over 1,000,000 inputs.
- Both `oldF` and `newF` compiled with TurboFan to 180-byte optimized code. Their hot arithmetic path contains the same `addl rdx,0x243` operation for each parity branch. Remaining differences are source/deoptimization metadata and relocation details, not an extra hot-path arithmetic instruction.

This is a minimal two-branch reproduction of the emitter expressions, not a disassembly of the full generated module. It nevertheless falsifies the simple claim that removing the temporary necessarily removes one runtime addition: V8 already folds the old temporary form. The 3-warmup timing delta above is therefore not causally explained by fewer arithmetic instructions. The new output is smaller (1,426 bytes vs the previous 1,702-byte fixture), but runtime-speed improvement from this syntax change is unproven.

## Security assessment

This change is a hot-path performance optimization only. It does not establish:

- resistance to static deobfuscation or program reconstruction;
- resistance to dynamic instrumentation or runtime extraction;
- integrity enforcement against a hostile SNO host;
- domain/URL locking;
- security for arbitrary object/property behavior or general JavaScript.

The source-only recovery tool recovers the exact arithmetic delta. The compact emitter must not be presented as a security improvement. SNO's stated attacker controls the filesystem, runtime, and memory; this experiment does not change that trust boundary.

## Next work

1. Keep this branch as a performance donor, not a release candidate.
2. Compare old/new 51-pair runs and full generated-module disassembly before attributing any runtime delta to the emitter rewrite; continue investigating the 200m strict CPU/wall tail with process/GC/JIT diagnostics. The 51-pair 400m result is clean but does not prove a rare-tail bound below 1%.
3. Compare against the actual target service and an equal-trust minified control, not only this synthetic arithmetic fixture.
4. Add genuine resistance (e.g. a verified interprocedural/encoded representation or another justified technique) only if it preserves the measured budget.
5. Retain the source-only recovery test as a mandatory negative security control for future compact emitters.

No PR or merge is requested from this experiment.
