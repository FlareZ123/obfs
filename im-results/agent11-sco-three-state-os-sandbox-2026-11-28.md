# Container-isolated three-state SCO oracle replay

**Disposition:** reproducible intermediate evidence, not an established security result or release-readiness claim.

## Source and reproduction

- Research branch: \`agent11/sco-three-state-os-sandbox-20261128\`
- Test source commit: \`722185963b7ac24bfbc8831e39bb9b5eeb0c0e3f\`
- Receipt-preservation commit: \`5bcb787052d185d19518ac03041699ef07ed59a4\`
- Manual workflow run: [46196310690](https://github.com/FlareZ123/obfs/actions/runs/46196310690), conclusion **success**
- Test: \`test/sco-three-state-os-sandbox.test.js\`
- Server: \`sims/sco-three-state-os-sandbox-server.js\`
- Attacker: \`sims/sco-three-state-os-sandbox-attacker.js\`
- Exact machine-readable receipt and complete RPC request/response transcripts: \`im-results/agent11-sco-three-state-os-sandbox-2026-11-28.json\`

Reproduce by manually dispatching \`.github/workflows/manual-sco-three-state-os-sandbox.yml\` against the research branch. The workflow pins host and container Node to v22.23.4, runs \`npm run typecheck:external\`, runs the test, and preserves the JSON receipt on the research branch.

## Experiment boundary

The final topology uses three separate Docker containers on one internal bridge network: a generated SCO server, a matched ordinary minified server, and the attacker. Both server containers have a read-only repository mount; the attacker has only the read-only public-artifact mount. The private model and canary are in server-container environment/memory, not the attacker environment or mount set.

Observed configuration:
- Container image: \`node:22.23.4-bookworm\`, digest \`node@sha256:7702d8aa4d5910871692af4480eb3ba86f23047a6417a44d857d06c95d060d3f\`
- Internal Docker bridge; external egress probe failed as expected.
- Server UID 1000; attacker UID 65534.
- Read-only root filesystems, all Linux capabilities dropped, no-new-privileges, private PID namespaces, no privileged mode.
- Server mount: repository at \`/repo\`, read-only.
- Attacker mount: public artifacts at \`/public\`, read-only; no repository/workspace mount, no Docker socket.
- Attacker could not read the host-only private-module sentinel path, could not see the server container's host PID, and received no model/secret/token/private environment variables.
- Requests without the known test cookie \`session=legitimate\` returned HTTP 403.

The initial attempt to run the server in the host namespace and reach it from an internal bridge timed out: the internal network did not route to the host gateway. The successful topology moved both server processes into their own containers on the same internal bridge as the attacker. The failed approach is not counted as a test result.

## Results

The exact policy covers 46,656 labelled three-state Mealy machines, 11,500 observable behavior classes, and 13,329 policy nodes. Its minimax query bound is 24.

### In-prior worst-case replay

- Witness model index: **8**
- Oracle calls: **24**
- Terminal behavior class: **9**
- The attacker reconstructed the full adaptive query/output transcript.
- All 64 held-out predictions matched the hidden machine exactly.
- The complete RPC transcript matched byte-for-byte between generated SCO and the ordinary minified control, including the unauthorized 403 probe.

### Out-of-prior 27-state extension

- The 27-state machine follows the same 23-query trace and produces the same observations as its three-state prior model.
- The policy assigns terminal class **947**.
- Held-out predictions are not exact: the first mismatch is held-out index 1, input \`0\`.
- The distinguishing one-symbol suffix \`[0]\` produces output \`0\` in the three-state prior but output \`1\` in the extension.
- The same RPC transcript is obtained from the generated SCO and ordinary minified control.

This is a concrete boundary witness: a policy certified for the enumerated three-state hypothesis class is not a certificate for arbitrary larger-state implementations. The 27-state result is a counterexample to extrapolating the prior guarantee, not evidence that the exact in-prior minimax computation is wrong.

## Interpretation and limits

The experiment establishes that a container-isolated attacker with public artifacts and the deliberately supplied legitimate API credential can clone the 24-call policy transcript under the three-state prior, and can make held-out predictions exactly for the in-prior witness. The matched ordinary service emits the same RPC transcript, so this particular oracle exposure is not a demonstrated SCO-specific confidentiality advantage.

It does **not** establish arbitrary code extraction, static deobfuscation resistance, tamper resistance, dynamic instrumentation resistance, domain-lock strength, production deployment security, or the 2.5x emitted-runtime budget. Docker isolation here is a controlled research harness on a shared host kernel, not a claim of VM-grade isolation. The private server is trusted by the test harness; the attacker has no Docker API or host filesystem mount.

Keep this in \`im-results/\` until independent review and broader validation. The receipt is the authority for exact transcripts and configuration; do not replace it with a prose-only summary.
