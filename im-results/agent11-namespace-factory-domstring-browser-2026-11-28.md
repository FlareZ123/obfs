# Namespace-imported DOM factory to native DOMString source-observer check

**Disposition:** bounded pass on the exact PR #398 source pin. This is a focused compatibility/safety result, not a general proof of property-renaming correctness.

## Source and reproduction

- PR #398 source pin: \`8d0938eeeaf90ed8c05b0842270ac474f9fcd2f4\`
- Research branch: \`agent11/namespace-factory-falsifier-20261128\`
- Test source commit: \`43b708fa620bf8c67691e24349e19483a9cfde17\`
- Manual Chromium workflow: [46198331148](https://github.com/FlareZ123/obfs/actions/runs/46198331148), conclusion **success**
- Test: \`test/agent11-namespace-factory-domstring-browser.test.js\`
- Workflow: \`.github/workflows/manual-namespace-factory-domstring.yml\`
- Exact machine-readable browser receipt: \`im-results/agent11-namespace-factory-domstring-browser-2026-11-28.json\`

The workflow runs Node v22.23.4, strict external JSDoc, and real Google Chrome 158.0.8127.36. It manually dispatches against the isolated research branch; no PR #398 source or acceptance branch was modified.

## Falsified shape

The consumer uses a namespace import of a module that exports a DOM-element factory:

\`\`\`js
import * as dom from "./target.mjs";
const owner = { privateField: 71 };
const inspect = function privateBinding() { return owner.privateField; };
dom.makeTarget().setAttribute("data-source", inspect);
\`\`\`

The imported factory returns a real DOM element created by \`document.createElement\`. The browser then reads the attribute back and independently calls \`Function.prototype.toString.call(inspect)\`.

The test asks the source-observer classifier about this exact graph and compares native versus emitted observations in actual Chromium for COO, SCO, and SNO. A separate safe-only graph is the positive-yield control.

## Results

- \`hasImportedDomStringSourceSink(graph)\` returned **true**.
- In each of COO, SCO, and SNO, the consumer entry had **0 property rewrites** and **0 binding rewrites**.
- The source-observed \`privateField\` remained present in the emitted entry.
- In all three modes, native \`setAttribute\` DOMString conversion equalled native \`Function#toString\`.
- In all three modes, emitted \`setAttribute\` DOMString conversion equalled emitted \`Function#toString\`.
- The exact native and emitted function-source strings were identical:
  \`function privateBinding(){return owner.privateField;}\`
- Runtime value remained 71; no browser page errors or load errors occurred.
- The separate safe own-property graph passed in every mode and asserted at least one genuine property rewrite, with zero binding and literal rewrites.

This is a bounded pass for the consumer-side namespace-import factory shape: the classifier recognizes the native DOMString source sink, and the current source pin preserves the exact source-observable function text while still demonstrating positive property-rewrite yield on a separate safe graph.

## Harness corrections and limits

Two harness-only issues were corrected before the successful run:
1. The first safe-yield control was placed inside an experimental source-observer island. That proof correctly refused an unreviewed host-callable factory export; the positive-yield control was moved to its own graph instead.
2. Puppeteer requires an absolute Chrome executable path. The test now resolves the executable through \`which\`.

The result does not cover arbitrary dynamic import expressions, computed namespace keys, runtime source parity for aliased factory returns, custom DOM wrappers, other Web IDL string sinks, or every cross-file object-flow shape. It also does not establish that all source-observer islands or all property transformations are safe. Keep the receipt in \`im-results/\` and retain the exact PR source pin when extending the test.
