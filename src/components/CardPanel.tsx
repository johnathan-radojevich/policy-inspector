import { BOARD_COLUMNS, type BoardColumn, type BoardItem } from "../domain/types";

/** The incident's Agility card and the column it sits in. Picking a column moves the card. */
export function CardPanel({
  incidentId,
  item,
  moving,
  moveFailed,
  onMove,
}: {
  incidentId: string;
  item: BoardItem | null | undefined;
  moving: BoardColumn | null;
  moveFailed: boolean;
  onMove: (column: BoardColumn) => void;
}) {
  return (
    <section className="card">
      <h2>Agility card</h2>
      {item === undefined ? (
        <p className="hint">Looking for the card</p>
      ) : item === null ? (
        <p className="hint">No card found for {incidentId}.</p>
      ) : (
        <>
          <p className="card-title">
            <span className="mono">{item.key}</span> {item.title}
          </p>
          <div className="card-columns" role="radiogroup" aria-label="Card status" aria-busy={moving !== null}>
            {BOARD_COLUMNS.map((column) => (
              <button
                key={column}
                type="button"
                role="radio"
                aria-checked={column === item.column}
                data-moving={column === moving || undefined}
                disabled={moving !== null}
                onClick={() => column !== item.column && onMove(column)}
              >
                {column}
              </button>
            ))}
          </div>
          {moveFailed && (
            <p className="notes-error" role="alert">
              Agility did not move the card. It is still in {item.column}.
            </p>
          )}
        </>
      )}
    </section>
  );
}
