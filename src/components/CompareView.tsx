// Comparing the open record with another one. Comparison is a mode, not a
// place: once it is on, the summary and each detail panel show both records
// side by side, so the differences are read panel by panel.

import { useEffect, useState, type ReactNode } from "react";
import { kindOf, normalize } from "../domain/extract";
import { lookup } from "../domain/source";
import type { LookupResult, ModelNode, Section, Snapshot } from "../domain/types";
import { formatDateTime } from "../format";
import { useStore } from "../state/store";
import { StatusPill } from "./StatusPill";

interface Row {
  field: string;
  /** Undefined when that record has no such field. */
  a?: string;
  b?: string;
  mono?: boolean;
}

interface Group {
  key: string;
  heading: ReactNode;
  rows: Row[];
}

const differs = (row: Row) => row.a !== row.b;
const countDifferent = (groups: Group[]) => groups.reduce((n, g) => n + g.rows.filter(differs).length, 0);

/** Collects rows from both sides into groups, keeping the first side's order. */
function aligner() {
  const groups = new Map<string, Group & { index: Map<string, Row> }>();
  return {
    put(key: string, heading: ReactNode, field: string, side: "a" | "b", value: string, mono?: boolean) {
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { key, heading, rows: [], index: new Map() }));
      let row = group.index.get(field);
      if (!row) {
        row = { field, mono };
        group.index.set(field, row);
        group.rows.push(row);
      }
      row[side] = value;
    },
    groups: (): Group[] => [...groups.values()],
  };
}

/** One panel of both records, lined up group by group and field by field. */
function alignSections(a: Section | undefined, b: Section | undefined): Group[] {
  const out = aligner();
  for (const [section, side] of [[a, "a"], [b, "b"]] as const) {
    for (const group of section?.groups ?? []) {
      for (const p of group.properties) out.put(group.title, group.title, p.label, side, p.value, p.mono);
    }
  }
  return out.groups();
}

/**
 * The two object models lined up object by object. Paths are taken from below
 * the root so a policy can be set against a quote.
 */
function alignModels(a: ModelNode, b: ModelNode): Group[] {
  const out = aligner();
  const types = new Map<string, { a?: string; b?: string }>();
  const walk = (node: ModelNode, object: string, side: "a" | "b") => {
    types.set(object, { ...types.get(object), [side]: node.type });
    for (const field of node.fields) out.put(object, null, field.name, side, field.value, true);
    for (const child of node.children) walk(child, object ? `${object}.${child.name}` : child.name, side);
  };
  walk(a, "", "a");
  walk(b, "", "b");
  return out.groups().map((group) => {
    const type = types.get(group.key) ?? {};
    return {
      ...group,
      heading: (
        <>
          <span className="mono">{group.key || "record"}</span>{" "}
          {type.a && type.b && type.a !== type.b ? `${type.a} and ${type.b}` : (type.a ?? type.b)}
          {!type.a && " · only in the second"}
          {!type.b && " · only in the first"}
        </>
      ),
    };
  });
}

/** How many fields differ in one panel, for the count on its tab. */
export const countSectionDifferences = (a: Section | undefined, b: Section | undefined) =>
  countDifferent(alignSections(a, b));
export const countModelDifferences = (a: ModelNode, b: ModelNode) => countDifferent(alignModels(a, b));

/** The other record, looked up on the same server at the same moment. Undefined while loading. */
export function useOther(serverId: string, number: string | null, asOf: string | null): LookupResult | undefined {
  const key = `${serverId}|${number}|${asOf}`;
  const [loaded, setLoaded] = useState<{ key: string; result: LookupResult } | null>(null);

  useEffect(() => {
    if (!number) return;
    let cancelled = false;
    lookup(serverId, number, asOf).then((result) => {
      if (!cancelled) setLoaded({ key, result });
    });
    return () => {
      cancelled = true;
    };
  }, [serverId, number, asOf, key]);

  return loaded?.key === key ? loaded.result : undefined;
}

function Side({ snapshot }: { snapshot: Snapshot }) {
  return (
    <div className="cmp-side">
      <span className="mono cmp-number">{snapshot.number}</span>
      <StatusPill status={snapshot.version.status} />
    </div>
  );
}

function DiffTable({
  a,
  b,
  groups,
  onlyDifferent,
}: {
  a: Snapshot;
  b: Snapshot;
  groups: Group[];
  onlyDifferent: boolean;
}) {
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const shown = groups
    .map((g) => ({ ...g, rows: onlyDifferent ? g.rows.filter(differs) : g.rows }))
    .filter((g) => g.rows.length > 0);

  return (
    <div className="cmp-table">
      <div className="cmp-head">
        <span />
        <Side snapshot={a} />
        <Side snapshot={b} />
      </div>
      {shown.length === 0 && (
        <p className="group-empty">
          {total === 0 ? "Neither record has anything here." : "Everything here is the same in both."}
        </p>
      )}
      {shown.map((group) => (
        <section key={group.key} className="cmp-group">
          <h3>{group.heading}</h3>
          {group.rows.map((row) => (
            <div key={row.field} className="cmp-row" data-differs={differs(row) || undefined}>
              <span className={row.mono ? "mono cmp-field" : "cmp-field"}>{row.field}</span>
              <span className={row.a === undefined ? "cmp-absent" : undefined}>{row.a ?? "Not present"}</span>
              <span className={row.b === undefined ? "cmp-absent" : undefined}>{row.b ?? "Not present"}</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** One detail panel, or the summary, with both records side by side. */
export function SectionDiff({
  a,
  b,
  sectionId,
  onlyDifferent,
}: {
  a: Snapshot;
  b: Snapshot;
  sectionId: string;
  onlyDifferent: boolean;
}) {
  const find = (snapshot: Snapshot) => snapshot.sections.find((s) => s.id === sectionId);
  return <DiffTable a={a} b={b} groups={alignSections(find(a), find(b))} onlyDifferent={onlyDifferent} />;
}

/** The whole object model of both records, side by side. */
export function ModelDiff({ a, b, onlyDifferent }: { a: Snapshot; b: Snapshot; onlyDifferent: boolean }) {
  return <DiffTable a={a} b={b} groups={alignModels(a.model, b.model)} onlyDifferent={onlyDifferent} />;
}

/**
 * Shown while comparison is on: picks the other record and says how the
 * lookup went. The other record is read from the same server at the same time.
 */
export function CompareBar({
  snapshot,
  other,
  result,
  onlyDifferent,
  onOnlyDifferent,
}: {
  snapshot: Snapshot;
  /** The number being compared with, if one is chosen. */
  other: string | null;
  result: LookupResult | undefined;
  onlyDifferent: boolean;
  onOnlyDifferent: (value: boolean) => void;
}) {
  const { state, dispatch } = useStore();
  const [draft, setDraft] = useState("");
  const candidates = state.numbers.filter((n) => n !== snapshot.number);
  const compareWith = (number: string) => dispatch({ type: "compare/set", number });
  const typed = normalize(draft);

  return (
    <div className="cmp-bar" role="group" aria-label="Comparison">
      <span className="cmp-label">Compare with</span>
      {candidates.map((number) => (
        <button
          key={number}
          type="button"
          className="cmp-chip mono"
          aria-pressed={number === other}
          onClick={() => compareWith(number)}
        >
          {number}
        </button>
      ))}
      {other && !candidates.includes(other) && (
        <button type="button" className="cmp-chip mono" aria-pressed="true">
          {other}
        </button>
      )}
      <form
        className="cmp-any"
        onSubmit={(e) => {
          e.preventDefault();
          if (!typed || typed === snapshot.number) return;
          compareWith(typed);
          setDraft("");
        }}
      >
        <input
          className="mono"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Any other number"
          aria-label="Any other policy or quote number"
        />
        <button type="submit" disabled={!typed || typed === snapshot.number}>
          Compare
        </button>
      </form>

      {other && (
        <button
          type="button"
          className="link"
          onClick={() => {
            // Adding a number that is already listed just opens it.
            dispatch({ type: "numbers/add", number: other });
            compareWith(snapshot.number);
          }}
        >
          Swap sides
        </button>
      )}

      <label className="cmp-only">
        <input type="checkbox" checked={onlyDifferent} onChange={(e) => onOnlyDifferent(e.target.checked)} /> Only show
        differences
      </label>

      <p className={other && result && !result.found ? "notes-error cmp-status" : "hint cmp-status"} role="status">
        {!other
          ? "Pick the record to set beside this one."
          : !result
            ? `Looking up ${other}`
            : !result.found
              ? `${kindOf(other) === "quote" ? "Quote" : "Policy"} ${other} ${
                  result.reason === "not-on-server"
                    ? "is not on this server, so there is nothing to compare."
                    : `did not exist yet at this time. Its first record is from ${formatDateTime(result.firstAt)}.`
                }`
              : `Both are read from the same server${state.asOf ? ` as of ${formatDateTime(state.asOf)}` : " in their latest state"}. The summary, each detail panel and the object model show them side by side.`}
      </p>
    </div>
  );
}
