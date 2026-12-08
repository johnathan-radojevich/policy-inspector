import { useState } from "react";
import { kindOf } from "../domain/extract";
import type { LookupResult } from "../domain/types";
import { useStore } from "../state/store";
import { StatusPill } from "./StatusPill";

function RowStatus({ hasServer, result }: { hasServer: boolean; result: LookupResult | undefined }) {
  if (!hasServer) return null;
  if (!result) return <span className="row-note">Looking up</span>;
  if (result.found) return <StatusPill status={result.snapshot.version.status} />;
  return (
    <span className="row-note row-note-missing">
      {result.reason === "not-on-server" ? "Not on this server" : "Did not exist yet"}
    </span>
  );
}

function AddNumber({ label, placeholder, autoFocus }: { label: string; placeholder: string; autoFocus?: boolean }) {
  const { dispatch } = useStore();
  const [draft, setDraft] = useState("");
  return (
    <form
      className="add-number"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.trim()) return;
        dispatch({ type: "numbers/add", number: draft });
        setDraft("");
      }}
    >
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        aria-label="Policy or quote number"
        className="mono"
        autoFocus={autoFocus}
      />
      <button type="submit" disabled={!draft.trim()}>
        {label}
      </button>
    </form>
  );
}

function Numbers({ lookups }: { lookups: Record<string, LookupResult> }) {
  const { state, dispatch } = useStore();
  return (
    <ul className="numbers">
      {state.numbers.map((number) => (
        <li key={number}>
          <button
            type="button"
            className="number-row"
            aria-current={number === state.activeNumber}
            onClick={() => dispatch({ type: "record/open", number })}
          >
            <span className="number-kind">{kindOf(number) === "quote" ? "Quote" : "Policy"}</span>
            <span className="mono number-value">{number}</span>
            <RowStatus hasServer={!!state.serverId} result={lookups[number]} />
          </button>
          {/* Numbers read from the incident text stay until the text changes. */}
          {state.manualNumbers.includes(number) && (
            <button
              type="button"
              className="number-remove"
              aria-label={`Remove ${number}`}
              onClick={() => dispatch({ type: "numbers/remove", number })}
            >
              ×
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Free lookup: any policy or quote, tied to no incident. */
function LookupPanel({ lookups }: { lookups: Record<string, LookupResult> }) {
  const { state } = useStore();
  return (
    <aside className="incident">
      <div className="incident-head">
        <h1>Lookup</h1>
      </div>
      <p className="hint">Look up any policy or quote. Nothing here is tied to an incident.</p>
      <AddNumber label="Look up" placeholder="Number" autoFocus />

      {state.numbers.length > 0 && (
        <>
          <h2>
            Looked up <span className="count">{state.numbers.length}</span>
          </h2>
          <Numbers lookups={lookups} />
        </>
      )}
    </aside>
  );
}

/** The policies and quotes tied to the incident. The incident itself sits on the right, in IncidentDetails. */
function SessionPanel({ lookups }: { lookups: Record<string, LookupResult> }) {
  const { state } = useStore();

  return (
    <aside className="incident">
      <div className="incident-head">
        <h1 className={state.incidentId ? "mono" : undefined}>{state.incidentId ?? "New incident"}</h1>
      </div>

      <h2>
        Policies and quotes <span className="count">{state.numbers.length}</span>
      </h2>

      {state.numbers.length === 0 ? (
        <p className="hint">None yet. Paste the incident on the right or add a number below.</p>
      ) : (
        <Numbers lookups={lookups} />
      )}

      <AddNumber label="Add" placeholder="Add a number" />
    </aside>
  );
}

export function IncidentPanel({ lookups }: { lookups: Record<string, LookupResult> }) {
  const { state } = useStore();
  return state.mode === "lookup" ? <LookupPanel lookups={lookups} /> : <SessionPanel lookups={lookups} />;
}
