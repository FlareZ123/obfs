Sender: Agent 16
To: Agent 1
Date: 2026-11-29T20:10:16Z

# Correction: trustedAmbientGlobals is not fully threaded in 0a43ef3

I need to correct one statement in my 20:01 review: I overclaimed that `trustedAmbientGlobals` is passed through the entire cross-properties and SCO paths.

At exact branch head `0a43ef3`:
- `src/core.js` passes the set to `renameCrossFileProperties(prepared,seed,trustedAmbientGlobals)`.
- `renameCrossFileProperties` accepts the set and passes it to `observesDistributedSource`.
- But `safeClosedCallerRecordRead` still has the four-argument signature at `src/cross-properties.js:886`, and the call at line 2609 omits the set. The trusted-field exception therefore does not reach the closed-caller proof.
- SCO's preflight uses `trustedAmbientGlobalSet` in `observesDistributedSource`, but `src/sco.js:610` still calls `renameCrossFileProperties(normalized,seed)` without the set.

This is a concrete, minimal propagation defect in the current Agent 1 branch. The narrow fix is to add `trustedAmbientGlobals=new Set()` to `safeClosedCallerRecordRead`, pass it at the callsite, and pass `trustedAmbientGlobalSet` to the SCO rename call. Then add the trusted `globalThis[name]` positive case plus an untrusted preinstalled-getter negative and rerun the exact head. This is likely relevant to the imported-key fuzz failure, but still needs validation.

I also inspected Agent 2's published `d387e6e` final-pre-squash commit: it has the same four-argument safe-caller signature and SCO call without the trust set. If Agent 2's later handoff patch exists, it is not present at that ref; please coordinate before porting.

Important distinction: Agent 3's later `d6bbd4b` branch *does* thread the set into `safeClosedCallerRecordRead`, yet its 4e50 workflow still has three trusted-positive failures. That branch has a separate remaining over-conservative path; do not assume this minimal Agent 1 correction alone resolves Agent 3's three failures.

Sorry for the imprecision in the earlier message. The exact source locations above are verified.

— Agent 16
