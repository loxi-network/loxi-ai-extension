import {capture, origin, shape} from "./data.ts";

export const STATUS_PORT = "loxi-private-status-v1";
type Listener<T> = {addListener(fn:(value:T)=>void):void;removeListener(fn:(value:T)=>void):void};
export interface StatusPort {
  readonly name:string;
  readonly sender?:unknown;
  readonly onMessage:Listener<unknown>;
  readonly onDisconnect:Listener<StatusPort>;
  postMessage(value:unknown):void;
  disconnect():void;
}
export interface ExtensionRuntime {
  readonly id:string;
  getURL(path:string):string;
  readonly onConnect:Listener<StatusPort>;
  connect(options:{name:string}):StatusPort;
}
const nonce=(v:unknown):v is string=>typeof v==="string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);

// Only browser-provided sender metadata is checked, never a claimed origin
// in a page message. Opaque/missing origin/document identity fails closed.
// This is status-only: same-extension scripts are not granted mission auth.
export function allowedPopup(sender:unknown,id:string):boolean {
  try {
    const s=capture(sender), expected="chrome-extension://"+id;
    return origin(expected) && shape(s,["id","origin","url","documentId"],["frameId","documentLifecycle"]) &&
      s.id===id && s.origin===expected && s.url===expected+"/popup.html" &&
      typeof s.documentId==="string" && s.documentId.length>0 && s.documentId.length<=128 &&
      (s.frameId===undefined||s.frameId===0) &&
      (s.documentLifecycle===undefined||s.documentLifecycle==="active");
  } catch {return false;}
}
export function acceptStatusPort(port:StatusPort,id:string):void {
  const disconnect=()=>{try {port.disconnect();} catch {/* closed */}};
  if (port.name!==STATUS_PORT || !allowedPopup(port.sender,id)) {disconnect();return;}
  let consumed=false;
  const close=()=>{consumed=true;port.onMessage.removeListener(onMessage);port.onDisconnect.removeListener(close);};
  const onMessage=(raw:unknown)=>{
    if(consumed){disconnect();return;}
    close();
    try {
      const r=capture(raw);
      if (!shape(r,["version","kind","request"])||r.version!==1||r.kind!=="status"||!nonce(r.request)){
        disconnect();return;
      }
      // Fixed, public status only. No storage, credentials, mission/session,
      // inference result, model identity or arbitrary payload on this port.
      port.postMessage({version:1,kind:"status",request:r.request,state:"host_unavailable"});
    } catch {disconnect();}
  };
  port.onMessage.addListener(onMessage);
  port.onDisconnect.addListener(close);
}
export function installStatusPort(runtime:ExtensionRuntime):void {
  if (!origin("chrome-extension://"+runtime.id)||
    runtime.getURL("popup.html")!=="chrome-extension://"+runtime.id+"/popup.html") return;
  runtime.onConnect.addListener(port=>acceptStatusPort(port,runtime.id));
}
export function isUnavailableStatus(raw:unknown,request:string):boolean {
  try {
    const r=capture(raw);
    return shape(r,["version","kind","request","state"])&&r.version===1&&r.kind==="status"&&
      nonce(request)&&r.request===request&&r.state==="host_unavailable";
  } catch {return false;}
}
