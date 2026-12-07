import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allowedPopup,acceptStatusPort,isUnavailableStatus,STATUS_PORT,type StatusPort} from "../src/status-port.ts";
const id="a".repeat(32),origin="chrome-extension://"+id;
const sender={id,origin,url:origin+"/popup.html",documentId:"doc",frameId:0,documentLifecycle:"active"};
const request="00000000-0000-4000-8000-000000000001";
function listeners<T>() {
  const fs=new Set<(v:T)=>void>();
  return {addListener:(f:(v:T)=>void)=>{fs.add(f);},removeListener:(f:(v:T)=>void)=>{fs.delete(f);},
    emit:(v:T)=>{for(const f of [...fs])f(v);},get size(){return fs.size;}};
}
function fake(s:unknown=sender,name=STATUS_PORT){
  const sent:unknown[]=[],onMessage=listeners<unknown>(),onDisconnect=listeners<StatusPort>();
  let closed=0;
  const p:StatusPort={name,sender:s,onMessage,onDisconnect,postMessage:v=>sent.push(v),disconnect:()=>{closed++;onDisconnect.emit(p);}};
  return {p,sent,onMessage,onDisconnect,get closed(){return closed;}};
}
test("manifest contains no network/host permissions, content scripts, external or public bridge",()=>{
  const m=JSON.parse(readFileSync(new URL("../manifest.json",import.meta.url),"utf8"));
  assert.deepEqual(m.permissions,[]);assert.deepEqual(m.host_permissions,[]);
  for(const k of ["content_scripts","externally_connectable","optional_permissions","optional_host_permissions","web_accessible_resources"])
    assert.equal(Object.hasOwn(m,k),false);
  assert.match(m.content_security_policy.extension_pages,/connect-src 'none'/);
});
test("foreign origin, id, path, child frame, opaque document and accessor denied",()=>{
  assert.ok(allowedPopup(sender,id));
  let reads=0;
  for(const s of [{...sender,origin:"https://example.test"},{...sender,id:"b".repeat(32)},
    {...sender,url:origin+"/popup.html?other"},{...sender,url:origin+"/offscreen.html"},
    {...sender,frameId:1},{...sender,documentLifecycle:"prerender"},{...sender,documentId:""},
    {...sender,tab:{}},Object.defineProperty({...sender},"origin",{enumerable:true,get(){reads++;return origin;}})]){
    assert.equal(allowedPopup(s,id),false);const f=fake(s);acceptStatusPort(f.p,id);assert.equal(f.closed,1);assert.equal(f.onMessage.size,0);
  }
  assert.equal(reads,0);
});
test("port is single request public status only; replay and private payload not forwarded",()=>{
  const f=fake();acceptStatusPort(f.p,id);
  const msg={version:1,kind:"status",request};
  f.onMessage.emit(msg);
  assert.equal(f.sent.length,1);assert.ok(isUnavailableStatus(f.sent[0],request));
  f.onMessage.emit(msg);assert.equal(f.sent.length,1);assert.equal(f.onMessage.size,0);
  assert.equal(isUnavailableStatus(f.sent[0],"00000000-0000-4000-8000-000000000002"),false);
  for(const bad of [{...msg,kind:"start"},{...msg,origin},{...msg,prompt:"secret"},{...msg,request:"not nonce"}]){
    const x=fake();acceptStatusPort(x.p,id);x.onMessage.emit(bad);assert.equal(x.sent.length,0);assert.equal(x.closed,1);
  }
  const x=fake(sender,"foreign");acceptStatusPort(x.p,id);assert.equal(x.closed,1);
});
test("disconnect before message does not recreate port or reply",()=>{
  const x=fake();acceptStatusPort(x.p,id);x.p.disconnect();
  x.onMessage.emit({version:1,kind:"status",request});assert.equal(x.sent.length,0);assert.equal(x.onMessage.size,0);
});
