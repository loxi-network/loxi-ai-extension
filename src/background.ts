import {installStatusPort,type ExtensionRuntime} from "./status-port.ts";
// No content script, external port, arbitrary onMessage listener, storage,
// offscreen auto-create, alarm, server or runtime launch. Browser lifecycle
// cannot establish durable custody. The worker handles status only.
const chromeRuntime=(globalThis as unknown as {chrome?:{runtime?:ExtensionRuntime}}).chrome?.runtime;
if(chromeRuntime) installStatusPort(chromeRuntime);
