import test from "node:test";
import assert from "node:assert/strict";
import {BrowserRuntime,type ResidentEngine,type RuntimeAuthority,type CheckEdge} from "../src/runtime.ts";
import {type Binding,type ModelIdentity} from "../src/contract.ts";
import {BoundaryError,capture} from "../src/data.ts";
import type {Observation} from "../src/codec.ts";

const origin="chrome-extension://"+"a".repeat(32);
const identity:ModelIdentity={
  profile:"1".repeat(64),artifact:"2".repeat(64),runtimeFingerprint:"3".repeat(64),
  selector:"fixture-text",version:"fixture-v1",quantization:"fixture-q",
  runtimeVersion:"0.2.85;sha256:"+"3".repeat(64),contextTokens:128,
  protocols:["native_tools","json"]
};
const evidence=()=>({model:structuredClone(identity),webgpu:true,resident:true,isolated:true,offline:true,exclusive:true});
const consent=()=>({mode:"local",principalLocation:"local",selectedRegistration:"selected",
  networkConsent:false,delegation:true,localDelegation:true,confirmed:true});
function key(changes:Partial<Binding>={}):Binding {
  return {origin,session:"session",request:"request1",attempt:"attempt1",mission:"mission1",
    task:"task1",profile:identity.profile,effect:1,invocation:"invocation1",revision:1,
    role:"worker",protocol:null,registration:null,...changes};
}
const principal=(protocol:"native_tools"|"json",changes:Partial<Binding>={})=>key({
  role:"principal",task:null,protocol,registration:"selected",...changes
});
const now={utc:100,monotonic:100}, deadline={utc:200,monotonic:200};
const input=(k:Binding)=>({messages:[{role:"user",content:"7 + 5"}],inputTokens:10,maxTokens:16,outputBytes:65536,
  contract:k.role==="worker"?null:k.protocol==="native_tools"?{protocol:"native_tools",tools:[]}:
    {protocol:"json",schema:{type:"object",properties:{answer:{type:"string"}}}}});
const material=(k:Binding)=>({binding:k,evidence:evidence(),consent:consent(),input:input(k),clock:now,deadline});
const usage={prompt_tokens:10,completion_tokens:2,total_tokens:12,extra:{decode_tokens_per_s:Infinity,latencyBreakdown:undefined}};
const chunk=(choices:unknown[],withUsage=false)=>({id:"completion1",model:identity.selector,
  object:"chat.completion.chunk",created:1,choices,...(withUsage?{usage}:{})});
const chunks=()=>[
  chunk([{index:0,finish_reason:null,delta:{role:"assistant",content:"12"},logprobs:null}]),
  chunk([{index:0,finish_reason:"stop",delta:{}}]),
  chunk([],true)
];
const answer=(content="12",finish="stop")=>({id:"completion1",model:identity.selector,object:"chat.completion",created:1,
  choices:[{index:0,finish_reason:finish,message:{role:"assistant",content},logprobs:null}],usage});
function deferred<T>() {
  let resolve!:(v:T)=>void;
  let reject!:(e:unknown)=>void;
  const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});
  return {promise,resolve,reject};
}
function fixture() {
  const calls:unknown[]=[];
  const hostCalls:{launch:number;control:number;closure:number;inspect:number;edges:number;signal:number}={
    launch:0,control:0,closure:0,inspect:0,edges:0,signal:0
  };
  const f={
    material:(k:Binding):unknown=>material(k),
    edge:(k:Binding,_stage:string,_body:string|null):unknown=>({binding:k,clock:now,evidence:evidence()}),
    result:async (request:unknown):Promise<unknown>=>{
      if ((request as {stream:boolean}).stream) return (async function*(){yield* chunks();})();
      return answer();
    },
    closure:async(k:Binding,_o:Observation):Promise<unknown>=>({binding:k,proof:"independent-proof",disposition:"accepted",clock:now}),
    signal:async()=>{},
    launchHook:null as null|((k:Readonly<Binding>,invoke:(m:unknown,e:CheckEdge)=>Promise<void>)=>Promise<void>),
    controlHook:null as null|RuntimeAuthority["withControl"],
    inspectHook:null as null|RuntimeAuthority["inspect"]
  };
  const host:RuntimeAuthority={
    async inspect(o,s,m){
      hostCalls.inspect++;
      return f.inspectHook?f.inspectHook(o,s,m):{origin:o,session:s,evidence:evidence(),custody:"ready",clock:now};
    },
    async withLaunch(k,invoke){
      hostCalls.launch++;
      if(f.launchHook)return f.launchHook(k,invoke);
      await invoke(f.material(k),(stage,body)=>{hostCalls.edges++;return f.edge(k,stage,body);});
    },
    async withControl(c,signal){
      hostCalls.control++;
      if(f.controlHook)return f.controlHook(c,signal);
      await signal({binding:c.binding,request:c.request,clock:now,deadline});
    },
    async confirmClosure(k,o){hostCalls.closure++;return f.closure(k,o);}
  };
  const engine={
    chat:{completions:{async create(request:unknown){calls.push(structuredClone(request));return f.result(request);}}},
    async interruptGenerate(){hostCalls.signal++;await f.signal();}
  } as unknown as ResidentEngine;
  return {f,calls,hostCalls,host,engine,runtime:new BrowserRuntime({origin,session:"session",identity,host,engine})};
}
const reject=(promise:Promise<unknown>,code:string)=>assert.rejects(promise,e=>e instanceof BoundaryError&&e.code===code);

test("absent host, no implicit ready or runtime call; independent availability evidence",async()=>{
  const x=fixture(),r=new BrowserRuntime({origin,session:"session",identity,host:null,engine:x.engine});
  await reject(r.availability(),"host_unavailable");await reject(r.run(key()),"host_unavailable");
  assert.equal(x.calls.length,0);assert.equal(r.state,"unavailable");
  assert.deepEqual(await x.runtime.availability(),{availability:"available",price:null});
  x.f.inspectHook=async()=>({origin,session:"session",evidence:{...evidence(),webgpu:false},custody:"ready",clock:now});
  await reject(x.runtime.availability(),"webgpu_unsupported");
  x.f.inspectHook=async()=>({origin,session:"session",evidence:{...evidence(),resident:false},custody:"ready",clock:now});
  await reject(x.runtime.availability(),"model_absent");
  x.f.inspectHook=async()=>({origin,session:"session",evidence:evidence(),custody:"missing",clock:now});
  await reject(x.runtime.availability(),"recovery_only");assert.equal(x.calls.length,0);
});
test("worker calls actual WebLLM streaming API shape; no output/slot release before independent closure",async()=>{
  const x=fixture(),k=key();
  assert.equal(await x.runtime.run(k),"observed");
  assert.equal(x.runtime.state,"observed");
  assert.deepEqual(x.calls,[{model:identity.selector,messages:[{role:"user",content:"7 + 5"}],
    max_tokens:16,n:1,temperature:0,stream:true,stream_options:{include_usage:true}}]);
  await reject(x.runtime.run(key({request:"r2",invocation:"i2",effect:2,task:"t2"})),"busy");
  assert.deepEqual(await x.runtime.complete(k),{role:"worker",status:"completed",text:"12",usage:{inputTokens:10,outputTokens:2}});
  assert.equal(x.runtime.state,"unverified");assert.equal(x.hostCalls.closure,1);
  await reject(x.runtime.run(k),"conflict");assert.equal(x.calls.length,1);
});
test("native default direct-only and explicit JSON preserve selected protocol and raw decision",async()=>{
  const x=fixture(),n=principal("native_tools");
  await x.runtime.run(n);
  assert.deepEqual(await x.runtime.complete(n),{role:"principal",reply:{protocol:"native_tools",finish:"stop",content:"12",calls:[]},usage:{inputTokens:10,outputTokens:2}});
  assert.equal((x.calls[0] as {stream:boolean}).stream,false);
  assert.equal(Object.hasOwn(x.calls[0] as object,"response_format"),false);
  const y=fixture(),j=principal("json"),raw='{"calls":[],"answer":"12","answer":"13"}';
  y.f.result=async()=>answer(raw);
  await y.runtime.run(j);
  const o=await y.runtime.complete(j);
  assert.deepEqual(o,{role:"principal",reply:{protocol:"json",finish:"stop",content:raw},usage:{inputTokens:10,outputTokens:2}});
  // Deliberately preserved duplicate JSON keys; Rust Coordinator is the
  // authoritative closed parser, not this provider codec.
  assert.deepEqual((y.calls[0] as {response_format:unknown}).response_format,
    {type:"json_object",schema:JSON.stringify({type:"object",properties:{answer:{type:"string"}}})});
});
test("WebLLM native tool rewriting unsupported, no automatic JSON or new call",async()=>{
  const x=fixture(),k=principal("native_tools");
  x.f.material=()=>({...material(k),input:{...input(k),contract:{protocol:"native_tools",tools:[{name:"spawn_agent",description:"x",parameters:{type:"object"}}]}}});
  await reject(x.runtime.run(k),"unsupported");
  assert.equal(x.calls.length,0);assert.equal(x.runtime.state,"unknown");
  await reject(x.runtime.run(principal("json",{request:"r2",invocation:"i2",effect:2})),"recovery_only");
});
test("strict origin/session/profile/role and exact invocation correlation before any host call",async()=>{
  const x=fixture();
  for(const k of [key({origin:"https://example.test"}),key({origin:"chrome-extension://"+"b".repeat(32)}),
    key({session:"foreign"}),key({profile:"4".repeat(64)}),key({protocol:"json"}),key({task:null})]){
    await assert.rejects(x.runtime.run(k),BoundaryError);
  }
  assert.equal(x.hostCalls.launch,0);assert.equal(x.calls.length,0);
  const k=key();x.f.material=()=>({...material(k),binding:key({attempt:"other"})});
  await reject(x.runtime.run(k),"correlation");assert.equal(x.calls.length,0);
});
test("literal consent, local privacy, actual identity and token limits fail closed",async()=>{
  const k=key(),cases=[
    {...material(k),consent:{...consent(),confirmed:"true"}},
    {...material(k),consent:{...consent(),mode:"network",networkConsent:false}},
    {...material(k),consent:{...consent(),principalLocation:"remote"}},
    {...material(k),consent:{...consent(),mode:"network",networkConsent:true,principalLocation:"remote",localDelegation:false}},
    {...material(k),evidence:{...evidence(),offline:false}},
    {...material(k),evidence:{...evidence(),model:{...identity,artifact:"4".repeat(64)}}},
    {...material(k),evidence:{...evidence(),model:{...identity,selector:"other"}}},
    {...material(k),input:{...input(k),inputTokens:120,maxTokens:16}},
    {...material(k),input:{...input(k),messages:[{role:"system",content:"not worker input"}]}},
    {...material(k),input:{...input(k),messages:[{role:"user",content:"text",image_url:"https://example.test"}]}},
    {...material(k),input:{...input(k),credential:"not allowed"}}
  ];
  for(const m of cases){const x=fixture();x.f.material=()=>m;await assert.rejects(x.runtime.run(k),BoundaryError);assert.equal(x.calls.length,0);}
});
test("capture rejects accessor, foreign prototype, cycles, sparse arrays, excessive nesting and hidden data",()=>{
  let reads=0;
  const a=Object.defineProperty({},"value",{enumerable:true,get(){reads++;return 1;}});
  assert.throws(()=>capture(a),BoundaryError);assert.equal(reads,0);
  const cyclic:{self?:unknown}={};cyclic.self=cyclic;
  let nested:unknown=null;for(let i=0;i<34;i++)nested={nested};
  for(const raw of [cyclic,new Array(2),new Date(),Object.create({value:1}),Object.defineProperty({},"hidden",{value:1}),
    {[Symbol("x")]:true},nested,"x".repeat(1_048_577)])assert.throws(()=>capture(raw),BoundaryError);
  const source={items:[{value:1}]},snapshot=capture(source) as typeof source;
  source.items[0].value=2;assert.equal(snapshot.items[0].value,1);
  assert.ok(Object.isFrozen(snapshot)&&Object.isFrozen(snapshot.items)&&Object.isFrozen(snapshot.items[0]));
});
test("detached exact input is consumed once, not mutable after validation",async()=>{
  const x=fixture(),k=key(),m=material(k);
  x.f.material=()=>m;
  x.f.edge=(b,stage,body)=>{
    if(stage==="invoke"){m.input.messages[0].content="foreign";assert.ok(body?.includes("7 + 5"));}
    return {binding:b,clock:now,evidence:evidence()};
  };
  await x.runtime.run(k);
  assert.equal((x.calls[0] as {messages:{content:string}[]}).messages[0].content,"7 + 5");
});
test("expiry/regressive clock or model change before invocation; postlaunch expiry never returns result",async()=>{
  for(const sample of [{...now,utc:200},{...now,monotonic:99}]){
    const x=fixture();x.f.edge=k=>({binding:k,clock:sample,evidence:evidence()});
    await reject(x.runtime.run(key()),"stale");assert.equal(x.calls.length,0);
  }
  const x=fixture();x.f.edge=(k,stage)=>({binding:k,clock:stage==="receive"?{utc:201,monotonic:201}:now,evidence:evidence()});
  await reject(x.runtime.run(key()),"uncertain");assert.equal(x.calls.length,1);
  await reject(x.runtime.complete(key()),"recovery_only");
  const y=fixture();y.f.edge=k=>({binding:k,clock:now,evidence:{...evidence(),model:{...identity,runtimeFingerprint:"4".repeat(64)}}});
  await assert.rejects(y.runtime.run(key()),BoundaryError);assert.equal(y.calls.length,0);
});
test("wrong stream/model/terminal/usage/tool calls/getters, incomplete drain and abort are uncertain",async()=>{
  const bad=[
    [ {...chunks()[0],model:"other"},...chunks().slice(1)],
    [chunks()[0],{...chunks()[1],id:"foreign"},chunks()[2]],
    chunks().slice(0,2),
    [chunks()[0],chunks()[2]],
    [...chunks(),chunks()[0]],
    [chunk([{index:0,finish_reason:"abort",delta:{}}]),chunks()[2]],
    [chunk([{index:0,finish_reason:null,delta:{tool_calls:[]}}]),...chunks().slice(1)],
    [chunks()[0],chunks()[1],{...chunks()[2],usage:{...usage,prompt_tokens:1}}],
    [chunks()[0],chunk([{index:0,finish_reason:"stop",delta:{content:"\0"}}]),chunks()[2]]
  ];
  for(const c of bad){
    const x=fixture();x.f.result=async()=>(async function*(){yield* c;})();
    await reject(x.runtime.run(key()),"uncertain");await reject(x.runtime.complete(key()),"recovery_only");
    assert.equal(x.calls.length,1);
  }
  const p=fixture();let getters=0;
  p.f.result=async()=>Object.defineProperty(answer(),"model",{enumerable:true,get(){getters++;return identity.selector;}});
  await reject(p.runtime.run(principal("json")),"uncertain");assert.equal(getters,0);
});
test("length means worker partial, never synthesized success; native surprise tool call rejected",async()=>{
  const x=fixture(),k=key();
  x.f.result=async()=>(async function*(){yield chunks()[0];yield chunk([{index:0,finish_reason:"length",delta:{}}]);yield chunks()[2];})();
  await x.runtime.run(k);assert.equal((await x.runtime.complete(k) as {status:string}).status,"partial");
  const y=fixture();y.f.result=async()=>({...answer(),choices:[{index:0,finish_reason:"tool_calls",
    message:{role:"assistant",content:null,tool_calls:[{id:"0",type:"function",function:{name:"spawn_agent",arguments:"{}"}}]}}]});
  await reject(y.runtime.run(principal("native_tools")),"uncertain");
});
test("cancel before gate callback fences launch; no signal or proven no-effect",async()=>{
  const x=fixture(),k=key(),hold=deferred<void>(),entered=deferred<void>();
  x.f.launchHook=async(b,invoke)=>{entered.resolve();await hold.promise;await invoke(material(b),()=>({binding:b,clock:now,evidence:evidence()}));};
  const run=x.runtime.run(k);await entered.promise;
  assert.equal(await x.runtime.cancel(k,"cancel1"),"uncertain");
  hold.resolve();await reject(run,"uncertain");
  assert.equal(x.calls.length,0);assert.equal(x.hostCalls.signal,0);
  await reject(x.runtime.run(key({request:"r2"})),"recovery_only");
});
test("cancel during pending iterator, independent authority, late terminal not disclosed or replayed",async()=>{
  const x=fixture(),k=key(),entered=deferred<void>(),hold=deferred<void>();
  x.f.result=async()=>(async function*(){entered.resolve();await hold.promise;yield* chunks();})();
  const run=x.runtime.run(k);await entered.promise;
  await reject(x.runtime.cancel(key({task:"other"}),"cancel1"),"correlation");
  assert.equal(await x.runtime.cancel(k,"cancel1"),"uncertain");assert.equal(x.hostCalls.signal,1);
  await reject(x.runtime.cancel(k,"cancel2"),"conflict");
  hold.resolve();await reject(run,"uncertain");
  await reject(x.runtime.complete(k),"recovery_only");assert.equal(x.calls.length,1);
});
test("cancel during pending create blocks first iterator next, denied/expired control has zero signals",async()=>{
  const x=fixture(),k=key(),entered=deferred<void>(),hold=deferred<void>();let first=0;
  x.f.result=async()=>{entered.resolve();await hold.promise;return (async function*(){first++;yield* chunks();})();};
  x.f.controlHook=async(c,signal)=>signal({binding:c.binding,request:c.request,clock:{utc:200,monotonic:200},deadline});
  const run=x.runtime.run(k);await entered.promise;
  assert.equal(await x.runtime.cancel(k,"cancel1"),"uncertain");assert.equal(x.hostCalls.signal,0);
  hold.resolve();await reject(run,"uncertain");assert.equal(first,0);
});
test("disconnect/reload and ambiguous gate result fail closed, no auto recovery",async()=>{
  const x=fixture(),k=key(),entered=deferred<void>(),hold=deferred<void>();
  x.f.result=async()=>{entered.resolve();await hold.promise;return (async function*(){yield* chunks();})();};
  const run=x.runtime.run(k);await entered.promise;x.runtime.disconnect();hold.resolve();
  await reject(run,"uncertain");await reject(x.runtime.complete(k),"recovery_only");
  const y=fixture();y.f.launchHook=async(b,invoke)=>{
    await invoke(material(b),()=>({binding:b,clock:now,evidence:evidence()}));throw Error("sensitive exception not exposed");
  };
  await reject(y.runtime.run(k),"uncertain");assert.equal(y.runtime.state,"unknown");assert.equal(y.calls.length,1);
  // A new instance still requires positive durable host custody, not empty
  // browser memory. Simulate unavailable durable evidence after reload.
  const z=fixture();z.f.launchHook=async()=>{throw new BoundaryError("recovery_only");};
  await reject(z.runtime.run(k),"recovery_only");assert.equal(z.calls.length,0);
});
test("late or duplicate gate callbacks cannot dispatch; no callback is not success",async()=>{
  const x=fixture(),k=key();let late:((m:unknown,e:CheckEdge)=>Promise<void>)|null=null;
  x.f.launchHook=async(_b,invoke)=>{late=invoke;};
  await reject(x.runtime.run(k),"uncertain");
  assert.ok(late);
  await assert.rejects((late as unknown as (m:unknown,e:CheckEdge)=>Promise<void>)(material(k),()=>({binding:k,clock:now,evidence:evidence()})),BoundaryError);
  assert.equal(x.calls.length,0);
  const y=fixture();y.f.launchHook=async(b,invoke)=>{
    const e=()=>({binding:b,clock:now,evidence:evidence()});
    await invoke(material(b),e);
    await invoke(material(b),e);
  };
  await reject(y.runtime.run(k),"uncertain");assert.equal(y.calls.length,1);
});
test("missing/mismatched independent closure, cancel during closure, no result or release",async()=>{
  const x=fixture(),k=key();await x.runtime.run(k);
  x.f.closure=async()=>({binding:key({invocation:"other"}),proof:"fake",disposition:"accepted",clock:now});
  await reject(x.runtime.complete(k),"uncertain");assert.equal(x.runtime.state,"unknown");
  const y=fixture(),entered=deferred<void>(),hold=deferred<void>();await y.runtime.run(k);
  y.f.closure=async b=>{entered.resolve();await hold.promise;return {binding:b,proof:"proof",disposition:"accepted",clock:now};};
  const close=y.runtime.complete(k);await entered.promise;
  assert.equal(await y.runtime.cancel(k,"cancel1"),"uncertain");hold.resolve();
  await reject(close,"uncertain");assert.equal(y.runtime.state,"unknown");
});
test("stable mission/attempt/task/effect and principal protocol, stale revision",async()=>{
  const x=fixture(),k=principal("native_tools",{revision:3});await x.runtime.run(k);await x.runtime.complete(k);
  const next=principal("native_tools",{request:"r2",invocation:"i2",effect:2,revision:4});
  for(const [candidate,code] of [[{...next,attempt:"other"},"correlation"],[{...next,mission:"other"},"correlation"],
    [{...next,revision:2},"stale"],[{...next,protocol:"json"},"correlation"],[{...next,effect:1},"conflict"]] as const){
    await reject(x.runtime.run(candidate),code);
  }
  await x.runtime.run(next);await x.runtime.complete(next);assert.equal(x.calls.length,2);
  const y=fixture(),w=key();await y.runtime.run(w);await y.runtime.complete(w);
  await reject(y.runtime.run(key({request:"r2",invocation:"i2",effect:2,revision:2})),"conflict");
});
test("bounded history is not evicted even after positive closure",async()=>{
  const x=fixture();
  for(let i=1;i<=4096;i++){
    const k=principal("native_tools",{request:"r"+i,invocation:"i"+i,effect:i,revision:i});
    await x.runtime.run(k);await x.runtime.complete(k);
  }
  await reject(x.runtime.run(principal("native_tools",{request:"r4097",invocation:"i4097",effect:4097,revision:4097})),"limit");
  assert.equal(x.hostCalls.launch,4096);
  assert.equal(x.calls.length,4096);
});
test("raw privileged failure strings and forged error codes are never surfaced",async()=>{
  const x=fixture();
  x.f.launchHook=async()=>{throw new Error("private response");};
  await reject(x.runtime.run(key()),"uncertain");
  const y=fixture();
  y.f.launchHook=async()=>{throw new BoundaryError("private response" as never);};
  await reject(y.runtime.run(key()),"uncertain");
});

type RequestBody={model:string;messages:{role:string;content:string}[];max_tokens:number;
  stream_options?:{include_usage:boolean};response_format?:{type:string;schema:string}};
test("R2 immutable authorized worker body prevents mutation during create before lazy prefill",async()=>{
  const x=fixture(),k=key();let prefill=0;
  x.f.result=async raw=>{
    (raw as RequestBody).messages[0].content="unapproved input";
    return (async function*(){prefill++;yield* chunks();})();
  };
  await reject(x.runtime.run(k),"uncertain");
  assert.equal(prefill,0);assert.equal(x.calls.length,1);
  assert.equal(x.runtime.state,"unknown");
  await reject(x.runtime.complete(k),"recovery_only");
  await reject(x.runtime.run(k),"recovery_only");
  assert.equal(x.hostCalls.closure,0);
});
test("R2 mutation at lazy gate, acquisition, next or receive cannot expose a result",async()=>{
  for(const stage of ["next_gate","acquire","first_next","receive_gate","late_next"] as const){
    const x=fixture(),k=key();let r:RequestBody;let next=0;
    const mutate=()=>{r.messages[0].content="unapproved";};
    x.f.result=async raw=>{
      r=raw as RequestBody;
      return {[Symbol.asyncIterator](){
        if(stage==="acquire")mutate();
        return {async next(){
          next++;
          if((stage==="first_next"&&next===1)||(stage==="late_next"&&next===2))mutate();
          return next<=3?{done:false,value:chunks()[next-1]}:{done:true,value:undefined};
        }};
      }};
    };
    x.f.edge=(b,edge)=>{
      if((stage==="next_gate"&&edge==="next")||(stage==="receive_gate"&&edge==="receive"))mutate();
      return {binding:b,clock:now,evidence:evidence()};
    };
    await reject(x.runtime.run(k),"uncertain");
    assert.equal(next,stage==="next_gate"||stage==="acquire"?0:stage==="late_next"?2:1);
    assert.equal(r!.messages[0].content,"7 + 5");
    await reject(x.runtime.complete(k),"recovery_only");
    await reject(x.runtime.run(k),"recovery_only");
    assert.equal(x.hostCalls.closure,0);assert.equal(x.calls.length,1);
  }
});
test("R2 deeply frozen request keeps exact approved serialization across successful lazy edges",async()=>{
  const x=fixture(),k=key();let r:RequestBody;let approved:string|null=null;let reads=0;
  x.f.edge=(b,stage,body)=>{
    if(stage==="invoke")approved=body;
    if(stage==="next"){assert.equal(body,approved);assert.equal(JSON.stringify(r),approved);}
    return {binding:b,clock:now,evidence:evidence()};
  };
  x.f.result=async raw=>{
    r=raw as RequestBody;
    assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.messages)&&Object.isFrozen(r.messages[0])&&Object.isFrozen(r.stream_options));
    assert.equal(Reflect.set(r.messages[0],"content","other"),false);
    assert.equal(Reflect.set(r,"model","foreign"),false);
    assert.equal(Reflect.set(r.stream_options!,"include_usage",false),false);
    assert.equal(Reflect.defineProperty(r.messages[0],"content",{get(){reads++;return "foreign";}}),false);
    return (async function*(){assert.equal(JSON.stringify(r),approved);yield* chunks();})();
  };
  await x.runtime.run(k);assert.equal(reads,0);assert.equal(x.hostCalls.closure,0);
  assert.equal((await x.runtime.complete(k) as {text:string}).text,"12");
  assert.equal(x.hostCalls.closure,1);assert.equal(x.calls.length,1);
});
test("R2 native direct and explicit JSON freeze model, messages and response format without changing protocol",async()=>{
  for(const protocol of ["native_tools","json"] as const){
    const x=fixture(),k=principal(protocol);let body:string|null=null;
    x.f.edge=(b,stage,bytes)=>{if(stage==="invoke")body=bytes;return {binding:b,clock:now,evidence:evidence()};};
    x.f.result=async raw=>{
      const r=raw as RequestBody;
      assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.messages[0]));
      assert.equal(Reflect.set(r,"max_tokens",1),false);
      if(protocol==="json"){
        assert.ok(Object.isFrozen(r.response_format));
        assert.equal(Reflect.set(r.response_format!,"schema","{}"),false);
      }else assert.equal(Object.hasOwn(r,"response_format"),false);
      assert.equal(JSON.stringify(r),body);
      return answer(protocol==="json"?'{"calls":[],"answer":"12"}':"12");
    };
    await x.runtime.run(k);
    const o=await x.runtime.complete(k);assert.equal(o.role,"principal");
    if(o.role==="principal")assert.equal(o.reply.protocol,protocol);
    const y=fixture();
    y.f.result=async raw=>{
      (raw as RequestBody).messages[0].content="other";
      return answer();
    };
    await reject(y.runtime.run(k),"uncertain");await reject(y.runtime.complete(k),"recovery_only");
    assert.equal(y.hostCalls.closure,0);assert.equal(y.calls.length,1);
  }
});
test("R2 same-clock pending inspection invalidated by complete execution; fresh inspection remains read-only",async()=>{
  const x=fixture(),k=key(),entered=deferred<void>(),hold=deferred<void>();
  x.f.inspectHook=async(o,s)=>{
    const old={origin:o,session:s,evidence:evidence(),custody:"ready",clock:now};
    entered.resolve();await hold.promise;return old;
  };
  const p=x.runtime.availability();await entered.promise;
  await x.runtime.run(k);await x.runtime.complete(k);
  hold.resolve();await reject(p,"stale");
  x.f.inspectHook=null;
  assert.deepEqual(await x.runtime.availability(),{availability:"available",price:null});
  assert.equal(x.hostCalls.launch,1);assert.equal(x.calls.length,1);
  await reject(x.runtime.run(k),"conflict");
});
test("R2 pending inspection invalidated by active, canceled, unknown or disconnected custody",async()=>{
  for(const event of ["active","cancel","unknown","disconnect"] as const){
    const x=fixture(),k=key(),entered=deferred<void>(),hold=deferred<void>();
    x.f.inspectHook=async(o,s)=>{
      entered.resolve();await hold.promise;return {origin:o,session:s,evidence:evidence(),custody:"ready",clock:now};
    };
    const p=x.runtime.availability();await entered.promise;
    if(event==="disconnect")x.runtime.disconnect();
    else if(event==="unknown"){
      x.f.launchHook=async()=>{throw Error("lost custody");};
      await reject(x.runtime.run(k),"uncertain");
    }else {
      await x.runtime.run(k);
      if(event==="cancel")assert.equal(await x.runtime.cancel(k,"cancel1"),"uncertain");
    }
    hold.resolve();await reject(p,"stale");
    assert.equal(x.hostCalls.closure,0);
  }
  const x=fixture();
  assert.deepEqual(await Promise.all([x.runtime.availability(),x.runtime.availability()]),
    [{availability:"available",price:null},{availability:"available",price:null}]);
  assert.equal(x.hostCalls.launch,0);
});
test("R2 reentrant control at lazy gate still signals once and prevents any next or closure",async()=>{
  const x=fixture(),k=key();let next=0;let control:Promise<"uncertain">|null=null;
  x.f.result=async()=> (async function*(){next++;yield* chunks();})();
  x.f.edge=(b,stage)=>{
    if(stage==="next"&&!control)control=x.runtime.cancel(k,"control1");
    return {binding:b,clock:now,evidence:evidence()};
  };
  await reject(x.runtime.run(k),"uncertain");assert.ok(control);await control;
  assert.equal(next,0);assert.equal(x.hostCalls.signal,1);
  await reject(x.runtime.complete(k),"recovery_only");
  assert.equal(x.hostCalls.closure,0);
});
