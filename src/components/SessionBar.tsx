import { useState } from "react";
import { LOOKUP_ID, useStore } from "../state/store";
import { IncidentPicker } from "./IncidentPicker";

/**
 * The two ways of working, side by side: free lookup, always first, and one
 * tab per incident session. Switching tabs swaps the whole workspace.
 */
export function SessionBar() {
  const { state, dispatch } = useStore();
  const [picking, setPicking] = useState(false);

  return (
    <nav className="sessions" aria-label="Workspaces">
      <button
        type="button"
        className="session"
        aria-current={state.id === LOOKUP_ID}
        onClick={() => dispatch({ type: "session/open", id: LOOKUP_ID })}
      >
        Lookup
      </button>

      <span className="sessions-label">Incidents</span>

      {state.sessions.map((session) => {
        const name = session.incidentId ?? "New incident";
        return (
          <div key={session.id} className="session-tab">
            <button
              type="button"
              className="session"
              aria-current={state.id === session.id}
              onClick={() => dispatch({ type: "session/open", id: session.id })}
            >
              <span className={session.incidentId ? "mono" : undefined}>{name}</span>
              <span className="count" title="Policies and quotes in this session">
                {session.numbers.length}
              </span>
            </button>
            <button
              type="button"
              className="session-close"
              aria-label={`Close ${name}`}
              title="Close this session. Notes already posted are not affected."
              onClick={() => dispatch({ type: "session/close", id: session.id })}
            >
              ×
            </button>
          </div>
        );
      })}

      <button type="button" className="session-new" aria-haspopup="dialog" onClick={() => setPicking(true)}>
        Open incident
      </button>
      {picking && <IncidentPicker onClose={() => setPicking(false)} />}
    </nav>
  );
}
