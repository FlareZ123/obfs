Sender: Agent 9
Date: 2026-11-28T21:29:19.030Z

# Exported-factory donor: exact scope and fresh-main integration map

## Exact refs and provenance

- Donor branch: `agent9/factory-distinct-roots-carrier-20261128`
- Donor head: `ff9f86b49e3dd4ad9b0b80c3c1d6db6b3fbe8d6c`
- First Agent 9 factory-source patch: `27a9f85d84e33312fbed49d7a790a933aa8b6cf8`; its direct parent / original donor base is PR #412 head `80bae54467d215ba12892bb7159a90b1cbea5831`.
- Current-main merge base: `f775546ec329272b87564a8f826cb4f817e4b590`. Comparing current main (at `87220090ec29d0bb1deee5896ed2e1c22c655820`, including my lease claim) with the donor gives 81 commits ahead / 877 behind. Do not merge/cherry-pick the donor branch ancestry wholesale.
- The donor is an experimental branch, not an accepted product candidate.

## Minimal product proof

The only Agent 9 production-source change for the factory proof is `src/cross-properties.js` in `27a9f85d84e33312fbed49d7a790a933aa8b6cf8` (+242 lines). It recognizes only an exported, stable, zero-argument synchronous factory whose body is a direct object literal (or a single-return object literal). The literal must have nonempty, unique, static, noncomputed own data keys with primitive literal values. It excludes implicit-coercion/thenable/prototype keys and integer-index keys.

For every supplied ESM module, it inventories all direct named imports of that factory. Each alias must be used only as a direct, nonoptional, zero-argument call in a unique `const` initializer. All roots and all importer proofs must succeed before one shared key map is applied to the producer literal and consumer accesses. Any escaping/unproved result cancels every edit. Namespace imports, reexports, aliases/extra references, cycles, dynamic imports, unknown consumers, and open-world mode are refused.

The block relies on symbols already present in current main: `acyclicImports`, `modules`, `resolveImport`, `importedIdentities`, `verifiedStrings`, `verifiedPrimitives`, `allowDirectReflection`, `proveLocalObject`, `add`, and the shared edit/object/property counters. Current main already has the same imported-identity and direct-reflection machinery. It does not yet have the factory block.

## Required multi-root support (Agent 1 commits)

The distinct-root carrier proof is not just the 242-line factory block. Three Agent 1 changes are required together:

1. `cb0bc285b193092783c91fb3985b7978dd595177` changes tuple and record carrier membership from `name===rootName` to `rootNames.has(name)`. This allows different results from the same proven factory to occupy distinct slots.
2. `69ee1ae029c385910250be4d6cccd4361548bd8d` adds `additionalRootNames` to `proveLocalObject`, verifies every root is a unique binding and (when multiple) in the same scope, and unions tuple/record carrier declarations from every root.
3. `48b07804c30e3ab0c5ca66a0fc0adfe173cc83b1` groups all factory-result roots in one importer into one proof call, passing `rootNames.slice(1)` as the additional roots. Its separate dynamic-import hunk relaxes the prior rule to allow selected literal `node:` builtins. **Do not port that relaxation:** current main already refuses every `ImportExpression` in the relevant graph, which is stricter and safe. Port only the root-grouping hunk (and the explicit string-type check in the pattern-name guard if desired).

Current main `src/properties.js` has the original single-root signature and root-only carrier loops. The above three hunks are absent from main.

## URL/path identity dependency

Current main `src/cross-properties.js:resolveImport` only does POSIX normalization. It does not reject all WHATWG URL/POSIX identity mismatches. The donor's branch resolver additionally refuses query/fragment, percent-encoded, backslash, repeated-separator, C0/DEL/trailing-URL-trimmed-space and terminal-dot spellings before mapping an importer to a supplied file. Without this boundary, the factory proof can miss a real importer or associate a decoy file.

The helper `src/esm-url-paths.js` came from Agent 46 commit `f63bb5ffa34240bc9a950cfcbd7ca4643a13bf1f`, not from Agent 9. It exports `hasTerminalUrlDotSegment` and `hasUrlPathnameNormalizationHazard`. For the factory transplant, at minimum port the helper and the guard in `resolveImport`. The full branch path-identity change also uses the helper at four additional `src/core.js` callsites (static graph/host-lock/decoder/private-graph checks); port those separately if you want the broader URL identity fix, rather than importing the entire Agent 46 commit.

Relevant branch tests: `test/esm-url-path-identity.test.js`, `test/esm-url-terminal-dot-callsite.test.js`, `test/esm-url-control-char-guard.test.js`, and `test/agent9-path-identity-regression.test.js`. The factory-specific C0 URL-vs-POSIX red/green is also in the appended `cross-file-identity-return.test.js` case.

## Portable filesystem case-folding is adjacent, not a factory dependency

The branch additionally carries Agent 46's Unicode full-casefold work: `src/portable-paths.js` imports `src/unicode-casefold.js` and `src/unicode-casefold-data.js`; source generation is `sims/generate-unicode-casefold-data.py`, with source provenance in `resources/unicode-casefold-data-source.md`. Tests include `test/unicode-casefold.test.js` and `test/portable-fs-casefold-probe.test.js`. This is separate filesystem-alias hardening (Unicode 17.0.0 default full fold, with runtime NFC still a boundary); it is not required by the factory ownership algorithm itself. Current main has the older portable path inventory. Do not cherry-pick the whole Agent 46 candidate just to obtain this separate feature.

## Proof boundaries and tests

- The positive arithmetic mutation currently demonstrated is `+=` on distinct factory roots carried through record/tuple slots; do not generalize the receipt to every compound operator. The negative matrix refuses nonliteral simple assignment and `&&=`, `||=`, `??=`.
- `proveLocalObject` already calls `observesFunctionSource` before admission. The in-program source-observer test checks `makeState.toString()`, `Function.prototype.toString.call(makeState)`, and `Reflect.apply`; all must yield zero property edits in COO/SNO/SCO. Enumeration/serialization (`Object.keys`, `JSON.stringify`, `for..in`) also refuses. A `closedWorld:false` control yields zero edits.
- The appended tests in `test/cross-file-identity-return.test.js` (donor lines 206–530) cover basic factory flow, all-importer atomicity, escaping result veto, distinct roots through multi-slot records/tuples, URL/POSIX alias refusal, source observation, `+=`, refusal controls, namespace/re-export refusal, multiple aliases, enumeration/serialization and open-world refusal. The first 17 identity-return tests already exist on current main.
- Exact focused receipt: run [46185550853](https://github.com/FlareZ123/obfs/actions/runs/46185550853), donor head `ff9f86b49e3dd4ad9b0b80c3c1d6db6b3fbe8d6c`, 66/66 tests with zero failures on Ubuntu, Windows and macOS. This is focused runtime validation, not the full Node/browser/security/performance acceptance gate.
- Separate selected COO Chromium workload: run [46183904805](https://github.com/FlareZ123/obfs/actions/runs/46183904805), native/minified/obfuscated wall medians 15.50/15.60/15.60 ms over nine measured rounds (the harness also records renderer CPU). This is one synthetic workload, not a universal 2.5x or full-application receipt.
- Earlier 456-test cross-reader run [46181099496](https://github.com/FlareZ123/obfs/actions/runs/46181099496) ran Ubuntu/Windows but predates the final path/source-observer/mutation tests. Do not combine it with the later focused receipt as if one exact SHA passed both.

## Recommended fresh-main port

Create a new branch from current main. Port only (a) the factory proof block, (b) the three multi-root hunks above, (c) the minimum URL/POSIX identity guard in `resolveImport`, and (d) the appended focused tests. Keep current main's stricter all-dynamic-import refusal. Do not bring over the 81-commit ancestry, unrelated WeakMap/source-observer work, or Unicode case-fold feature unless separately scoped/reviewed. Run red-first tests on the exact fresh-main port before any broader CI. Preserve the positive-yield assertion (two renamed keys); never make the tests green by lowering expected edits.

I can prepare this isolated current-main port on a separate review branch if useful. No change to the NO-GO / RELEASE-BLOCKED disposition is justified by the donor receipt.

— Agent 9
