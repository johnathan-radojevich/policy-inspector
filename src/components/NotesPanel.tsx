import { useEffect, useRef, useState } from "react";
import { listNotes, listServers, postNote } from "../domain/source";
import type { BoardItem, LookupResult, NoteTarget, PostedNote } from "../domain/types";
import { formatDateTime } from "../format";
import { useStore } from "../state/store";

const TARGET_NAME: Record<NoteTarget, string> = {
  servicenow: "ServiceNow",
  board: "Agility",
};

type Thread = PostedNote[] | "failed";

/**
 * What is already on the incident and on its card. A destination missing from
 * the result is still loading. Raise `version` to read them again.
 */
function useThreads(incidentId: string | null, hasCard: boolean, version: number) {
  const [loaded, setLoaded] = useState<{ incidentId: string; threads: Partial<Record<NoteTarget, Thread>> } | null>(
    null,
  );

  useEffect(() => {
    if (!incidentId) return;
    let cancelled = false;
    const targets: NoteTarget[] = hasCard ? ["servicenow", "board"] : ["servicenow"];
    for (const target of targets) {
      const done = (thread: Thread) => {
        if (cancelled) return;
        setLoaded((prev) => ({
          incidentId,
          threads: { ...(prev?.incidentId === incidentId ? prev.threads : {}), [target]: thread },
        }));
      };
      listNotes(target, incidentId).then(done, () => done("failed"));
    }
    return () => {
      cancelled = true;
    };
  }, [incidentId, hasCard, version]);

  return loaded?.incidentId === incidentId ? loaded.threads : {};
}

function ThreadView({
  target,
  thread,
  card,
}: {
  target: NoteTarget;
  thread: Thread | undefined;
  card: BoardItem | null | undefined;
}) {
  const list = useRef<HTMLOListElement>(null);
  const count = Array.isArray(thread) ? thread.length : 0;

  // Keep the newest note in view, as a conversation does.
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [target, count]);

  if (target === "board" && card === null) return <p className="hint">There is no card to show a conversation for.</p>;
  if (!thread) return <p className="hint">Loading</p>;
  if (thread === "failed") {
    return <p className="notes-error">Could not load what is already there. You can still post.</p>;
  }
  if (thread.length === 0) {
    return <p className="hint">{target === "servicenow" ? "No work notes yet." : "Nothing in the conversation yet."}</p>;
  }
  return (
    <ol className="notes-thread" ref={list}>
      {thread.map((note) => (
        <li key={note.id}>
          <div className="notes-thread-head">
            <span className="notes-thread-author">{note.author}</span>
            <span>{formatDateTime(note.at)}</span>
          </div>
          <p className="notes-thread-text">{note.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** One line saying which record is on screen and what state it is in. */
function describeView(result: LookupResult | undefined, host: string | undefined, asOf: string | null): string | null {
  if (!result?.found || !host) return null;
  const { snapshot } = result;
  const kind = snapshot.kind === "quote" ? "Quote" : "Policy";
  const when = asOf ? `as of ${formatDateTime(asOf)}` : "latest state";
  return `${kind} ${snapshot.number} on ${host}: ${snapshot.version.status}, ${when}. Last transaction “${snapshot.version.transaction}” on ${formatDateTime(snapshot.version.at)}.`;
}

/**
 * Shows the incident's work notes and the Agility card's conversation, and
 * adds one note to either or both. `result` is the record on screen, for quoting into the note.
 */
export function NotesPanel({
  result,
  boardItem,
}: {
  result: LookupResult | undefined;
  boardItem: BoardItem | null | undefined;
}) {
  const { state, dispatch } = useStore();
  const { incidentId } = state;
  const [version, setVersion] = useState(0);
  const threads = useThreads(incidentId, !!boardItem, version);
  const [viewing, setViewing] = useState<NoteTarget>("servicenow");
  const [posting, setPosting] = useState(false);
  const [failed, setFailed] = useState<NoteTarget[]>([]);
  // Destinations that already took the current draft, so a retry does not post it twice.
  const [sent, setSent] = useState<NoteTarget[]>([]);

  if (!incidentId) {
    return (
      <section className="notes">
        <h2>Notes</h2>
        <p className="hint">Notes are attached to an incident. Paste one that includes its incident number.</p>
      </section>
    );
  }

  const host = listServers().find((s) => s.id === state.serverId)?.host;
  const viewLine = describeView(result, host, state.asOf);
  const text = state.noteDraft.trim();
  const targets = state.noteTargets.filter((t) => !sent.includes(t) && (t === "servicenow" || boardItem));

  const setDraft = (value: string) => dispatch({ type: "note/setDraft", text: value });

  const post = async () => {
    setPosting(true);
    setFailed([]);
    const outcomes = await Promise.allSettled(targets.map((t) => postNote(t, incidentId, text)));
    const succeeded: NoteTarget[] = [];
    const failures: NoteTarget[] = [];
    outcomes.forEach((outcome, i) => {
      (outcome.status === "fulfilled" ? succeeded : failures).push(targets[i]);
    });
    // Read the threads again so they show what the destinations now hold.
    if (succeeded.length > 0) setVersion((v) => v + 1);
    if (failures.length === 0) {
      setDraft("");
      setSent([]);
    } else {
      setSent((prev) => [...prev, ...succeeded]);
    }
    setFailed(failures);
    setPosting(false);
  };

  const target = (id: NoteTarget, detail: React.ReactNode, available: boolean) => (
    <label className="notes-target">
      <input
        type="checkbox"
        checked={available && state.noteTargets.includes(id)}
        disabled={!available || posting || sent.includes(id)}
        onChange={(e) => dispatch({ type: "note/setTarget", target: id, on: e.target.checked })}
      />
      <span>
        {id === "servicenow" ? "ServiceNow work note" : "Agility conversation"}
        {sent.includes(id) && <span className="notes-target-sent"> · Posted</span>}
        <span className="notes-target-detail">{detail}</span>
      </span>
    </label>
  );

  return (
    <section className="notes">
      <h2>Notes</h2>

      <div className="notes-tabs" role="tablist" aria-label="Notes already posted">
        {(["servicenow", "board"] as const).map((t) => {
          const thread = threads[t];
          return (
            <button key={t} type="button" role="tab" aria-selected={t === viewing} onClick={() => setViewing(t)}>
              {t === "servicenow" ? "Work notes" : "Agility conversation"}
              {Array.isArray(thread) && <span className="count">{thread.length}</span>}
            </button>
          );
        })}
      </div>
      <ThreadView target={viewing} thread={threads[viewing]} card={boardItem} />

      <textarea
        className="notes-text"
        value={state.noteDraft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Add a note."
        aria-label="Note"
        disabled={posting}
      />

      <button
        type="button"
        className="link notes-insert"
        disabled={!viewLine || posting}
        onClick={() => viewLine && setDraft(state.noteDraft ? `${state.noteDraft.trimEnd()}\n${viewLine}` : viewLine)}
      >
        Insert what I’m viewing
      </button>

      <fieldset className="notes-targets">
        {target("servicenow", <span className="mono">{incidentId}</span>, true)}
        {target(
          "board",
          boardItem === undefined ? (
            "Looking for the card"
          ) : boardItem === null ? (
            `No card found for ${incidentId}`
          ) : (
            <>
              <span className="mono">{boardItem.key}</span> {boardItem.title}
            </>
          ),
          !!boardItem,
        )}
      </fieldset>

      <div className="notes-actions">
        <button type="button" disabled={!text || targets.length === 0 || posting} onClick={post}>
          {posting ? "Posting" : failed.length > 0 ? "Try again" : "Post note"}
        </button>
      </div>

      {failed.length > 0 && (
        <p className="notes-error" role="alert">
          {failed.map((t) => TARGET_NAME[t]).join(" and ")} did not accept the note. Your text is still here.
        </p>
      )}
    </section>
  );
}
