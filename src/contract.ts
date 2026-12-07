import { capture, digest, equal, fail, integer, origin, shape, text, token } from "./data.ts";

export const COORDINATOR_REV = "398aa9980e9279ef1d8cb963e4d1a2d4223e4c80";
export type Protocol = "native_tools" | "json";
// Private host adapter metadata, not a replacement for Core or UI wire.
// profile is the identity digest of the canonical AI Core ProfileRef; the
// host verifies its schema and complete canonical binding before materializing.
export interface Binding {
  origin: string;
  session: string;
  request: string;
  attempt: string;
  mission: string;
  task: string | null;
  profile: string;
  effect: number;
  invocation: string;
  revision: number;
  role: "principal" | "worker";
  protocol: Protocol | null;
  registration: string | null;
}
export function binding(raw: unknown, expectedOrigin: string, session: string): Readonly<Binding> {
  const x = capture(raw);
  if (!shape(x, ["origin","session","request","attempt","mission","task","profile","effect",
    "invocation","revision","role","protocol","registration"]) ||
    !origin(x.origin) || x.origin !== expectedOrigin || x.session !== session ||
    !token(x.session) || !token(x.request) || !token(x.attempt) || !token(x.mission) ||
    !digest(x.profile) || !token(x.invocation) || !integer(x.effect,0xffffffff,1) ||
    !integer(x.revision,Number.MAX_SAFE_INTEGER,1)) fail("correlation");
  if (x.role === "principal") {
    if (x.task !== null || !token(x.registration) || (x.protocol!=="native_tools"&&x.protocol!=="json")) fail();
  } else if (x.role === "worker") {
    if (!token(x.task) || x.protocol !== null || x.registration !== null) fail();
  } else fail();
  return x as unknown as Readonly<Binding>;
}
export interface ModelIdentity {
  profile: string;
  artifact: string;
  runtimeFingerprint: string;
  selector: string;
  version: string;
  quantization: string;
  runtimeVersion: string;
  contextTokens: number;
  protocols: Protocol[];
}
export function model(raw: unknown): Readonly<ModelIdentity> {
  const x = capture(raw);
  if (!shape(x,["profile","artifact","runtimeFingerprint","selector","version","quantization",
    "runtimeVersion","contextTokens","protocols"]) ||
    !digest(x.profile) || !digest(x.artifact) || !digest(x.runtimeFingerprint) ||
    !token(x.selector) || x.selector.includes("..") ||
    !text(x.version,128) || !text(x.quantization,128) ||
    x.runtimeVersion !== "0.2.85;sha256:" + x.runtimeFingerprint ||
    !integer(x.contextTokens,Number.MAX_SAFE_INTEGER,1) ||
    !Array.isArray(x.protocols) || x.protocols.length > 2 ||
    x.protocols.some(p=>p!=="native_tools"&&p!=="json") ||
    new Set(x.protocols).size !== x.protocols.length) fail("contract");
  return x as unknown as Readonly<ModelIdentity>;
}
export interface Clock { utc: number; monotonic: number }
export interface Deadlines { utc: number; monotonic: number }
export function clock(raw: unknown): Clock {
  if (!shape(raw,["utc","monotonic"]) || !integer(raw.utc) || !integer(raw.monotonic)) fail("stale");
  return raw as unknown as Clock;
}
export function evidence(raw: unknown, expected: Readonly<ModelIdentity>): void {
  if (!shape(raw,["model","webgpu","resident","isolated","offline","exclusive"])) fail("contract");
  if (raw.webgpu !== true) fail("webgpu_unsupported");
  if (raw.resident !== true) fail("model_absent");
  if (raw.isolated !== true || raw.offline !== true || raw.exclusive !== true) fail("unauthorized");
  if (!equal(model(raw.model), expected)) fail("correlation");
}
export function consent(raw: unknown, b: Binding): void {
  if (!shape(raw,["mode","principalLocation","selectedRegistration","networkConsent","delegation","localDelegation","confirmed"]) ||
    (raw.mode!=="local"&&raw.mode!=="network") ||
    (raw.principalLocation!=="local"&&raw.principalLocation!=="remote") ||
    !token(raw.selectedRegistration) ||
    [raw.networkConsent,raw.delegation,raw.localDelegation,raw.confirmed].some(v=>typeof v!=="boolean") ||
    raw.confirmed !== true || (raw.mode === "network") !== raw.networkConsent ||
    (raw.mode === "local" && raw.principalLocation !== "local") ||
    (raw.localDelegation && !raw.delegation)) fail("unauthorized");
  if (b.role === "principal") {
    if (raw.principalLocation !== "local" || raw.selectedRegistration !== b.registration) fail("unauthorized");
  } else if (!raw.delegation || !raw.localDelegation) fail("unauthorized");
  // No egress permission is derived here. Result disclosure/materialization
  // always goes through the privileged host independently.
}
