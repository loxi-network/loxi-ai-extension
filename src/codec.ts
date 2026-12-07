import type { ChatCompletionRequestNonStreaming, ChatCompletionRequestStreaming,
  ChatCompletionMessageParam } from "@mlc-ai/web-llm";
import type { Binding, ModelIdentity } from "./contract.ts";
import { capture, fail, integer, record, shape, text, token } from "./data.ts";

type NativeCall = Readonly<{ id: string; name: string; arguments: string }>;
// Exact normalized shape of Coordinator wire.rs::PrincipalReply. The host
// sends this only through Engine::receive/Host::verify_result; no parsing of
// action JSON, selection or semantic decision occurs here.
export type PrincipalReply =
  | Readonly<{ protocol:"native_tools"; finish:"stop"|"tool_calls"|"length"; content:string|null; calls:readonly NativeCall[] }>
  | Readonly<{ protocol:"json"; finish:"stop"|"length"; content:string }>;
export type Usage = Readonly<{ inputTokens:number; outputTokens:number }>;
export type Observation =
  | Readonly<{ role:"principal"; reply:PrincipalReply; usage:Usage }>
  | Readonly<{ role:"worker"; status:"completed"|"partial"; text:string; usage:Usage }>;

export interface Prepared {
  readonly request: ChatCompletionRequestNonStreaming | ChatCompletionRequestStreaming;
  readonly inputTokens: number;
  readonly maxTokens: number;
  readonly outputBytes: number;
}
const MAX_REQUEST = 512 * 1024;
const MAX_DECISION = 128 * 1024;
const encoder = new TextEncoder();

function call(raw: unknown): NativeCall {
  if (!shape(raw,["id","type","function"]) || raw.type!=="function" || !token(raw.id) ||
    !shape(raw.function,["name","arguments"]) || !token(raw.function.name) ||
    !text(raw.function.arguments,MAX_DECISION)) fail("contract");
  return Object.freeze({id:raw.id,name:raw.function.name,arguments:raw.function.arguments});
}
function messages(raw: unknown, principal: boolean, native: boolean): ChatCompletionMessageParam[] {
  if (!Array.isArray(raw) || raw.length===0 || raw.length>128) fail();
  const out: ChatCompletionMessageParam[] = [];
  for (const [i,m] of raw.entries()) {
    if (!record(m)) fail();
    if (m.role==="user" || (principal && m.role==="system" && i===0)) {
      if (!shape(m,["role","content"]) || !text(m.content,65536)) fail();
      out.push({role:m.role,content:m.content});
    } else if (principal && m.role==="assistant") {
      if (!shape(m,["role","content"],["tool_calls"]) ||
        !(m.content===null||text(m.content,65536,true))) fail();
      if (Object.hasOwn(m,"tool_calls")) {
        if (!native || !Array.isArray(m.tool_calls) || m.tool_calls.length<1 || m.tool_calls.length>3) fail();
        const calls=m.tool_calls.map(call);
        if (new Set(calls.map(c=>c.id)).size!==calls.length || (m.content!==null&&m.content.trim())) fail();
        out.push({role:"assistant",content:m.content,tool_calls:calls.map(c=>({id:c.id,type:"function",function:{name:c.name,arguments:c.arguments}}))});
      } else {
        if (m.content===null) fail();
        out.push({role:"assistant",content:m.content});
      }
    } else if (principal && native && m.role==="tool") {
      if (!shape(m,["role","content","tool_call_id"]) || !text(m.content,65536,true) || !token(m.tool_call_id)) fail();
      out.push({role:"tool",content:m.content,tool_call_id:m.tool_call_id});
    } else fail();
  }
  return out;
}
export function prepare(raw: unknown, b: Binding, m: ModelIdentity): Prepared {
  if (!shape(raw,["messages","maxTokens","inputTokens","outputBytes","contract"]) ||
    !integer(raw.maxTokens,2048,1) || !integer(raw.inputTokens,m.contextTokens,1) ||
    raw.inputTokens+raw.maxTokens>m.contextTokens || !integer(raw.outputBytes,b.role==="worker"?65536:MAX_DECISION,1)) fail("contract");
  const principal=b.role==="principal", native=b.protocol==="native_tools";
  if (principal && !m.protocols.includes(b.protocol!)) fail("unsupported");
  const base={model:m.selector,messages:messages(raw.messages,principal,native),max_tokens:raw.maxTokens,n:1,temperature:0};
  let request:Prepared["request"];
  if (!principal) {
    if (raw.contract!==null) fail("contract");
    request={...base,stream:true,stream_options:{include_usage:true}};
  } else if (native) {
    if (!shape(raw.contract,["protocol","tools"]) || raw.contract.protocol!=="native_tools" ||
      !Array.isArray(raw.contract.tools) || raw.contract.tools.length>7) fail("contract");
    // Actual WebLLM 0.2.85 rewrites schemas/system prompts for some models,
    // JSON.parse/JSON.stringify-normalizes generated tool arguments, and
    // forces stop -> tool_calls. This loses the approved raw closed contract.
    // Do not adapt the Coordinator, reduce schemas, silently switch protocol,
    // or accept a provider-normalized argument as an exact raw decision.
    if (raw.contract.tools.length) fail("unsupported");
    request={...base,stream:false};
  } else {
    if (!shape(raw.contract,["protocol","schema"]) || raw.contract.protocol!=="json" ||
      !record(raw.contract.schema)) fail("contract");
    request={...base,stream:false,response_format:{type:"json_object",schema:JSON.stringify(raw.contract.schema)}};
  }
  // Supply the exact same deeply frozen, detached data to the host and
  // runtime. WebLLM 0.2.85 retains this request for lazy prefill; only its
  // already-unsupported tool path writes to request/messages. The supported
  // paths construct their own mutable generation config. No provider
  // mutation of this body is authorized, including nested message content.
  const immutable=capture(request) as Prepared["request"];
  if (encoder.encode(JSON.stringify(immutable)).length>MAX_REQUEST) fail("limit");
  return Object.freeze({request:immutable,inputTokens:raw.inputTokens,maxTokens:raw.maxTokens,outputBytes:raw.outputBytes});
}
function usage(raw:unknown,p:Prepared):Usage {
  if (!shape(raw,["prompt_tokens","completion_tokens","total_tokens"]) ||
    raw.prompt_tokens!==p.inputTokens || !integer(raw.completion_tokens,p.maxTokens,1) ||
    raw.total_tokens!==p.inputTokens+raw.completion_tokens) fail("contract");
  return Object.freeze({inputTokens:p.inputTokens,outputTokens:raw.completion_tokens});
}
function header(raw:unknown,object:string,selector:string):Record<string,unknown> {
  const v=capture(raw,true);
  if (!shape(v,["id","choices","model","object","created"],["usage","system_fingerprint"]) ||
    !token(v.id) || v.model!==selector || v.object!==object || !integer(v.created) ||
    !Array.isArray(v.choices)) fail("contract");
  return v;
}
export function decodePrincipal(raw:unknown,b:Binding,m:ModelIdentity,p:Prepared):Observation {
  const v=header(raw,"chat.completion",m.selector);
  if (!Array.isArray(v.choices) || v.choices.length!==1) fail("contract");
  const c=v.choices[0];
  if (!shape(c,["index","message","finish_reason"],["logprobs"]) || c.index!==0 ||
    (Object.hasOwn(c,"logprobs")&&c.logprobs!==null) ||
    !shape(c.message,["role","content"],["tool_calls"]) || c.message.role!=="assistant") fail("contract");
  const finish=c.finish_reason;
  if (finish!=="stop"&&finish!=="length"&&finish!=="tool_calls") fail("uncertain");
  const content=c.message.content;
  if (!(content===null||text(content,p.outputBytes,true))) fail("contract");
  let reply:PrincipalReply;
  if (b.protocol==="json") {
    if (finish==="tool_calls" || Object.hasOwn(c.message,"tool_calls") || !text(content,p.outputBytes)) fail("contract");
    reply=Object.freeze({protocol:"json",finish,content});
  } else if (b.protocol==="native_tools") {
    if (finish==="tool_calls"||Object.hasOwn(c.message,"tool_calls")||
      (finish==="stop"&&!text(content,p.outputBytes))) fail("contract");
    reply=Object.freeze({protocol:"native_tools",finish,content,calls:Object.freeze([])});
  } else fail("contract");
  if (encoder.encode(JSON.stringify(reply)).length>MAX_DECISION) fail("limit");
  return Object.freeze({role:"principal",reply,usage:usage(v.usage,p)});
}

// One private stream; no UI delta callback, no tool execution. The caller
// revalidates the real live boundary before and after each iterator step.
export class WorkerStream {
  #id:string|null=null;
  #created:number|null=null;
  #text="";
  #finish:"stop"|"length"|null=null;
  #usage:Usage|null=null;
  #chunks=0;
  #bytes=0;
  readonly #m:ModelIdentity;
  readonly #p:Prepared;
  constructor(m:ModelIdentity,p:Prepared) {this.#m=m;this.#p=p;}
  accept(raw:unknown):void {
    if (++this.#chunks>8192 || this.#usage) fail("contract");
    const v=header(raw,"chat.completion.chunk",this.#m.selector);
    if (!this.#id) { this.#id=v.id as string; this.#created=v.created as number; }
    if (v.id!==this.#id||v.created!==this.#created||!Array.isArray(v.choices)) fail("correlation");
    if (v.choices.length===0) {
      if (!this.#finish) fail("contract");
      this.#usage=usage(v.usage,this.#p);
      return;
    }
    if (this.#finish || v.choices.length!==1 || (Object.hasOwn(v,"usage")&&v.usage!==null)) fail("contract");
    const c=v.choices[0];
    if (!shape(c,["index","delta","finish_reason"],["logprobs"]) || c.index!==0 ||
      (Object.hasOwn(c,"logprobs")&&c.logprobs!==null) ||
      !shape(c.delta,[],["role","content"]) ||
      (Object.hasOwn(c.delta,"role")&&c.delta.role!=="assistant") ||
      (c.finish_reason!==null&&c.finish_reason!=="stop"&&c.finish_reason!=="length")) fail("contract");
    if (Object.hasOwn(c.delta,"content")&&c.delta.content!==null) {
      if (!text(c.delta.content,this.#p.outputBytes,true)) fail("contract");
      this.#bytes+=encoder.encode(c.delta.content).length;
      if (this.#bytes>this.#p.outputBytes) fail("limit");
      this.#text+=c.delta.content;
    }
    if (c.finish_reason!==null) this.#finish=c.finish_reason;
  }
  finish():Observation {
    if (!this.#finish || !this.#usage || !text(this.#text,this.#p.outputBytes)) fail("contract");
    return Object.freeze({role:"worker",status:this.#finish==="stop"?"completed":"partial",text:this.#text,usage:this.#usage});
  }
}
