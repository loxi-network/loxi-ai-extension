export type Code = "invalid" | "limit" | "correlation" | "unauthorized" |
  "unsupported" | "host_unavailable" | "webgpu_unsupported" | "model_absent" |
  "stale" | "busy" | "conflict" | "uncertain" | "recovery_only" | "contract";
const codes:ReadonlySet<string> = new Set(["invalid","limit","correlation","unauthorized",
  "unsupported","host_unavailable","webgpu_unsupported","model_absent","stale","busy",
  "conflict","uncertain","recovery_only","contract"]);
const isCode=(value:unknown):value is Code=>typeof value==="string"&&codes.has(value);
export class BoundaryError extends Error {
  readonly code: Code;
  constructor(code: Code) { super(isCode(code)?code:"uncertain"); this.code=isCode(code)?code:"uncertain"; }
}
export function fail(code: Code = "invalid"): never { throw new BoundaryError(code); }
export function codeOf(error:unknown,fallback:Code):Code {
  try {
    if (error instanceof BoundaryError) {
      const d=Object.getOwnPropertyDescriptor(error,"code");
      if (d&&Object.hasOwn(d,"value")&&isCode(d.value))return d.value;
    }
  } catch {/* never expose an exception from reflection */}
  return fallback;
}
// WebLLM reports optional diagnostics containing undefined/nonfinite timing
// values. Discard only its usage.extra data field; never use it as evidence.
export function capture(raw: unknown, runtime = false): unknown {
  let nodes = 0, units = 0;
  const seen = new WeakSet<object>();
  const charge = (n: number) => { units += n; if (units > 1_048_576) fail("limit"); };
  function copy(v: unknown, depth: number, usage = false): unknown {
    if (++nodes > 16384 || depth > 32) fail("limit");
    if (v === null || typeof v === "boolean") return v;
    if (typeof v === "string") { charge(v.length); return v; }
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (!v || typeof v !== "object" || seen.has(v)) fail();
    seen.add(v);
    const array = Array.isArray(v), proto = Object.getPrototypeOf(v);
    if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) fail();
    const keys = Reflect.ownKeys(v);
    if (keys.length > (array ? 257 : 64)) fail("limit");
    const read = (key: PropertyKey, enumerable: boolean): unknown => {
      const d = Object.getOwnPropertyDescriptor(v, key);
      if (!d || !Object.hasOwn(d, "value") || d.enumerable !== enumerable) fail();
      return d.value;
    };
    let result: unknown;
    if (array) {
      const length = read("length", false);
      if (!integer(length, 256) || keys.length !== length + 1) fail();
      const set = new Set(keys), out: unknown[] = [];
      for (let i = 0; i < length; ++i) {
        if (!set.has(String(i))) fail();
        out.push(copy(read(String(i), true), depth + 1));
      }
      result = Object.freeze(out);
    } else {
      const out: Record<string, unknown> = Object.create(null);
      for (const key of keys) {
        if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key)) fail();
        charge(key.length);
        const value = read(key, true);
        if (runtime && usage && key === "extra") continue;
        out[key] = copy(value, depth + 1, runtime && depth === 0 && key === "usage");
      }
      result = Object.freeze(out);
    }
    seen.delete(v);
    return result;
  }
  try { return copy(raw, 0); }
  catch (e) { return fail(codeOf(e,"invalid")); }
}
export type RecordData = Record<string, unknown>;
export function record(v: unknown): v is RecordData {
  return !!v && typeof v === "object" && !Array.isArray(v) &&
    (Object.getPrototypeOf(v) === null || Object.getPrototypeOf(v) === Object.prototype);
}
export function shape(v: unknown, required: readonly string[], optional: readonly string[] = []): v is RecordData {
  return record(v) && required.every(k => Object.hasOwn(v,k)) &&
    Object.keys(v).every(k => required.includes(k) || optional.includes(k));
}
export function integer(v: unknown, max = Number.MAX_SAFE_INTEGER, min = 0): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
}
export function text(v: unknown, maxBytes: number, empty = false): v is string {
  return typeof v === "string" && v.length <= maxBytes && !v.includes("\0") &&
    !/[\uD800-\uDFFF]/u.test(v) && (empty || !!v.trim()) &&
    new TextEncoder().encode(v).length <= maxBytes;
}
export const token = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(v);
export const digest = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v) && v !== "0".repeat(64);
export const origin = (v: unknown): v is string => typeof v === "string" && /^chrome-extension:\/\/[a-p]{32}$/.test(v);
// Compare detached plain-data values, without invoking accessors or relying on key order.
export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v,i) => equal(v,b[i]));
  return record(a) && record(b) && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(k => Object.hasOwn(b,k) && equal(a[k],b[k]));
}
