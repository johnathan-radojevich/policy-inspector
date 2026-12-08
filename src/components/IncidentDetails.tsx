import type { LookupResult } from "../domain/types";
import { useStore } from "../state/store";
import { useBoardItem } from "../state/useBoardItem";
import { CardPanel } from "./CardPanel";
import { NotesPanel } from "./NotesPanel";

const SAMPLE = `INC0045127: Customer reports premium changed after address update.
Policy 804417726 shows a different premium than the renewal notice. Spouse's policy 913350284 may be affected too.
Original quote Q-20481177 was issued by the agent in November.`;

/**
 * The incident itself, on the right of whatever record is open: its
 * description, its Agility card and its notes. `result` is the record on
 * screen, for quoting into a note.
 */
export function IncidentDetails({ result }: { result: LookupResult | undefined }) {
  const { state, dispatch } = useStore();
  const board = useBoardItem(state.incidentId);

  return (
    <aside className="incident incident-details" aria-label="Incident">
      <div className="incident-head">
        <h2>Description</h2>
        {!state.incidentText && !state.incidentId && (
          <button type="button" className="link" onClick={() => dispatch({ type: "incident/setText", text: SAMPLE })}>
            Load a sample
          </button>
        )}
      </div>

      <textarea
        className="incident-text"
        value={state.incidentText}
        onChange={(e) => dispatch({ type: "incident/setText", text: e.target.value })}
        placeholder="Paste the incident description here. Policy and quote numbers are picked out as you type."
        aria-label="Incident description"
        spellCheck={false}
        autoFocus={!state.incidentText}
      />

      {state.incidentId && (
        <CardPanel
          incidentId={state.incidentId}
          item={board.item}
          moving={board.moving}
          moveFailed={board.moveFailed}
          onMove={board.move}
        />
      )}

      <NotesPanel result={result} boardItem={board.item} />
    </aside>
  );
}
