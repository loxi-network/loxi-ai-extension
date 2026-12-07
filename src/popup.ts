import {STATUS_PORT,isUnavailableStatus,type ExtensionRuntime} from "./status-port.ts";
const status=document.getElementById("status");
const runtime=(globalThis as unknown as {chrome?:{runtime?:ExtensionRuntime}}).chrome?.runtime;
if (runtime&&status) {
  // One explicit popup-open status check, no reconnect or arbitrary messages.
  try {
    const request=crypto.randomUUID(),port=runtime.connect({name:STATUS_PORT});
    const onMessage=(raw:unknown)=>{
      if (isUnavailableStatus(raw,request)) status.textContent="Host no conectado. No se puede ejecutar una misión.";
      else status.textContent="Estado no acreditado. No se puede ejecutar una misión.";
      port.onMessage.removeListener(onMessage);
      try {port.disconnect();} catch {/* closed */}
    };
    port.onMessage.addListener(onMessage);
    port.postMessage({version:1,kind:"status",request});
  } catch {status.textContent="Estado no acreditado. No se puede ejecutar una misión.";}
}
