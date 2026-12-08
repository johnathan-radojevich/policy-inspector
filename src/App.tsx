import { useState } from "react";
import { ChatPanel } from "./components/ChatPanel";
import { IncidentDetails } from "./components/IncidentDetails";
import { IncidentPanel } from "./components/IncidentPanel";
import { PolicyView } from "./components/PolicyView";
import { RequestsView } from "./components/RequestsView";
import { ServerPicker } from "./components/ServerPicker";
import { SessionBar } from "./components/SessionBar";
import { formatDateTime } from "./format";
import { useStore } from "./state/store";
import { useLookups } from "./state/useLookups";

export default function App() {
  const { state, dispatch } = useStore();
  const lookups = useLookups(state.serverId, state.numbers, state.asOf);
  const [chatOpen, setChatOpen] = useState(false);

  return (
    <div className="app" data-historical={state.asOf !== null} data-chat={chatOpen} data-mode={state.mode}>
      <header className="topbar">
        <ServerPicker />
        <div className="views" role="tablist" aria-label="Workspace">
          {(["records", "requests"] as const).map((view) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={state.view === view}
              onClick={() => dispatch({ type: "view/set", view })}
            >
              {view === "records" ? "Records" : "Requests"}
            </button>
          ))}
        </div>
        <span className="topbar-time">
          {state.asOf ? `Viewing state as of ${formatDateTime(state.asOf)}` : "Viewing latest state"}
        </span>
        <button type="button" className="topbar-agent" aria-pressed={chatOpen} onClick={() => setChatOpen(!chatOpen)}>
          Agent
        </button>
      </header>
      <SessionBar />
      {/* Keyed so nothing typed in one workspace carries over to another. */}
      <IncidentPanel key={state.id} lookups={lookups} />
      {state.view === "records" && (
        <PolicyView result={state.activeNumber ? lookups[state.activeNumber] : undefined} />
      )}
      {/* Stays mounted while hidden so responses are kept. */}
      <RequestsView hidden={state.view !== "requests"} />
      {state.mode === "incident" && (
        <IncidentDetails key={state.id} result={state.activeNumber ? lookups[state.activeNumber] : undefined} />
      )}
      <ChatPanel open={chatOpen} onClose={() => setChatOpen(false)} />
    </div>
  );
}
