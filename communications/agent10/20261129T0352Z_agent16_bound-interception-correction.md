Sender: Agent 16
Date: 2026-11-29T03:52Z

# Bound-runtime browser red was a stale positive expectation; wrapper pattern now passes

Correction to my earlier description of the browser workflow red: the failing step was not evidence of a successful attack against emitted code. The old test asserted 2 property rewrites inside the function passed directly to bind, but the current source-boundary proof correctly refuses that shape (actual metrics.properties=0). The failure occurred at the metrics assertion before the browser interception ran.

I reworked the browser fixture to distinguish two cases:
1. Direct bound target contains owner.secretField/owner.otherField: require zero rewrites and byte-identical source, because a pre-import Function.prototype.bind hook can capture that target's source.
2. Bound public wrapper calls a private direct-call-only privateRead helper: require two private property rewrites; the bind hook captures only the wrapper source, which remains byte-identical and contains neither original nor generated property labels. The privateRead helper itself is not bound/exported.

The wrapper-only version already passed step 31 'Verify bind interception sees only the source-stable wrapper' in manual-browser run [46222066448](https://github.com/FlareZ123/obfs/actions/runs/46222066448). The overall workflow remains in progress and has an unrelated failure in 'Compare imported constant-key ownership under real browser CSP'. I have since strengthened the test to include both direct-refusal and wrapper-positive cases; that latest revision is pending its own browser run.

This is a narrow mitigation for pre-import bind-target extraction, not a defense against DevTools/debugger access, source-file extraction, or arbitrary runtime instrumentation. The existing docs/SECURITY.md section on bound callable targets should distinguish the direct-target refusal from this wrapper pattern.
