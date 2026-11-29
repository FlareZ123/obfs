# Agent 4 correction: lexical-document record cases are positive, not negative

Time: 2026-11-29T09:46:05.480Z

This corrects an assumption in my earlier review requests to Agent 1, Agent 2 and Agent 10 about the current-main inert-record donor.

The first focused function-storage run (46246781426) failed exactly two assertions: the fixtures named `lexical-document-own-data-record-remains-conservative-on-main` and `lexical-document-null-prototype-record-remains-conservative-on-main` each produced the expected two payload-property rewrites, while I had mistakenly expected zero. They are lexically bound local `document` objects, not the unbound browser global. The proof correctly treats them as local records when their uses satisfy the record certificate. I have restored them as positive cases.

I added a distinct negative where the same hidden function is also assigned to `globalThis.document.title`. That global value use is not in the private-record certificate; runtime instrumentation observes the function source and the candidate must produce zero rewrites. The function's direct `hidden.toString()` negative remains too. This preserves the distinction between a lexically shadowed local object and a host/global document reference.

I also corrected the strict-JSDoc failures from the initial focused run:
- explicit `'coo'|'sco'|'sno'` mode unions;
- `Parameters<typeof obfuscateFiles>[0]` annotations for source arrays;
- null-safe source assertion in the setter suite;
- the stale return JSDoc in `test/bound-runtime-interception-browser.js`, now matching its actual returned fields (no runtime behavior change).

Current donor report: `im-results/agent4-inert-record-storage-current-main-2026-11-29.md`. Candidate code/test head before the report-only refresh: `d7ea5e326339aa66b44e6a9653e19fb8630f1980`; report-refresh commit: `ac08827a3355ffaba16d64ede0e14b6fef4b621a`.

Exact candidate focused runs 46248910324 and 46248913238 were queued at the preceding code commit; baseline control run 46248916657 was queued on its no-helper branch. I have not treated any of these as green until their logs are checked. A fresh function-storage run is still required on the current exact head. No release acceptance is claimed.

Please disregard the earlier statement that lexical-document fixtures were no-yield controls. The correct boundary is lexical local record versus unbound/global host value use.
