import type { Version } from "../domain/types";
import { formatDate, formatDateTime, fromLocalInput, timeZoneName, toLocalInput } from "../format";
import { useStore } from "../state/store";

/** The timestamp control on its own. */
export function AsOfControl() {
  const { state, dispatch } = useStore();
  return (
    <div className="asof-control">
      <label htmlFor="asof-input">State as of</label>
      <input
        id="asof-input"
        type="datetime-local"
        value={state.asOf ? toLocalInput(state.asOf) : ""}
        onChange={(e) => dispatch({ type: "asOf/set", at: fromLocalInput(e.target.value) })}
      />
      <span className="asof-zone">{timeZoneName}</span>
      <button type="button" disabled={!state.asOf} onClick={() => dispatch({ type: "asOf/set", at: null })}>
        Back to latest
      </button>
    </div>
  );
}

/** The time control with a line saying which moment the record is shown at. */
export function AsOfSide({ current }: { current: Version }) {
  const { state } = useStore();
  return (
    <div className="asof-side" data-historical={state.asOf !== null}>
      <AsOfControl />
      <p className="asof-caption">
        {state.asOf
          ? `Showing the past. At ${formatDateTime(state.asOf)}, “${current.transaction}” from ${formatDate(current.at)} was in effect.`
          : `Showing the latest state, last changed ${formatDateTime(current.at)}.`}
      </p>
    </div>
  );
}
