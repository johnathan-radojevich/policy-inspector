import { useEffect, useState } from "react";
import { listProductionRequests } from "../domain/source";
import type { ProductionRequest, Snapshot } from "../domain/types";
import { formatDateTime } from "../format";
import { useStore } from "../state/store";

const pretty = (body: unknown) => (body === null || body === undefined ? "" : JSON.stringify(body, null, 2));

/** The record's production requests, newest first. Undefined while loading. */
function useProductionRequests(number: string) {
  const [loaded, setLoaded] = useState<{ number: string; requests: ProductionRequest[] | "failed" } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const done = (requests: ProductionRequest[] | "failed") => {
      if (!cancelled) setLoaded({ number, requests });
    };
    listProductionRequests(number).then(done, () => done("failed"));
    return () => {
      cancelled = true;
    };
  }, [number]);

  return loaded?.number === number ? loaded.requests : undefined;
}

const headerText = (headers: [string, string][]) => headers.map(([name, value]) => `${name}: ${value}`).join("\n");

function Copy({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="link" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}>
      {copied ? "Copied" : label}
    </button>
  );
}

/** One side of the exchange: its headers, always, then its body. */
function Message({ title, headers, body }: { title: string; headers: [string, string][]; body: unknown }) {
  const text = pretty(body);
  return (
    <section className="prod-body">
      <h3>{title}</h3>

      <div className="prod-body-head">
        <h4>
          Headers <span className="count">{headers.length}</span>
        </h4>
        {headers.length > 0 && <Copy text={headerText(headers)} label="Copy headers" />}
      </div>
      {headers.length > 0 ? (
        <dl className="prod-headers">
          {headers.map(([name, value], i) => (
            <div key={i} className="prop">
              <dt className="mono">{name}</dt>
              <dd className="mono">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="group-empty">No headers.</p>
      )}

      <div className="prod-body-head">
        <h4>Body</h4>
        {text && <Copy text={text} label="Copy body" />}
      </div>
      {text ? <pre className="raw mono">{text}</pre> : <p className="group-empty">No body.</p>}
    </section>
  );
}

/**
 * What production was asked to do to this record and what it answered: the
 * time, the endpoint, and the headers and body of the request and of the response. The same information the
 * team reads off the Fabric dashboard, already narrowed to the open record.
 */
export function ProductionRequests({ snapshot }: { snapshot: Snapshot }) {
  const { dispatch } = useStore();
  const requests = useProductionRequests(snapshot.number);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (requests === undefined) return <p className="hint">Loading production requests</p>;
  if (requests === "failed") {
    return <p className="notes-error">Production requests could not be loaded.</p>;
  }
  if (requests.length === 0) {
    return <p className="group-empty">Production has no requests on record for {snapshot.number}.</p>;
  }

  const q = query.trim().toLowerCase();
  const shown = q
    ? requests.filter((r) =>
        [r.endpoint, headerText(r.requestHeaders), pretty(r.request), headerText(r.responseHeaders), pretty(r.response)]
          .join("\n")
          .toLowerCase()
          .includes(q),
      )
    : requests;
  const selected = shown.find((r) => r.id === selectedId) ?? shown[0];

  return (
    <div className="prod">
      <div className="prod-bar">
        <input
          className="model-filter"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find in endpoints, headers and bodies"
          aria-label="Find in production requests"
        />
        <span className="hint">
          {shown.length === requests.length ? `${requests.length} requests` : `${shown.length} of ${requests.length}`}, newest
          first
        </span>
      </div>

      <ul className="prod-list" aria-label="Production requests">
        {shown.map((request) => (
          <li key={request.id}>
            <button type="button" aria-current={request === selected} onClick={() => setSelectedId(request.id)}>
              <span className="prod-when">{formatDateTime(request.at)}</span>
              <span className="mono prod-endpoint">{request.endpoint}</span>
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="hint">Nothing matches.</li>}
      </ul>

      {selected && (
        // Keyed so "Copied" does not carry over to another request.
        <div className="prod-detail" key={selected.id}>
          <div className="prod-detail-head">
            <div>
              <p className="mono prod-endpoint">{selected.endpoint}</p>
              <p className="prod-when">{formatDateTime(selected.at)}</p>
            </div>
            <button type="button" className="link" onClick={() => dispatch({ type: "asOf/set", at: selected.at })}>
              Show the record as of then
            </button>
          </div>
          <div className="prod-bodies">
            <Message title="Request" headers={selected.requestHeaders} body={selected.request} />
            <Message title="Response" headers={selected.responseHeaders} body={selected.response} />
          </div>
        </div>
      )}
    </div>
  );
}
