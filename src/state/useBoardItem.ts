import { useEffect, useState } from "react";
import { boardItemFor, moveBoardItem } from "../domain/source";
import type { BoardColumn, BoardItem } from "../domain/types";

/**
 * The Agility card for an incident, and a way to move it between columns.
 * `item` is `undefined` while the card is being looked up, `null` when there is none.
 */
export function useBoardItem(incidentId: string | null) {
  const [found, setFound] = useState<{ incidentId: string; item: BoardItem | null } | null>(null);
  /** The column a move is heading for while Agility has not answered yet. */
  const [moving, setMoving] = useState<BoardColumn | null>(null);
  const [moveFailed, setMoveFailed] = useState(false);

  useEffect(() => {
    if (!incidentId) return;
    let cancelled = false;
    const done = (item: BoardItem | null) => {
      if (!cancelled) setFound({ incidentId, item });
    };
    setMoveFailed(false);
    boardItemFor(incidentId).then(done, () => done(null));
    return () => {
      cancelled = true;
    };
  }, [incidentId]);

  const move = async (column: BoardColumn) => {
    if (!incidentId || moving) return;
    setMoving(column);
    setMoveFailed(false);
    try {
      const item = await moveBoardItem(incidentId, column);
      // Ignore the answer if another incident has been pasted in the meantime.
      setFound((prev) => (prev?.incidentId === incidentId ? { incidentId, item } : prev));
    } catch {
      setMoveFailed(true);
    }
    setMoving(null);
  };

  return { item: found?.incidentId === incidentId ? found.item : undefined, move, moving, moveFailed };
}
