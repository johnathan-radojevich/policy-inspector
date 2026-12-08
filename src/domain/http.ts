// The built-in HTTP client: saved requests, the variables they can use, and
// the one function that puts a request on the wire.
//
// Unlike the policy, ServiceNow and Agility seams, this one is real. In the
// desktop app the request is sent from Rust (`http_send` in src-tauri), so it
// is not bound by the webview's cross-origin rules and trusts the same
// certificates as the operating system. In a plain browser (`pnpm dev`) it
// falls back to `fetch`, which only reaches services that allow cross-origin calls.

import { invoke } from "@tauri-apps/api/core";

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
export type Method = (typeof METHODS)[number];

export interface HttpHeader {
  name: string;
  value: string;
  /** Unticked headers are kept but not sent. */
  on: boolean;
}

/**
 * A saved request. Its URL, header values and body may contain `{{variables}}`.
 * Bodies are always JSON, in both directions.
 */
export interface HttpRequest {
  id: string;
  name: string;
  method: Method;
  url: string;
  headers: HttpHeader[];
  body: string;
}

export interface HttpResponse {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
  elapsedMs: number;
}

/** What goes on the wire once variables are filled in. */
export interface WireRequest {
  method: Method;
  url: string;
  headers: [string, string][];
  body: string | null;
}

export function newRequest(): HttpRequest {
  return { id: crypto.randomUUID(), name: "New request", method: "GET", url: "", headers: [], body: "" };
}

// PLACEHOLDER ENDPOINTS, here to show an ad-hoc request next to one that
// follows the open record. Replace them with real ones.
export function starterRequests(): HttpRequest[] {
  return [
    {
      ...newRequest(),
      name: "Policy by number",
      url: "https://{{host}}/api/policies/{{number}}",
    },
    { ...newRequest(), name: "Local health check", url: "http://localhost:8080/health" },
  ];
}

const VARIABLE = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Fills in `{{name}}` from `values`. Names with no value are left as they are and reported. */
export function fill(text: string, values: Record<string, string | undefined>): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const filled = text.replace(VARIABLE, (whole, name: string) => {
    const value = values[name];
    if (value === undefined) missing.add(name);
    return value ?? whole;
  });
  return { text: filled, missing: [...missing] };
}

const hasBody = (method: Method) => method !== "GET" && method !== "HEAD";

const JSON_TYPE = "application/json";

/** Why `text` is not JSON, or null when it is. */
export function jsonError(text: string): string | null {
  try {
    JSON.parse(text);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/**
 * The request as it will be sent, plus any variables that have no value right
 * now and, when the body is not valid JSON once filled in, the reason.
 * `Accept`, and `Content-Type` when there is a body, are set to JSON unless
 * the request sets them itself.
 */
export function toWire(
  request: HttpRequest,
  values: Record<string, string | undefined>,
): { wire: WireRequest; missing: string[]; bodyError: string | null } {
  const missing = new Set<string>();
  const use = (text: string) => {
    const result = fill(text, values);
    result.missing.forEach((name) => missing.add(name));
    return result.text;
  };
  const wire: WireRequest = {
    method: request.method,
    url: use(request.url.trim()),
    headers: request.headers.filter((h) => h.on && h.name.trim()).map((h) => [h.name.trim(), use(h.value)]),
    body: hasBody(request.method) && request.body.trim() ? use(request.body) : null,
  };
  const sets = (name: string) => wire.headers.some(([n]) => n.toLowerCase() === name);
  if (!sets("accept")) wire.headers.push(["Accept", JSON_TYPE]);
  if (wire.body !== null && !sets("content-type")) wire.headers.push(["Content-Type", JSON_TYPE]);
  // Checked after filling in, so a variable may stand for a whole value, not only part of a string.
  const bodyError = wire.body !== null && missing.size === 0 ? jsonError(wire.body) : null;
  return { wire, missing: [...missing], bodyError };
}

const inDesktopApp = () => "__TAURI_INTERNALS__" in window;

/** Sends the request. Rejects with a readable message when no response comes back. */
export async function sendHttp(wire: WireRequest): Promise<HttpResponse> {
  if (inDesktopApp()) {
    try {
      return await invoke<HttpResponse>("http_send", { request: wire });
    } catch (e) {
      throw new Error(String(e));
    }
  }
  const started = performance.now();
  const response = await fetch(wire.url, { method: wire.method, headers: wire.headers, body: wire.body });
  const body = await response.text();
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers.entries()],
    body,
    elapsedMs: Math.round(performance.now() - started),
  };
}
