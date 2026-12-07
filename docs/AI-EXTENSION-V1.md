# AI Extension V1 — LOXI-41

## Ownership and approved references

This repository implements a private TypeScript browser runtime adapter
and minimal MV3 extension, not a second semantic Coordinator, browser
worker journal, public API, provider/router, server or deployment.
The user chooses the Principal and permissions in AI UI. The selected
Principal chooses exact tasks/profiles, assesses results and synthesizes;
Coordinator validates actions, records durable effect intent and consumes
authorized outcomes. The browser adapter cannot select or replace any
model, provider, protocol, task, permission or target.

| Reference | Commit | Tree |
|---|---|---|
| Extension base | 8d9679d427a447c151ce42256e687ff948f44ca0 | 0232e22e734efeb9491aa847a205c80ca1b9c997 |
| Coordinator | 398aa9980e9279ef1d8cb963e4d1a2d4223e4c80 | 06d33d51473f81bd5608ccbdb7f4726c93fc9c00 |
| AI contracts base | acf91c612b6b4ba071bfb318111ee86d5c82497e | a65ed872f163ab9b85f9b918c6aa59c2200f3165 |
| AI Worker | e982bc4323d0636c6f3e2d4b6b5008d2ff3f7748 | 459d203b413dc16b82239a641549ccaf4de55b5c |
| AI UI | 31d39a87c3b9791c64304c93d671f6fd3777a1ed | 62e7b713579aeed584e8dce43d7e15e8df86e2ce |
| Core | 9313bd761f96da1b609326ef77dedbc1bc24bbb5 | b1aa5a834e1fd338fe98ddc09c1f5070f3785fd0 |

All references verified from local exact Git objects. The original
AI contracts root files/lock/goldens are byte-identical between the AI
contracts base and the pinned Coordinator. The adapter uses the installed
actual WebLLM 0.2.85 interface via type imports; no copy of AI/Core
canonical wire or Coordinator engine. The approved Rust UI adapter is
portable but no JS/WASM host binding exists; AI UI has host=null and
its Next/static-export gate remains FAIL (session 4996, SWC arm64 absent).
No new Rust Git dependency, WASM binary, fake Rust engine API or browser
host is introduced here.

LOXI-32 boundary inventory and LOXI-41 scope applied: legacy
`sdk/ai-extension/{manifest.json,background.js,presence.js,offscreen.js,
webllm.js,README.md}`, AI UI host-contract and actual Coordinator
engine/wire/schema, AI Worker runtime/worker, Core identity read-only.
The legacy postMessage bridge forwards arbitrary allowed actions from
page source tags; service worker accepts storage and lifecycle commands,
has localhost/IP host permissions, Origin rewrite and keepalive;
WebLLM loads through CreateMLCEngine/ensureLoaded, recommends models and
uses cache presence as input to load. The historical offscreen journal
conservatively quarantines ambiguous invocation. Preserve the purpose
of local execution, cancellation and exact correlation, not these
legacy authorities, cache-derived availability, ranking, auto-load,
provider modifications or unauthenticated page transport. No versioned
LOXI32/41 plan located under the historical docs search; scope follows
the authorized migration instructions and prior boundary inventory.

## MV3 permission and browser trust boundaries

- Manifest has no host, optional host or extension permissions; no content
  scripts, external connectable surface, web-accessible resources,
  page/DOM injection, storage, tabs, alarms, offscreen creation or
  localhost/funnel. CSP permits only packaged script, denies connect,
  frames, forms and object content. No eval, remote script or WASM
  runtime load in this shell. Do not add permissions merely to discover
  models or install a service. Future explicitly authorized host/runtime
  composition must separately justify any exact permissions, packaged
  WASM/asset loading and persistent document lifecycle; no blanket origin.
- Service worker is not the compute context, owns no model or durable
  state, and only accepts a fixed status port from browser-supplied exact
  extension ID/origin, packaged popup URL, document identity and active
  top-level context. Opaque/missing/foreign origins, content/page/child
  contexts and extra sender fields fail closed. Same-extension metadata
  is not user authentication or mission consent.
- The status port accepts one closed nonce-correlated request per
  connection and returns only `host_unavailable`. No arbitrary
  message forwarding or execution command; no external listener,
  postMessage bridge or reconnect. Popup renders static safe text via
  textContent, no prompts, credentials, results, topology or private
  model/mission handles. Popup close, service-worker suspension and
  browser restart are never no-effect/stop evidence. Browser sender
  compatibility remains untested on a real installed extension.
- `src/index.ts` exports only an in-process privileged adapter for a
  future explicitly composed trusted extension document. It is not a
  content/page/service-worker DTO and is not reachable from the status
  port. Host must authenticate owner/session and explicit consent;
  an opaque alias, browser nonce or extension origin is insufficient.
  No page-selected provider URL, runtime object or command.

## Host adapter and exact binding

`BrowserRuntime` binds one host-verified immutable resident
`MLCEngineInterface.chat.completions.create` and
`interruptGenerate` implementation. No CreateMLCEngine/reload, cache
probe/delete, unload, model pull, GPU adapter selection or automatic
registration. Only host can supply actual resident model and durable
custody; no host => host_unavailable; unavailable GPU and nonresident
model are typed errors. `availability()` is a read-only authenticated
host observation requiring positive ready custody, same origin/session,
exact identity, actual supported WebGPU and exclusive local offline
residency. It is not a start permit; price is null. No effective
context estimate, TPS, ranks, recommendation or model family inference.

Private host metadata `Binding` includes exact origin/session/request/
attempt/mission/task/profile/effect sequence/invocation/revision,
role, selected Principal registration and protocol. Profile is the
identity digest from canonical Core ProfileRef for AI profile schema.
Host must actually validate schema, canonical descriptor, artifact and
complete binding against selected Coordinator effect. No TS-generated
Core identity or wire, no UI handle interpreted as private ProfileRef.
ModelIdentity additionally matches host verified artifact digest,
exact selector, version, quantization, runtime fingerprint, runtime
version label (0.2.85;sha256:...), configured context and protocol
capabilities. Identity comes from approved AI descriptor/Core binding,
never inferred from WebLLM output model name/cache/model metadata.
The host must inspect actual immutable weights/tokenizer/WASM/runtime
configuration and browser custody; equality of supplied observation
does not attest the bytes. No real verifier/provider implemented.

Private host interface is a proposed composition seam, not a new
network endpoint or existing browser RPC:

| Method | Required real integration |
|---|---|
| inspect | Authenticated current local model and durable virgin/settled slot custody, current clock, no enrollment/load. |
| withLaunch | Map exact issued Coordinator EffectView/Execution to the selected Principal or preauthorized local TaskBinding. Authenticate immutable scope, selection, permissions, exact canonical identity/refs, actual tokenizer and privacy/quota, commit durable original intent and reserve exclusive browser slot across all aliases/contexts, before one callback. |
| CheckEdge | Within the launch gate, revalidate authorization, UTC/monotonic deadlines, actual resident identity and exact input body at API and lazy iterator edges; serialize against revocation/control. At each read/receive verify authorization of exact original response source; no cached permit. |
| withControl | Independent current control auth and separate control deadlines for exact original invocation and fresh control request. May signal after execution authorization expires; never authorizes another invocation. |
| confirmClosure | Authenticate independent positive physical cessation of original worker/GPU/device (including descendants, buffers, outstanding effects), exact private output disposition and durable closure; authorize current private outcome handoff. No caller-generated proof or derived stop from WebLLM finish/EOF/cancel/timeout. |

Host methods are privileged injected code, not data or default
allowing production effects. The adapter verifies detached exact
correlation/evidence at every boundary and local monotonic/UTC
nonregression; host owns actual clock, deadlines, live policy, atomic
durable CAS/antirollback and session continuity. Host must prevent
engine reentrancy/concurrent use, buffered start, replacement, model
changes and foreign access; enforce actual effect authorization even
if WebLLM internally awaits before prefill. Missing these guarantees
must block the host. No positive authority is obtained from a boolean
in page data.

Each materialized launch has immutable literal consent. Default
configuration remains local/private in the approved UI. Principal
role requires exact user-selected local registration and protocol.
Worker role requires explicit delegation/local-delegation consent;
remote Principal/local work additionally requires explicit network
consent. None of these allow the extension itself to send data to a
remote Principal. Host revalidates actual immutable MissionSpec and
current permission/consent, including any result egress, independent
of this defensive local check. No automatic network discovery,
preference scoring, implicit context or result sharing.

## Runtime codec and separation of roles

Worker materialization maps the approved AI TaskParameters and exact
input refs to text-only ordered user messages (objective/expected
result and explicitly authorized inputs). Host validates canonical
frames, refs, bytes, data authorization, actual context/tokenizer and
quota before any launch; no arbitrary system prompts/tools/URLs/
multimodal input or protocol on a Worker task. Only text LLM is
implemented. Use the actual WebLLM streaming completion API with exact
model, one choice, max_tokens and include_usage, never load/reload.
Collect a bounded private stream with same response ID/model/created,
index 0, one stop/length terminal followed by one usage frame and full
iterator drain; no extra events or tool calls. Missing terminal, abort,
wrong identity/correlation, malformed/late/oversized result or loss
becomes uncertain. Length => partial, not completed. Prompt/output
usage must match host-verified actual input tokens and limits; the
WebLLM API may report only new prompt tokens with cached KV, which
cannot be assumed equal to full context. If host cannot verify exact
usage/isolation, reject rather than infer counts. Ignore the runtime's
usage.extra diagnostics (including optional undefined/nonfinite
timings); no WebLLM TPS attributed to the AI catalogue.

Principal materialization maps actual Coordinator
`PrincipalView::contract()` and authorized projected context to the
chosen protocol and exact fixed model. Direct-only NativeTools uses
nonstreaming completion without tools. **Nonempty NativeTools contract
is Unsupported in WebLLM 0.2.85**. Installed
`lib/index.js` lines 10033–10085 parse generated tool arguments with
JSON.parse then JSON.stringify, generating tool call IDs; 12136–12170
rewrites grammar/system prompt for Hermes; 13493–13520 maps stop to
tool_calls when tools supplied. These are not faithful raw Coordinator
arguments or identical schema semantics. Do not use provider-specific
reduced schema, raw action parser, tool execution, fabricate call IDs,
or silently switch to JSON. Host must not advertise native delegated
compatibility; UI's native default stays unchanged. User may explicitly
select JSON with verified compatible model. In explicit JSON, pass
exact host-supplied schema to WebLLM response_format, preserve raw
string, do not JSON.parse/repair/reorder it. If runtime does not support
the exact schema, report uncertainty/unsupported; no retry or fallback.
Runtime can only normalize direct native or explicit JSON output to
the actual Coordinator `PrincipalReply` wire shape. Length remains
length; the Rust Coordinator rejects truncated decisions. No invented
answer or actions. Model/provider and input/output authorization
remain independent of structural codec validity.

Limits: 16,384 captured nodes, depth 32, 64 fields/object, 256 dense
array entries, 1,048,576 UTF-16 units cumulative; exact descriptors,
no accessors, symbols, exotic prototypes, sparse arrays, cycles or
hidden fields. Proxy traps may execute in trusted in-process code;
capture is not sandboxing. Data consumed only from detached frozen
plain snapshot. Runtime usage.extra is deliberately not traversed
or consumed; its own accessor still rejected. Request <=512 KiB,
input/response byte and token bounds, 128 messages, worker text
<=64 KiB, Principal decision <=128 KiB, 8192 stream events.
R2 uses one deeply frozen detached request (including message array,
individual messages, response_format and stream_options); the exact
serialization of that same snapshot is checked at invoke/acquire/next
edges. No live input reference, getter, provider rewrite or mutable
copy is permitted to diverge from the authorized request. Installed
WebLLM 0.2.85 lib/index.js:12036–12177 validates textual requests;
the request writes at 12152/12166 are in the unsupported tools path.
13437–13466 creates a separate genConfig; 866–932 normalizes that
config rather than the request. 9892–9935 reads message history,
13285 performs lazy prefill, and 13169–13184 handles nonstreaming
generation. Static inspection supports freezing the supported request
shapes, not claiming real WebLLM inference compatibility. A thrown
mutation after create is uncertain, never no-effect or reusable.
This does not sandbox privileged runtime code, prove its internal
prefill actually consumed the snapshot or establish physical cessation;
those remain host gates. No output deltas to DOM/page/message bus.

## Lifecycle, uncertainty and recovery

One physical slot per adapter, one effect at a time. Host enforces
canonical durable slot ownership across all adapters/tabs/sessions/
models/roles; no duplicate local journal. Local in-memory defense
retains up to 4096 request/invocation/effect/mission/task mappings,
no eviction. Mission/attempt bijection, monotonic revisions, immutable
Principal/profile/protocol and consent, no repeated effect/task even
with another request/invocation. Canonical mission/task dedup and
antirollback belong to Coordinator host; empty local state is not
virgin evidence.

R2 fences each pending availability inspection with a private local
custody epoch. Claim, observation, closure entry/release, uncertainty,
cancel/seal/disconnect invalidate the prior epoch. A stale inspection
cannot report ready after intervening work completes, even with equal
UTC/monotonic samples and an apparently idle slot. A new inspection
still needs fresh authenticated host evidence; the epoch is neither
durable custody nor execution authorization.

run: claim the local slot before asynchronous host call, require
durable host intent before callback, exact binding and live deadlines
at entry and before actual create/iterator next; mark possibly launched
before calling engine. Missing/duplicated/late callback, gate error,
wrong result or stream failure is conservative Unknown. run only
returns observed after the entire authorized gate and exact drain;
no bytes, result or stop proof yet. complete only after separate
host confirmClosure on exact candidate; no output or slot release
until positive independent stop, actual disposition and durable
closure. Returned Observation is private candidate for actual
Coordinator Host::verify_result, not public output or ACK.

Cancellation requires separate host authorization of exact original
invocation and distinct request, latches uncertainty before any await,
signals at most once via actual interruptGenerate (possibly pending),
never asserts stopped. A cancel during preparation blocks later launch,
cancel during pending create blocks first iterator next, cancel during
stream or closure suppresses late output. A denied or lost control does
not permit another signal or replay. No inferred no-effect on missing
callback/record; no automatic interrupt on disconnect, unload/reload,
resource release, new request or model replacement. Host independently
supervises physical execution even if JS context dies.

Unknown seals the instance. No operational reopen or automatic recovery
in browser. The actual host must retain authenticated durable intent,
original invocation and storage disposition across browser restart,
and use approved Coordinator Engine::restore recovery-only for history.
Only separate authorized external reconciliation can prove physical
cessation/disposition and restore safe custody; no permission inferred
from new document/session, cache, timeout or browser memory.

## Integration seams and remaining gates

Coordinator actual APIs: Host::authorize/persist/load/with_effect/
verify_result/authorize_view and Executor::execute; dispatch returns
Pending/Immediate(Outcome). EffectKey includes Scope + sequence.
Principal outcome is Outcome::Decision with raw PrincipalReply;
Coordinator parses/validates actual actions (no TS duplicate decision
engine). For local worker, TaskProgress::Running binds opaque original
local invocation, terminal local closure requires independent evidence
and canonical AI ResultReport (TaskProgress::LocalStopped). Browser
Observation alone is neither one of these outcomes nor a Grid receipt.
Host must produce canonical AI report and authorized bytes/disposition
and verify through exact TaskUpdate before Engine::receive. No direct
Grid/worker registration, lease, ticket, receipt or network dispatch.
Approved AI Worker native ModelBinding/RuntimeHost uses native Worker
SDK Unix custody; RuntimeKind::WebLlm recognized but encode/decode/
register explicitly Unsupported. This browser adapter is a distinct
local execution path via Coordinator local binding, not a claim the
native Rust Worker or Grid now supports browser runtime. Real remote
WebLLM worker remains gated on actual authenticated observation,
live hold/intent/fence/data, worker custody and receipt APIs.

LOXI-40 host integration must compose approved AI UI HostPort
(bootstrap/catalogue/start/inspect/cancel/restore) with actual portable
Coordinator, verified user/session/alias mapping, durable CAS,
materialized context/task/result refs, independent browser supervision
and authorization, actual providers/network transport when permitted,
including privacy and multi-turn continuity. No local server/funnel,
new wire, arbitrary extension messages or simulated effects. The
shell intentionally cannot instantiate a live mission. Real WebGPU
artifact/runtime verification, audited offline asset/engine provision,
trusted persistent document custody, tokenizer/clock, privacy/data/
quota, physical stop/disposition and external recovery still require
real integration and explicit authorization. No real browser,
extension install, WebLLM inference or distributed/release PASS.

## Offline reproduction

Node 26.10.0, npm 11.19.1, TypeScript 5.9.3, WebLLM 0.2.85 and
@types/node 20.17.6 from existing ancestor only. Standalone npm lock
v3 derived from source lock (SHA-256
276f0a0991f4aaccae480520d1d876b7e9a91d4a9cc42f40ef14b8f96929cd5b).
Standalone SHA-256
4a3ed4a0df333f7d9749a83a3c14c369c732c581905c99a254f10dcf136c22e6.
Existing hidden installed lock SHA-256
0dc8033c05072308c58a5a735efb6f5e3875d37be30141757d7e629fc22b15e2.
Five package nodes/edges and exact source/installed resolution,
integrity, dependency/platform metadata; computed flags normalize
npm's internal devOptional for dev-only nodes. Arborist loadVirtual
offline only, no reify/install/cache fetch, no shared mutation.
Metadata closure is not fresh-install or package payload verification.
Use Bundler module resolution for installed WebLLM extensionless
declarations (type-only dependency, no WebLLM JS bundled by this
shell). No generated WASM or model files tracked.

```sh
NPM_CLI="$(command -v npm)" npm_config_offline=true node scripts/verify-lock.cjs
node ../../../../../node_modules/typescript/bin/tsc --noEmit --pretty false
node --test --test-concurrency=1 tests/*.test.ts
node ../../../../../node_modules/typescript/bin/tsc -p tsconfig.build.json
node scripts/package.mjs
node --input-type=module -e 'import("./.local/build/index.js").then(m=>{if(typeof m.BrowserRuntime!=="function")process.exitCode=1})'
```

Build emits only ignored .local/build extension shell and compiled
private adapter; no install/browser launch/bundler or Next build.
Synthetic tests cover manifest/sender/port boundaries, closed capture,
model/profile/consent/role/protocol/tokens, exact correlation and stale
revisions, independent clock/control/closure gates, one call, stream
terminal/dedup, cancel/Unknown/reload/replay, 4096 history limit and
redacted errors. They exercise actual WebLLM API type/shape but use
synthetic resident engine/authority; no genuine GPU, runtime model,
durable host or stop proof is tested. Implementation validation is
not independent QA; review and third-party QA remain required.
