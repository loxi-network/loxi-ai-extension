import type { MLCEngineInterface } from "@mlc-ai/web-llm";
import { binding, clock, consent, evidence, model, type Binding, type Clock,
  type ModelIdentity } from "./contract.ts";
import { decodePrincipal, prepare, WorkerStream, type Observation } from "./codec.ts";
import { capture, codeOf, equal, fail, integer, origin, shape, token, type Code } from "./data.ts";

// Actual installed WebLLM interface, restricted to generation and interruption.
// No constructor, reload, model pull, unload, remote endpoint or cache API.
export type ResidentEngine = Pick<MLCEngineInterface, "chat"|"interruptGenerate">;
type Edge = "invoke"|"next"|"receive";
export type CheckEdge = (stage:Edge, exactBody:string|null)=>unknown;
export interface Control {
  readonly binding: Readonly<Binding>;
  readonly request: string;
}
export interface RuntimeAuthority {
  // Privileged, read-only authenticated local custody/model inspection.
  inspect(origin:string, session:string, identity:Readonly<ModelIdentity>):Promise<unknown>;
  // Adapt the actual Coordinator Host::with_effect + durable original effect
  // intent and browser custody. Must authenticate exact scope, revision,
  // task/registration/selection, canonical AI/Core identity, permissions,
  // data materialization, actual tokenizer/privacy/quota and live deadlines.
  // Invoke at most once, await the callback, and preserve the authorization
  // boundary at the actual asynchronous launch/iterator edges. Error may
  // mean the intent committed. This is not a transport DTO or a default gate.
  withLaunch(key:Readonly<Binding>, invoke:(material:unknown,edge:CheckEdge)=>Promise<void>):Promise<void>;
  // Independent current control authority for the original invocation, even
  // after execution expiry. Never reinterpret a cancel as a new start.
  withControl(control:Readonly<Control>, signal:(authority:unknown)=>Promise<void>):Promise<void>;
  // Authenticate independent positive stop of original GPU/device/worker,
  // actual output/disposition and durable closure, then authorize disclosure.
  // No proof based on an EOF, WebLLM finish, cancel, timeout or missing entry.
  // Required before returning the candidate or reusing this physical slot.
  confirmClosure(key:Readonly<Binding>, observation:Observation):Promise<unknown>;
}
type Phase = "preparing"|"running"|"observed"|"unknown";
interface Attempt {
  readonly key:Readonly<Binding>;
  phase:Phase;
  launched:boolean;
  control:boolean;
  closing:boolean;
  candidate:Observation|null;
}
interface MissionHistory {
  attempt:string;
  revision:number;
  principal:readonly [string,string,string]|null;
  consent:unknown;
}
const MAX_HISTORY=4096;
function safeCode(error:unknown):Code {
  return codeOf(error,"uncertain");
}
function readStep(raw:unknown):{done:boolean;value:unknown} {
  // Iterator is privileged runtime code; never read a getter in its result.
  if (!raw || typeof raw!=="object" ||
    ![Object.prototype,null].includes(Object.getPrototypeOf(raw))) fail("contract");
  const keys=Reflect.ownKeys(raw);
  if (keys.length!==2 || !keys.includes("done") || !keys.includes("value")) fail("contract");
  const d=Object.getOwnPropertyDescriptor(raw,"done"), v=Object.getOwnPropertyDescriptor(raw,"value");
  if (!d || !v || !Object.hasOwn(d,"value") || !Object.hasOwn(v,"value") ||
    !d.enumerable || !v.enumerable || typeof d.value!=="boolean") fail("contract");
  if (d.value && v.value!==undefined) fail("contract");
  return {done:d.value,value:v.value};
}

/**
 * In-process extension-document adapter. All constructor arguments except
 * plain identity are trusted composition, never selected from a page message.
 * One slot, no second durable journal, no model/Principal selection.
 * History is only an additional bounded local defense. A new instance or
 * browser reload is NOT authority to use a slot: host custody is mandatory.
 */
export class BrowserRuntime {
  readonly #origin:string;
  readonly #session:string;
  readonly #identity:Readonly<ModelIdentity>;
  readonly #engine:ResidentEngine|null;
  readonly #host:RuntimeAuthority|null;
  #active:Attempt|null=null;
  #sealed=false;
  // Local identity fence, not a durable custody token or execution permit.
  // A fresh symbol cannot alias an older inspection even at the same clock.
  #custodyEpoch=Symbol();
  #requests=new Set<string>();
  #invocations=new Set<string>();
  #effects=new Set<string>();
  #tasks=new Set<string>();
  #missions=new Map<string,MissionHistory>();
  #attempts=new Map<string,string>();
  #lastClock:Clock|null=null;
  constructor(config:{origin:string;session:string;identity:unknown;engine:ResidentEngine|null;host:RuntimeAuthority|null}) {
    if (!origin(config.origin)||!token(config.session)) fail("unauthorized");
    this.#origin=config.origin;
    this.#session=config.session;
    this.#identity=model(config.identity);
    this.#engine=config.engine;
    this.#host=config.host;
  }
  get state():"unavailable"|"unverified"|"preparing"|"running"|"observed"|"unknown"|"recovery_only" {
    if (this.#active) return this.#active.phase;
    if (this.#sealed) return "recovery_only";
    return this.#host&&this.#engine?"unverified":"unavailable";
  }
  #key(raw:unknown):Readonly<Binding> {
    const k=binding(raw,this.#origin,this.#session);
    if (k.profile!==this.#identity.profile) fail("correlation");
    return k;
  }
  #unknown(a:Attempt):void {
    if (this.#active!==a) return;
    this.#custodyEpoch=Symbol();
    a.phase="unknown";
    a.candidate=null;
    this.#sealed=true;
  }
  #clock(raw:unknown):Clock {
    const c=clock(raw);
    if (this.#lastClock && (c.utc<this.#lastClock.utc || c.monotonic<this.#lastClock.monotonic)) fail("stale");
    this.#lastClock=c;
    return c;
  }
  #ensure(a:Attempt):void {
    if (this.#active!==a || this.#sealed || a.control || a.phase==="unknown") fail("uncertain");
  }
  // Read-only inspection. "ready" requires positive durable host custody,
  // not absence of our local active object. No model list/ranking/estimate.
  async availability():Promise<Readonly<{availability:"available";price:null}>> {
    if (!this.#host) fail("host_unavailable");
    if (this.#sealed) fail("recovery_only");
    if (this.#active) fail("busy");
    const epoch=this.#custodyEpoch;
    try {
      const r=capture(await this.#host.inspect(this.#origin,this.#session,this.#identity));
      if (this.#sealed||this.#active||epoch!==this.#custodyEpoch) fail("stale");
      if (!shape(r,["origin","session","evidence","custody","clock"]) ||
        r.origin!==this.#origin || r.session!==this.#session) fail("correlation");
      this.#clock(r.clock);
      evidence(r.evidence,this.#identity);
      if (r.custody!=="ready") fail("recovery_only");
      if (!this.#engine) fail("model_absent");
      if (this.#sealed||this.#active||epoch!==this.#custodyEpoch) fail("stale");
      return Object.freeze({availability:"available",price:null});
    } catch(e) { fail(safeCode(e)); }
  }
  #reserve(k:Readonly<Binding>):MissionHistory {
    if (this.#requests.size>=MAX_HISTORY || this.#effects.size>=MAX_HISTORY ||
      this.#missions.size>=MAX_HISTORY || this.#invocations.size>=MAX_HISTORY) fail("limit");
    const effect=JSON.stringify([k.mission,k.effect]), task=JSON.stringify([k.mission,k.task]);
    if (this.#requests.has(k.request)||this.#effects.has(effect)||this.#invocations.has(k.invocation)||
      (k.role==="worker"&&this.#tasks.has(task))) fail("conflict");
    const known=this.#missions.get(k.mission), oldMission=this.#attempts.get(k.attempt);
    if ((known&&known.attempt!==k.attempt)||(oldMission&&oldMission!==k.mission)) fail("correlation");
    if (known&&k.revision<known.revision) fail("stale");
    const h=known??{attempt:k.attempt,revision:k.revision,principal:null,consent:null};
    if (k.role==="principal") {
      const selected:[string,string,string]=[k.registration!,k.profile,k.protocol!];
      if (h.principal&&!equal(h.principal,selected)) fail("correlation");
      h.principal=Object.freeze(selected);
    }
    h.revision=k.revision;
    this.#missions.set(k.mission,h);this.#attempts.set(k.attempt,k.mission);
    this.#requests.add(k.request);this.#effects.add(effect);this.#invocations.add(k.invocation);
    if (k.role==="worker") this.#tasks.add(task);
    return h;
  }
  // Executes only an explicitly issued effect. No public model selection or
  // start permit escapes. Success here means observed response, not stop.
  async run(raw:unknown):Promise<"observed"> {
    const k=this.#key(raw);
    if (!this.#host) fail("host_unavailable");
    if (this.#sealed) fail("recovery_only");
    if (this.#active) fail("busy");
    const h=this.#reserve(k);
    const a:Attempt={key:k,phase:"preparing",launched:false,control:false,closing:false,candidate:null};
    this.#custodyEpoch=Symbol();
    this.#active=a;
    let callback=false, gateOpen=true;
    try {
      await this.#host.withLaunch(k,async (rawMaterial,edge)=>{
        if (!gateOpen || callback || this.#active!==a) { this.#unknown(a);fail("uncertain"); }
        callback=true;
        this.#ensure(a);
        const g=capture(rawMaterial);
        if (!shape(g,["binding","evidence","consent","input","deadline","clock"]) ||
          !equal(this.#key(g.binding),k) || !shape(g.deadline,["utc","monotonic"]) ||
          !integer(g.deadline.utc)||!integer(g.deadline.monotonic)) fail("correlation");
        const deadline={utc:g.deadline.utc,monotonic:g.deadline.monotonic};
        const initial=this.#clock(g.clock);
        if (initial.utc>=deadline.utc||initial.monotonic>=deadline.monotonic) fail("stale");
        evidence(g.evidence,this.#identity);
        consent(g.consent,k);
        if (h.consent!==null&&!equal(h.consent,g.consent)) fail("correlation");
        h.consent=g.consent;
        const prepared=prepare(g.input,k,this.#identity);
        // prepared.request is the exact deeply frozen snapshot passed to
        // WebLLM. Its serialized body cannot diverge across lazy edges.
        const serialized=JSON.stringify(prepared.request);
        if (!this.#engine) fail("model_absent");
        const completions=this.#engine.chat.completions;
        const create=completions.create.bind(completions) as typeof completions.create;
        const check=(stage:Edge,body:string|null)=>{
          this.#ensure(a);
          if (!gateOpen) fail("uncertain");
          const r=capture(edge(stage,body));
          if (!shape(r,["binding","clock","evidence"])||!equal(this.#key(r.binding),k)) fail("correlation");
          const now=this.#clock(r.clock);
          if (now.utc>=deadline.utc||now.monotonic>=deadline.monotonic) fail("stale");
          evidence(r.evidence,this.#identity);
          this.#ensure(a);
        };
        check("invoke",serialized);
        // Mark before invoking the actual API. Promise rejection is ambiguous.
        a.launched=true;a.phase="running";
        let result:Observation;
        if (prepared.request.stream===true) {
          const stream=await create(prepared.request);
          // In WebLLM, first iterator.next may perform the actual prefill.
          this.#ensure(a);
          const acquire=stream[Symbol.asyncIterator].bind(stream);
          check("next",serialized);
          const iterator=acquire();
          this.#ensure(a);
          // Resolve the privileged iterator method before the actual edge
          // check, rather than invoking a getter after authorizing next.
          const next=iterator.next.bind(iterator);
          const collector=new WorkerStream(this.#identity,prepared);
          for (;;) {
            check("next",serialized);
            const step=readStep(await next());
            check("receive",null);
            if (step.done) break;
            collector.accept(step.value);
            this.#ensure(a);
          }
          result=collector.finish();
        } else {
          const rawReply=await create(prepared.request);
          check("receive",null);
          result=decodePrincipal(rawReply,k,this.#identity,prepared);
        }
        this.#ensure(a);
        // Never publish from a streaming delta or even a drained terminal.
        a.candidate=result;
      });
      gateOpen=false;
      this.#ensure(a);
      if (!callback||!a.candidate) fail("uncertain");
      this.#custodyEpoch=Symbol();
      a.phase="observed";
      return "observed";
    } catch(e) {
      gateOpen=false;
      this.#unknown(a);
      // Typed prelaunch error is not no-effect evidence; custody stays held.
      fail(a.launched?"uncertain":safeCode(e));
    }
  }
  // Exact cancellation authority; only one signal, never a proof of stop.
  async cancel(raw:unknown, request:unknown):Promise<"uncertain"> {
    const k=this.#key(raw), a=this.#active;
    if (!this.#host) fail("host_unavailable");
    if (!a||!equal(a.key,k)||!token(request)||request===k.request) fail("correlation");
    if (a.control||this.#requests.has(request)) fail("conflict");
    // Latch BEFORE asynchronous authorization to fence a concurrent next().
    a.control=true;
    this.#unknown(a);
    if (this.#requests.size>=MAX_HISTORY) fail("limit");
    this.#requests.add(request);
    const c=Object.freeze({binding:k,request});
    let callback=false,open=true;
    try {
      await this.#host.withControl(c,async rawAuthority=>{
        if (!open||callback||this.#active!==a) fail("uncertain");
        callback=true;
        const v=capture(rawAuthority);
        if (!shape(v,["binding","request","clock","deadline"]) ||
          !equal(this.#key(v.binding),k)||v.request!==request||
          !shape(v.deadline,["utc","monotonic"])||!integer(v.deadline.utc)||!integer(v.deadline.monotonic)) fail("correlation");
        const now=this.#clock(v.clock);
        if (now.utc>=v.deadline.utc||now.monotonic>=v.deadline.monotonic) fail("stale");
        if (a.launched && this.#engine) await this.#engine.interruptGenerate();
      });
      if (!callback) fail("uncertain");
      return "uncertain";
    } catch { return "uncertain"; }
    finally {open=false;}
  }
  // Positive independent, durable closure of the exact observed attempt.
  // No unresolved attempt can be made ready by this interface. Recovery of
  // Unknown/disconnect/reload is external authorized custody, not replay.
  async complete(raw:unknown):Promise<Observation> {
    const k=this.#key(raw),a=this.#active;
    if (!this.#host) fail("host_unavailable");
    if (!a||!equal(a.key,k)) fail("correlation");
    if (a.closing) fail("busy");
    if (a.phase!=="observed"||!a.candidate||a.control||this.#sealed) fail("recovery_only");
    const candidate=a.candidate;
    this.#custodyEpoch=Symbol();
    a.closing=true;
    try {
      const r=capture(await this.#host.confirmClosure(k,candidate));
      this.#ensure(a);
      if (!shape(r,["binding","proof","disposition","clock"])||
        !equal(this.#key(r.binding),k)||!token(r.proof)||r.disposition!=="accepted") fail("correlation");
      this.#clock(r.clock);
      this.#ensure(a);
      this.#custodyEpoch=Symbol();
      this.#active=null;
      return candidate;
    } catch {this.#unknown(a);fail("uncertain");}
  }
  disconnect():void {
    this.#custodyEpoch=Symbol();
    this.#sealed=true;
    if (this.#active) this.#unknown(this.#active);
    // No background signal or new process. External custody supervises the
    // original runtime independently, even if this context is destroyed.
  }
}
