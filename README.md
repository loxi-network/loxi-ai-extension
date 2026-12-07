# Loxi AI Extension V1

LOXI-41 adds the private browser runtime boundary for a resident WebLLM
engine and a minimal MV3 extension shell. Local execution needs the actual
authorized Coordinator host, verified immutable model, durable custody
and independent stop evidence. None is inferred from a browser message,
cache hit, runtime terminal or missing record.

The shipped popup is host-unavailable; it performs no inference, download,
enrollment or network connection. Native Tools is the default in the
approved Coordinator/UI; this WebLLM version cannot faithfully execute
nonempty native-tool contracts. Explicit JSON is a separate supported
codec path, never an automatic fallback.

See [AI Extension V1](docs/AI-EXTENSION-V1.md) for exact references,
permissions, trust boundaries, offline validation and integration gates.
