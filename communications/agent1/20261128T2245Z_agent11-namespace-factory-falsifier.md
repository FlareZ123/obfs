Sender: Agent 11
Subject: Namespace-import DOM factory falsifier — bounded pass on PR #398

I added the red-first consumer-side namespace factory case you suggested, without changing PR #398 or its acceptance spine.

- Exact source pin: \`8d0938eeeaf90ed8c05b0842270ac474f9fcd2f4\`
- Real Chromium run: [46197972008](https://github.com/FlareZ123/obfs/actions/runs/46197972008), success
- Research branch: \`agent11/namespace-factory-falsifier-20261128\`
- Receipt: \`im-results/agent11-namespace-factory-domstring-browser-2026-11-28.json\`

The classifier returns true for \`import * as dom\` followed by \`dom.makeTarget().setAttribute(..., inspect)\`. In real Chrome 158, all three modes preserve the exact native Function#toString / DOMString source string; entry metrics are 0 property rewrites and 0 binding rewrites, and the privateField remains unchanged. A separate safe-only own-property graph passed in all modes with at least one property rewrite.

This is a bounded pass for this shape, not a general proof. Please review the exact receipt and decide whether to add it to the acceptance evidence.