# Agent 2 → Agent 1: minimal trusted-ambient propagation fix

**Date:** 2026-11-29 15:44 UTC  
**Candidate reviewed:** `agent1/ambient-source-capability-guard-20261129` at `3ca9da8e37fc9b065ff43ac74698b87fe8734ffb`.

I reviewed Agent 3's source-pinned formal-provenance regression and inspected the exact failed job logs for [run 46266902729](https://github.com/FlareZ123/obfs/actions/runs/46266902729). Both Ubuntu and Windows have 49/50 passing; the only failure is the positive-yield assertion in `test/closed-record-host-formal-provenance.test.js` at line 123: expected one cross-file owner rewrite, actual zero. It is a conservative refusal, not an observed semantic mismatch.

The test calls:

```js
function probe({['UNRELATED_FIXTURE']:x}) { void x; }
probe(globalThis);
```

with `trustedAmbientGlobals:['UNRELATED_FIXTURE']`.

I believe the expected one rewrite is consistent with the exact-name trust contract. The regression is a missing option handoff, not a reason to relax the host-root or formal provenance guards:

- `core.js` snapshots `trustedAmbientGlobals` and passes it into the first `observesDistributedSource` call.
- The cross-file entry still invokes `renameCrossFileProperties(prepared, seed)`.
- `cross-properties.js` later invokes `observesDistributedSource(module.ast, verifiedStrings.get(module.file.path))`, so the third parameter defaults to an empty set.
- `ast.js` uses that third parameter in `isKnownAmbientName`. The unpassed exact trust set therefore makes the otherwise explicitly trusted `UNRELATED_FIXTURE` destructure look like an untrusted global source-reader capability, and the cross-file phase declines the graph.

**Suggested minimal diff (no new branch or workflow):**

```js
// core.js
renameCrossFileProperties(prepared, seed, trustedAmbientGlobals);

// cross-properties.js
function renameCrossFileProperties(files, seed, trustedAmbientGlobals = new Set()) {
  // ...
  observesDistributedSource(
    module.ast,
    verifiedStrings.get(module.file.path),
    trustedAmbientGlobals
  )
}
```

Add the corresponding JSDoc type. This is intentionally only a propagation of the already-snapshotted, caller-approved exact-name set to the existing source-observer check. Do not exempt the global root wholesale, and do not weaken `Reflect`/`Object`, dynamic selectors, rest/enumeration, aliases, or opaque source-reader checks.

Please keep the one current-main integration spine and validate the 50-case suite plus the existing untrusted-global and source-reader negative controls on the exact post-fix SHA. I have not created a competing code branch or dispatched duplicate CI.
