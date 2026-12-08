import { useState } from "react";
import type { FieldChange, Snapshot, VersionHistory } from "../domain/types";
import { formatDateTime } from "../format";
import { useStore } from "../state/store";

/** The summary is always on screen, so it has no tab to open. */
const SUMMARY = "summary";

interface Panel {
  id: string;
  title: string;
  changes: FieldChange[];
}

/** A transaction's changes, split by the panel each field is shown in, in the order they first appear. */
function byPanel(changes: FieldChange[]): Panel[] {
  const panels = new Map<string, Panel>();
  for (const change of changes) {
    let panel = panels.get(change.sectionId);
    if (!panel) panels.set(change.sectionId, (panel = { id: change.sectionId, title: change.section, changes: [] }));
    panel.changes.push(change);
  }
  return [...panels.values()];
}

function Change({ change, highlighted }: { change: FieldChange; highlighted: boolean }) {
  return (
    <div className="prop history-change" data-changed={highlighted || undefined}>
      <dt>
        {change.label}
        <span className="history-group">{change.group}</span>
      </dt>
      <dd className={change.mono ? "mono" : undefined}>
        {change.from !== null && (
          <>
            <del>{change.from}</del> <span aria-label="changed to">→</span>{" "}
          </>
        )}
        <strong className={change.to === null ? "history-unset" : undefined}>{change.to ?? "Not set"}</strong>
      </dd>
    </div>
  );
}

/**
 * Every transaction on the record, newest first, each with what it changed.
 * A transaction can touch fields in several panels, so its changes are grouped
 * by panel, and the list can be narrowed to one. Picking a transaction shows
 * the whole record as it stood from that moment.
 */
export function HistoryView({ snapshot }: { snapshot: Snapshot }) {
  const { dispatch } = useStore();
  const [only, setOnly] = useState<string | null>(null);
  const { history, version: current } = snapshot;
  const currentIndex = history.findIndex((h) => h.version.id === current.id);
  const last = history.length - 1;

  // Every panel some transaction touched, with how many changes it has across the history.
  // Listed in the order of the tabs.
  const order = snapshot.sections.map((s) => s.id);
  const totals = byPanel(history.flatMap((h) => h.changes)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const filter = totals.some((p) => p.id === only) ? only : null;
  const filterTitle = totals.find((p) => p.id === filter)?.title;

  const timeOf = (entry: VersionHistory, i: number) => (i === last ? null : entry.version.at);

  return (
    <div className="history-view">
      {totals.length > 1 && (
        <div className="history-filter" role="group" aria-label="Show changes in">
          <button type="button" aria-pressed={filter === null} onClick={() => setOnly(null)}>
            All panels
          </button>
          {totals.map((panel) => (
            <button key={panel.id} type="button" aria-pressed={filter === panel.id} onClick={() => setOnly(panel.id)}>
              {panel.title} <span className="count">{panel.changes.length}</span>
            </button>
          ))}
        </div>
      )}

      <ol className="history">
        {history
          .map((entry, i) => {
            const phase = i < currentIndex ? "past" : i === currentIndex ? "current" : "later";
            const panels = byPanel(entry.changes).filter((p) => !filter || p.id === filter);
            return (
              <li key={entry.version.id} data-phase={phase}>
                <span className="history-dot" aria-hidden="true" />
                <div className="history-head">
                  <h3>{entry.version.transaction}</h3>
                  <span className="history-when">{formatDateTime(entry.version.at)}</span>
                  {phase === "current" ? (
                    <span className="history-when history-action" aria-current="step">
                      Showing this state
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="link history-action"
                      onClick={() => dispatch({ type: "asOf/set", at: timeOf(entry, i) })}
                    >
                      {i === last ? "Show the latest state" : "Show state as of then"}
                    </button>
                  )}
                </div>
                {phase === "later" && <p className="history-note">Had not happened yet at the time you are viewing.</p>}

                {panels.map((panel) => (
                  <section key={panel.id} className="history-panel">
                    <h4>
                      {panel.id === SUMMARY ? (
                        panel.title
                      ) : (
                        <button
                          type="button"
                          className="link"
                          title={`Open ${panel.title} as it stood after this transaction`}
                          onClick={() => {
                            dispatch({ type: "asOf/set", at: timeOf(entry, i) });
                            dispatch({ type: "tab/set", tab: panel.id });
                          }}
                        >
                          {panel.title}
                        </button>
                      )}
                      <span className="count">{panel.changes.length}</span>
                    </h4>
                    <dl>
                      {panel.changes.map((change) => (
                        <Change
                          key={`${change.group}/${change.label}`}
                          change={change}
                          highlighted={phase === "current"}
                        />
                      ))}
                    </dl>
                  </section>
                ))}

                {panels.length === 0 && (
                  <p className="history-note">
                    {i === 0
                      ? "The record was created."
                      : filter
                        ? `Nothing changed in ${filterTitle}.`
                        : "No field changed."}
                  </p>
                )}
              </li>
            );
          })
          .reverse()}
      </ol>
    </div>
  );
}
