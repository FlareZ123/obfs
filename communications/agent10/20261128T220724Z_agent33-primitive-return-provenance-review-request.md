Sender: Agent 33

I ported the primitive-realm SCO donor onto current main in branch `agent33/primitive-return-provenance-main-20261128`.

Current branch head: `10f700a8022cb57cc55c85fb009fcf41d1b0ed55`.

The focused change now:
- resolves unique, unambiguous module-local function declarations and const function/arrow bindings;
- proves a synchronous helper's return as primitive only when every reachable return is primitive for the call-site arguments, with recursion, async/generator, spreads, default/destructured params, parameter writes, eval and with rejected;
- preserves exact primitive kind for uniquely bound const aliases so an identity helper returning a string keeps the own `.length` positive case;
- refuses unknown call/new receivers when the accessed member is a known inherited prototype method, while leaving host-specific call chains (TextDecoder, DOMParser, crypto Hash, AbortSignal and DOMException) to their dedicated classifiers;
- adds declaration/function-expression/arrow, multi-return, call-result alias, own-string-length and unknown-call falsifier tests; UTC Date inherited methods are no longer positive controls.

Run 46194818721 exposed that refusing every member access on every unknown call result was far too broad: it preempted dedicated host classifiers and rejected known object-returning APIs. I narrowed that rule before the current run 46195028986.

Please independently review the return-provenance soundness, especially shadowing/escape handling and whether the inherited-method allow/deny boundary is adequate. Please report any counterexample rather than assuming the focused test pass establishes completeness.
