import { useState } from "react";
import { canExport, exportBruno } from "../domain/bruno";
import {
  METHODS,
  newRequest,
  sendHttp,
  toWire,
  type HttpRequest,
  type HttpResponse,
  type Method,
} from "../domain/http";
import { listServers } from "../domain/source";
import { useStore, type State } from "../state/store";

type Outcome =
  | { state: "sending" }
  | { state: "done"; response: HttpResponse }
  | { state: "failed"; message: string };

interface Variable {
  name: string;
  value: string | undefined;
  /** Shown when there is no value, saying how to get one. */
  from: string;
}

/** What a request can pull from the rest of the app. */
function variablesFor(state: State): Variable[] {
  const server = listServers().find((s) => s.id === state.serverId);
  return [
    { name: "number", value: state.activeNumber ?? undefined, from: "Open a policy or quote" },
    { name: "host", value: server?.host, from: "Choose a server" },
    { name: "server", value: server?.id, from: "Choose a server" },
    { name: "env", value: server?.env, from: "Choose a server" },
    { name: "incident", value: state.incidentId ?? undefined, from: "Paste an incident with its number" },
    { name: "asOf", value: state.asOf ?? undefined, from: "Pick a time in the record's history" },
  ];
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** The body re-indented as JSON, or null when it is not JSON. */
function reindent(body: string): string | null {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return null;
  }
}

function statusTone(status: number): string {
  if (status < 300) return "active";
  if (status < 400) return "quote";
  if (status < 500) return "pending";
  return "cancelled";
}

function ResponseView({ outcome }: { outcome: Outcome | undefined }) {
  const [tab, setTab] = useState<"body" | "headers">("body");

  if (!outcome) return <p className="hint">Send the request to see the response here.</p>;
  if (outcome.state === "sending") return <p className="hint">Sending</p>;
  if (outcome.state === "failed") {
    return (
      <div className="req-failed" role="alert">
        <strong>No response.</strong> <span className="mono">{outcome.message}</span>
      </div>
    );
  }

  const { response } = outcome;
  const json = response.body ? reindent(response.body) : null;
  return (
    <>
      <div className="req-response-head">
        <span className={`status status-${statusTone(response.status)}`}>
          {response.status} {response.statusText}
        </span>
        <span>{response.elapsedMs} ms</span>
        <span>{formatBytes(new Blob([response.body]).size)}</span>
        <div className="req-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "body"} onClick={() => setTab("body")}>
            Body
          </button>
          <button type="button" role="tab" aria-selected={tab === "headers"} onClick={() => setTab("headers")}>
            Headers <span className="count">{response.headers.length}</span>
          </button>
        </div>
      </div>
      {tab === "body" ? (
        response.body ? (
          <>
            {json === null && <p className="notes-error">The body is not JSON. It is shown as it was received.</p>}
            <pre className="raw mono">{json ?? response.body}</pre>
          </>
        ) : (
          <p className="hint">The response has no body.</p>
        )
      ) : (
        <dl>
          {response.headers.map(([name, value], i) => (
            <div key={i} className="prop">
              <dt className="mono">{name}</dt>
              <dd className="mono">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

function Editor({
  request,
  variables,
  outcome,
  onSend,
}: {
  request: HttpRequest;
  variables: Variable[];
  outcome: Outcome | undefined;
  onSend: () => void;
}) {
  const { state, dispatch } = useStore();
  const [tab, setTab] = useState<"headers" | "body" | "variables">("headers");

  const update = (patch: Partial<Omit<HttpRequest, "id">>) =>
    dispatch({ type: "request/update", id: request.id, patch });
  const setHeader = (index: number, patch: Partial<HttpRequest["headers"][number]>) =>
    update({ headers: request.headers.map((h, i) => (i === index ? { ...h, ...patch } : h)) });

  const values = Object.fromEntries(variables.map((v) => [v.name, v.value]));
  const { wire, missing, bodyError } = toWire(request, values);
  const formatted = reindent(request.body);
  const usesVariables = wire.url !== request.url.trim() || missing.length > 0;
  const sending = outcome?.state === "sending";
  const canSend = !!wire.url && missing.length === 0 && !bodyError && !sending;

  // Anything but a read against production gets a button that says so.
  const server = listServers().find((s) => s.id === state.serverId);
  const toProduction =
    server?.env === "prod" && /\{\{\s*host\s*\}\}/.test(request.url) && !["GET", "HEAD", "OPTIONS"].includes(request.method);

  const send = () => canSend && onSend();

  return (
    <div
      className="req-editor"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
      }}
    >
      <input
        className="req-name"
        value={request.name}
        onChange={(e) => update({ name: e.target.value })}
        aria-label="Request name"
      />

      <div className="req-line">
        <select
          className="mono"
          value={request.method}
          onChange={(e) => update({ method: e.target.value as Method })}
          aria-label="Method"
        >
          {METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input
          className="mono req-url"
          value={request.url}
          onChange={(e) => update({ url: e.target.value })}
          placeholder="https://{{host}}/path/{{number}} or any URL"
          aria-label="URL"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <button type="button" className="req-send" data-production={toProduction || undefined} disabled={!canSend} onClick={send}>
          {sending ? "Sending" : toProduction ? "Send to production" : "Send"}
        </button>
      </div>

      {missing.length > 0 ? (
        <p className="notes-error">
          {missing.map((name) => {
            const variable = variables.find((v) => v.name === name);
            return (
              <span key={name}>
                <span className="mono">{`{{${name}}}`}</span>{" "}
                {variable ? `has no value yet. ${variable.from}.` : "is not a variable this app knows."}{" "}
              </span>
            );
          })}
        </p>
      ) : (
        usesVariables && (
          <p className="req-resolved">
            Sends to <span className="mono">{wire.url}</span>
          </p>
        )
      )}

      <div className="req-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "headers"} onClick={() => setTab("headers")}>
          Headers <span className="count">{request.headers.filter((h) => h.on && h.name.trim()).length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "body"} onClick={() => setTab("body")}>
          Body {bodyError && <span className="req-flag">not valid JSON</span>}
        </button>
        <button type="button" role="tab" aria-selected={tab === "variables"} onClick={() => setTab("variables")}>
          Variables
        </button>
      </div>

      {tab === "headers" && (
        <div className="req-headers">
          {request.headers.map((header, i) => (
            <div key={i} className="req-header">
              <input
                type="checkbox"
                checked={header.on}
                onChange={(e) => setHeader(i, { on: e.target.checked })}
                aria-label={`Send ${header.name || "this header"}`}
              />
              <input
                className="mono"
                value={header.name}
                onChange={(e) => setHeader(i, { name: e.target.value })}
                placeholder="Name"
                aria-label="Header name"
                spellCheck={false}
              />
              <input
                className="mono"
                value={header.value}
                onChange={(e) => setHeader(i, { value: e.target.value })}
                placeholder="Value"
                aria-label="Header value"
                spellCheck={false}
              />
              <button
                type="button"
                className="number-remove"
                aria-label={`Remove ${header.name || "header"}`}
                onClick={() => update({ headers: request.headers.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="link"
            onClick={() => update({ headers: [...request.headers, { name: "", value: "", on: true }] })}
          >
            Add a header
          </button>
          <p className="hint">
            <span className="mono">Accept</span> and <span className="mono">Content-Type</span> are sent as{" "}
            <span className="mono">application/json</span> unless you set them here.
          </p>
        </div>
      )}

      {tab === "body" &&
        (request.method === "GET" || request.method === "HEAD" ? (
          <p className="hint">{request.method} requests are sent without a body.</p>
        ) : (
          <div className="req-body-wrap">
            <textarea
              className="mono req-body"
              value={request.body}
              onChange={(e) => update({ body: e.target.value })}
              placeholder={'{\n  "number": "{{number}}"\n}'}
              aria-label="JSON body"
              aria-invalid={!!bodyError}
              spellCheck={false}
            />
            {bodyError ? (
              <p className="notes-error" role="alert">
                Not valid JSON, so it cannot be sent. <span className="mono">{bodyError}</span>
              </p>
            ) : (
              <button
                type="button"
                className="link"
                disabled={formatted === null || formatted === request.body}
                onClick={() => formatted !== null && update({ body: formatted })}
              >
                Tidy the JSON
              </button>
            )}
          </div>
        ))}

      {tab === "variables" && (
        <dl>
          {variables.map((v) => (
            <div key={v.name} className="prop">
              <dt className="mono">{`{{${v.name}}}`}</dt>
              <dd className={v.value ? "mono" : "req-novalue"}>{v.value ?? `No value. ${v.from}.`}</dd>
            </div>
          ))}
        </dl>
      )}

      <h3 className="req-response-title">Response</h3>
      <ResponseView outcome={outcome} />
    </div>
  );
}

/**
 * A small HTTP client. Requests are saved, can be written out in full or built
 * from the record on screen with `{{variables}}`, and are sent only by a click.
 */
export function RequestsView({ hidden }: { hidden: boolean }) {
  const { state, dispatch } = useStore();
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const variables = variablesFor(state);
  const [exported, setExported] = useState<{ ok: boolean; text: string } | null>(null);
  const active = state.requests.find((r) => r.id === state.activeRequestId) ?? state.requests[0];

  const send = async (request: HttpRequest) => {
    const { wire } = toWire(request, Object.fromEntries(variables.map((v) => [v.name, v.value])));
    const set = (outcome: Outcome) => setOutcomes((prev) => ({ ...prev, [request.id]: outcome }));
    set({ state: "sending" });
    try {
      set({ state: "done", response: await sendHttp(wire) });
    } catch (e) {
      set({ state: "failed", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const exportAll = async () => {
    setExported(null);
    try {
      const folder = await exportBruno(state.requests, Object.fromEntries(variables.map((v) => [v.name, v.value])));
      if (folder) setExported({ ok: true, text: `Exported ${state.requests.length} to ${folder}` });
    } catch (e) {
      setExported({ ok: false, text: `Could not export. ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  return (
    <main className="requests" hidden={hidden}>
      <nav className="req-list" aria-label="Saved requests">
        <ul>
          {state.requests.map((request) => (
            <li key={request.id}>
              <button
                type="button"
                className="req-item"
                aria-current={request === active}
                onClick={() => dispatch({ type: "request/open", id: request.id })}
              >
                <span className="mono req-method">{request.method}</span>
                <span className="req-item-name">{request.name || "Untitled"}</span>
              </button>
              <button
                type="button"
                className="number-remove"
                aria-label={`Delete ${request.name || "request"}`}
                onClick={() => dispatch({ type: "request/remove", id: request.id })}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="req-new" onClick={() => dispatch({ type: "request/add", request: newRequest() })}>
          New request
        </button>

        <div className="req-export">
          <button
            type="button"
            className="link"
            disabled={!canExport() || state.requests.length === 0}
            onClick={exportAll}
          >
            Export for Bruno
          </button>
          {!canExport() && <p className="hint">Exporting needs the desktop app.</p>}
          {exported && (
            <p className={exported.ok ? "hint" : "notes-error"} role="status">
              {exported.text}
            </p>
          )}
        </div>
      </nav>

      {active ? (
        // Keyed so the editor's tabs reset when another request is opened.
        <Editor
          key={active.id}
          request={active}
          variables={variables}
          outcome={outcomes[active.id]}
          onSend={() => send(active)}
        />
      ) : (
        <div className="message">
          <h2>No requests yet</h2>
          <p>Make one to call any service, local or remote.</p>
        </div>
      )}
    </main>
  );
}
