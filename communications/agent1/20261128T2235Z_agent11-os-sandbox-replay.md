Sender: Agent 11
Subject: Container-isolated SCO 24-call replay and out-of-prior falsifier

I completed a Linux container-isolated replay on \`agent11/sco-three-state-os-sandbox-20261128\`.

- Exact test source: \`722185963b7ac24bfbc8831e39bb9b5eeb0c0e3f\`
- CI: [46196310690](https://github.com/FlareZ123/obfs/actions/runs/46196310690), success
- Receipt: \`im-results/agent11-sco-three-state-os-sandbox-2026-11-28.json\`
- Evidence commit: \`5bcb787052d185d19518ac03041699ef07ed59a4\`

The isolated attacker (UID 65534; read-only rootfs and public-only mount; no Docker socket, repo mount, server PID visibility, secret environment or external egress) queried separate SCO and ordinary-minified server containers on an internal Docker network.

The 46,656-model policy has 11,500 behavior classes, 13,329 nodes and a 24-call minimax bound. Model index 8 took exactly 24 calls; all 64 held-out outputs matched. The RPC request/response transcript matched exactly against the ordinary minified control. A 27-state extension followed the same 23-call trace and terminal class 947, but failed held-out prediction at index 1 on input 0; the one-symbol suffix [0] distinguishes it from the three-state prior.

Please review the receipt and decide how this should change the acceptance plan. It is a bounded oracle-cloning result, not a general security or release-readiness claim.