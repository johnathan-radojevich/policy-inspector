import { useEffect, useState } from "react";
import { extractIncidentId } from "../domain/extract";
import { fetchIncident, listMyIncidents } from "../domain/source";
import type { IncidentSummary } from "../domain/types";
import { formatDateTime } from "../format";
import { useStore } from "../state/store";

/**
 * Starts an incident session: from the incidents ServiceNow has assigned to
 * you, from any incident number typed in, or blank for pasting into.
 */
export function IncidentPicker({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [mine, setMine] = useState<IncidentSummary[] | "failed">();
  const [query, setQuery] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; kind: "missing" | "failed" } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listMyIncidents().then(
      (list) => !cancelled && setMine(list),
      () => !cancelled && setMine("failed"),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const q = query.trim().toLowerCase();
  const typedId = extractIncidentId(query);
  const rows = Array.isArray(mine)
    ? mine.filter((i) => !q || i.id.toLowerCase().includes(q) || i.shortDescription.toLowerCase().includes(q))
    : [];
  // A typed number that is not among your own can still be opened.
  const other = typedId && !rows.some((i) => i.id === typedId) ? typedId : null;
  const sessionFor = (incidentId: string) => state.sessions.find((s) => s.incidentId === incidentId);

  const start = (incidentId?: string, text?: string) => {
    dispatch({ type: "session/start", id: crypto.randomUUID(), incidentId, text });
    onClose();
  };

  const open = async (incidentId: string) => {
    if (opening) return;
    const existing = sessionFor(incidentId);
    if (existing) {
      dispatch({ type: "session/open", id: existing.id });
      onClose();
      return;
    }
    setOpening(incidentId);
    setProblem(null);
    try {
      const incident = await fetchIncident(incidentId);
      if (incident) start(incident.id, incident.description);
      else setProblem({ id: incidentId, kind: "missing" });
    } catch {
      setProblem({ id: incidentId, kind: "failed" });
    }
    setOpening(null);
  };

  return (
    <>
      <div className="picker-scrim" onClick={onClose} />
      <div
        className="picker-panel incident-picker"
        role="dialog"
        aria-label="Open an incident"
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <input
          className="picker-search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const target = typedId ?? rows[0]?.id;
            if (target) open(target);
          }}
          placeholder="Search your incidents, or type any INC number"
          aria-label="Search your incidents, or type any incident number"
          autoFocus
          spellCheck={false}
        />

        <div className="picker-list">
          {other && (
            <button type="button" className="picker-row" data-active="true" onClick={() => open(other)}>
              <span className="mono">{other}</span>
              <span className="incident-row-text">
                {opening === other ? "Opening" : "Not in your list. Open it from ServiceNow"}
              </span>
            </button>
          )}

          {problem && (
            <div className="incident-problem" role="alert">
              <p>
                {problem.kind === "missing"
                  ? `ServiceNow has no incident ${problem.id}.`
                  : `ServiceNow could not be reached for ${problem.id}.`}
              </p>
              <button type="button" className="link" onClick={() => start(problem.id)}>
                Start a session for {problem.id} anyway and paste its description
              </button>
            </div>
          )}

          <div className="picker-group">Assigned to you</div>
          {mine === undefined && <p className="picker-empty">Loading your incidents</p>}
          {mine === "failed" && (
            <p className="picker-empty">
              Your incidents could not be loaded from ServiceNow. You can still type an incident number above.
            </p>
          )}
          {Array.isArray(mine) && rows.length === 0 && (
            <p className="picker-empty">{mine.length === 0 ? "Nothing is assigned to you." : "None of yours match."}</p>
          )}
          {rows.map((incident) => (
            <button key={incident.id} type="button" className="picker-row incident-row" onClick={() => open(incident.id)}>
              <span className="mono">{incident.id}</span>
              <span className="incident-row-text">
                {incident.shortDescription}
                <span className="incident-row-meta">
                  {incident.priority} · {incident.state} · updated {formatDateTime(incident.updatedAt)}
                </span>
              </span>
              <span className="picker-region">
                {opening === incident.id ? "Opening" : sessionFor(incident.id) ? "Open" : ""}
              </span>
            </button>
          ))}
        </div>

        <div className="picker-foot">
          <span>Enter opens the top match</span>
          <button type="button" className="link" onClick={() => start()}>
            Start a blank session
          </button>
        </div>
      </div>
    </>
  );
}
