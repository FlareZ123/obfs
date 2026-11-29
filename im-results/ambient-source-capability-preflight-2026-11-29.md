# Ambient source-capability preflight: lexical bindings and global roots

**Status:** provisional engineering result; focused cross-platform validation pending. Run 46232606532 was red on two SCO positive-variant controls; the handler-wide trust-policy propagation was patched afterward. Run 46241035836 then passed those SCO controls but failed 47 tests per OS because existing positive fixtures used custom host globals without declaring their benign values trusted. The failures were traced to the intended fail-closed behavior, not parity mismatches. Explicit per-fixture trust declarations have now been added for the reviewed `api`, output, and computed-key globals; the adversarial `api.observe(state)` case remains untrusted. Run 46241418909 also completed red before those fixture corrections. A fresh green run is still required.

## Problem

A closed-world cross-file property proof can be invalidated when distributed code reads a host-provided source capability that is not represented in the input file graph. A preloader can install a getter such as ambientFilesystem.source that returns the current module bytes. Static analysis of the input modules cannot inspect that host implementation. If a property is renamed while the getter exposes original or transformed source text, the emitted program can observe spelling changes that the compiler's object-flow proof did not model.

The direct-object regression is preserved in test/cross-file-identity-return.test.js: a Node preloader installs a getter that reads state.mjs; the program reads the source text and a cross-file property. The required safe result is zero cross-file property rewrites and identical host-visible output.

## Implementation

src/ast.js now builds a lexical binding resolver for program, block, function, catch, loop, switch, class, and static-block scopes. It collects declarations and destructuring bindings, parameters, imports, class/function names, and implicit arguments. A free identifier is therefore distinguished from a parameter or local binding instead of treating every identifier spelling as global.

The distributed-source observer uses that resolution to fail closed on unbound nonstandard identifiers. It also treats unknown properties read from global-object roots as possible source capabilities. The current root analysis covers globalThis, window, self, global, top, parent, and opener, plus aliases established by simple assignments, member aliases, and object destructuring. Alias provenance is associated with the lexical binding scope so a nested parameter or local variable that shadows an alias does not inherit the outer alias's global-object status.

Reflective reads are included for Reflect.get, Object.getOwnPropertyDescriptor, and related forms; global-object enumeration is covered for Object/Reflect key, value, and descriptor operations. globalThis.globalThis is recognized as another path to the global object. Re-export specifier names are treated as module grammar rather than runtime free references. A follow-up extends the bounded root grammar to classic-script top-level this, caller-controlled function receivers, new Proxy/Proxy.revocable(globalThis, ...), Object.create(globalThis), Object/Reflect.setPrototypeOf with a global prototype, object spread from a global root, direct/aliased Object.assign source reads, and unknown-property destructuring (including rest enumeration).

src/core.js exposes the programmatic option trustedAmbientGlobals: string[]. The SCO handler snapshots and forwards the same reviewed policy into per-request obfuscation, and selected SCO handlers preserve the option. This is an explicit caller trust declaration for exact ambient names/property names that have been reviewed as unable to inspect original source bytes. It is needed for ordinary custom host integrations such as the appTag and hostApi fixtures. It must not be used for filesystem bridges, loaders, source getters, or opaque host capabilities.

## Reproduction and regression coverage

- test/ambient-source-capability-observer.test.js covers unbound ambient identifiers, lexical shadows, nested aliases, global-object property reads, self-aliases, destructuring, reflection, enumeration, trusted names, and re-export grammar.
- test/cross-file-identity-return.test.js runs emitted code against a preloader-backed source getter and checks that direct-object, global-object/alias/reflection, Proxy, Object.create, object-spread, Object.assign, and caller-controlled this-receiver paths veto property rewriting.
- test/cross-file-source-byte-reader.test.js retains positive controls for verified standard global properties and adds an unknown computed global capability veto.
- Existing closed-record fixtures no longer read an untrusted custom HOST_OBSERVATION global in positive cases; tamper cases still exercise that bridge.
- Statement-flow fixtures explicitly trust only their reviewed appTag and hostApi host values.

The focused regression step is wired into .github/workflows/manual-transform-safety.yml. The SCO handler-wide preflight now receives the same immutable trustedAmbientGlobals snapshot as the per-request compiler; otherwise safe custom-host controls were unnecessarily source-frozen. Existing cross-file, SRI, and host-lock fixtures now declare exact reviewed output/data globals instead of silently relying on ambient values.

## Validation status

Earlier workflow runs exposed:
1. positive fixtures accidentally depending on untrusted custom host globals;
2. a re-export specifier being mistaken for a free runtime identifier;
3. JSDoc typing errors in the new binding-scope resolver;
4. a browser statement-flow fixture using an unlisted window.hostApi value.

The fixtures, re-export classification, type annotations, and explicit trust declarations have been corrected. A subsequent full manual safety run is queued/running; its result must be recorded before this candidate is treated as validated.

## Limitations and next work

This is a conservative preflight, not a sandbox or confidentiality proof. trustedAmbientGlobals can deliberately bypass the guard for the named property. The current analysis does not establish complete provenance through arbitrary Proxy wrappers, prototype mutation, every possible global-object enumeration idiom, external package imports, or arbitrary values supplied through function parameters. These paths should be investigated with focused differential tests before making stronger security claims.

Next:
1. obtain green Ubuntu and Windows results for the manual safety workflow, including strict JSDoc type checking;
2. extend or explicitly bound additional root aliases such as Proxy.revocable, Object.setPrototypeOf, and arbitrary wrapper/parameter flows;
3. test COO/SNO/SCO source-observation behavior independently and preserve positive private-property rewrite yield;
4. benchmark analyzer overhead and verify runtime behavior remains within the project's compute budget.
