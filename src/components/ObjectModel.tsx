import { useEffect, useMemo, useState } from "react";
import type { ModelField, ModelNode, Snapshot } from "../domain/types";
import { formatDateTime } from "../format";
import { useStore } from "../state/store";

interface Row {
  node: ModelNode;
  /** Dotted path from the root, such as `policy.line.coverages[0]`. */
  path: string;
  parent: string | null;
  depth: number;
  /** This object or one beneath it has a field the last transaction changed. */
  changed: boolean;
}

interface Hit {
  path: string;
  field?: ModelField;
}

const MAX_HITS = 200;

/** Every object in the model, parents before children. */
function flatten(root: ModelNode): Row[] {
  const rows: Row[] = [];
  const visit = (node: ModelNode, parent: string | null, depth: number): boolean => {
    const row: Row = { node, path: parent ? `${parent}.${node.name}` : node.name, parent, depth, changed: false };
    rows.push(row);
    let changed = node.fields.some((f) => f.changed);
    for (const child of node.children) changed = visit(child, row.path, depth + 1) || changed;
    row.changed = changed;
    return changed;
  };
  visit(root, null, 0);
  return rows;
}

function search(rows: Row[], query: string): Hit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: Hit[] = [];
  for (const { node, path } of rows) {
    if (node.name.toLowerCase().includes(q) || node.type.toLowerCase().includes(q)) hits.push({ path });
    for (const field of node.fields) {
      if (field.name.toLowerCase().includes(q) || field.value.toLowerCase().includes(q)) hits.push({ path, field });
    }
  }
  return hits;
}

function CopyPath({ path }: { path: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <button
      type="button"
      className="link"
      onClick={() => navigator.clipboard.writeText(path).then(() => setCopied(path))}
    >
      {copied === path ? "Copied" : "Copy path"}
    </button>
  );
}

/**
 * The record as the policy system holds it: a tree of typed objects on the
 * left, the selected object's fields on the right. Typing in the filter finds
 * a field or object anywhere in the tree. The selection is a path, so it stays
 * put while you move through time and shows what each transaction changed.
 */
export function ObjectModel({ snapshot }: { snapshot: Snapshot }) {
  const { state, dispatch } = useStore();
  const rows = useMemo(() => flatten(snapshot.model), [snapshot.model]);
  const byPath = useMemo(() => new Map(rows.map((r) => [r.path, r])), [rows]);
  const [opened, setOpened] = useState<Set<string>>(() => new Set([rows[0].path]));
  const [query, setQuery] = useState("");

  const selected = byPath.get(state.modelPath ?? "") ?? rows[0];
  const select = (path: string) => dispatch({ type: "model/select", path });

  // The selection is always reachable, wherever it was set from.
  const expanded = new Set(opened);
  for (let p = selected.parent; p; p = byPath.get(p)?.parent ?? null) expanded.add(p);

  const isVisible = (row: Row) => {
    for (let p = row.parent; p; p = byPath.get(p)?.parent ?? null) if (!expanded.has(p)) return false;
    return true;
  };
  const visible = rows.filter(isVisible);

  const expand = (path: string) => setOpened(new Set(expanded).add(path));
  const collapse = (path: string) => {
    const next = new Set(expanded);
    next.delete(path);
    setOpened(next);
    // Do not leave the selection hidden inside what was just closed.
    if (selected.path.startsWith(`${path}.`)) select(path);
  };

  useEffect(() => {
    document.getElementById(`model-${selected.path}`)?.scrollIntoView({ block: "nearest" });
  }, [selected.path]);

  const onTreeKey = (e: React.KeyboardEvent) => {
    const i = visible.indexOf(selected);
    const hasChildren = selected.node.children.length > 0;
    const isOpen = expanded.has(selected.path);
    let handled = true;
    if (e.key === "ArrowDown") select(visible[Math.min(i + 1, visible.length - 1)].path);
    else if (e.key === "ArrowUp") select(visible[Math.max(i - 1, 0)].path);
    else if (e.key === "ArrowRight" && hasChildren) isOpen ? select(visible[i + 1].path) : expand(selected.path);
    else if (e.key === "ArrowLeft" && hasChildren && isOpen) collapse(selected.path);
    else if (e.key === "ArrowLeft" && selected.parent) select(selected.parent);
    else handled = false;
    if (handled) e.preventDefault();
  };

  const hits = search(rows, query);
  const openHit = (hit: Hit) => {
    select(hit.path);
    setQuery("");
  };

  return (
    <div className="model">
      <div className="model-bar">
        <input
          className="model-filter"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits[0]) openHit(hits[0]);
            if (e.key === "Escape") setQuery("");
          }}
          placeholder="Find a field, value or object type"
          aria-label="Find in the object model"
        />
        <button type="button" className="link" onClick={() => setOpened(new Set(rows.map((r) => r.path)))}>
          Expand all
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setOpened(new Set());
            select(rows[0].path);
          }}
        >
          Collapse all
        </button>
      </div>

      <div
        className="model-tree"
        role="tree"
        tabIndex={0}
        aria-label="Objects"
        aria-activedescendant={`model-${selected.path}`}
        onKeyDown={onTreeKey}
      >
        {visible.map((row) => {
          const hasChildren = row.node.children.length > 0;
          const isOpen = expanded.has(row.path);
          return (
            <div
              key={row.path}
              id={`model-${row.path}`}
              className="model-row"
              role="treeitem"
              aria-level={row.depth + 1}
              aria-selected={row === selected}
              aria-expanded={hasChildren ? isOpen : undefined}
              style={{ paddingLeft: 6 + row.depth * 16 }}
              onClick={() => select(row.path)}
            >
              <span
                className="model-caret"
                data-open={isOpen || undefined}
                aria-hidden="true"
                onClick={(e) => {
                  if (!hasChildren) return;
                  e.stopPropagation();
                  isOpen ? collapse(row.path) : expand(row.path);
                }}
              >
                {hasChildren ? "▸" : ""}
              </span>
              <span className="mono model-name">{row.node.name}</span>
              <span className="model-type">{row.node.type}</span>
              {row.changed && <span className="model-changed" title="Changed by the last transaction" />}
            </div>
          );
        })}
      </div>

      {query.trim() ? (
        <section className="model-detail" aria-label="Matches">
          <h3>
            {hits.length === 0 ? "No matches" : `${hits.length} ${hits.length === 1 ? "match" : "matches"}`}
            {hits.length > MAX_HITS && `, showing the first ${MAX_HITS}`}
          </h3>
          <ul className="model-hits">
            {hits.slice(0, MAX_HITS).map((hit) => (
              <li key={`${hit.path}/${hit.field?.name ?? ""}`}>
                <button type="button" onClick={() => openHit(hit)}>
                  <span className="mono model-hit-path">
                    {hit.path}
                    {hit.field && <strong>.{hit.field.name}</strong>}
                  </span>
                  <span>{hit.field ? hit.field.value : byPath.get(hit.path)?.node.type}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="model-detail" aria-label="Selected object">
          <div className="model-path">
            <span className="mono">{selected.path}</span>
            <CopyPath path={selected.path} />
          </div>
          <h3>
            {selected.node.type} <span className="mono">{selected.node.id}</span>
          </h3>
          {selected.node.fields.length === 0 ? (
            <p className="group-empty">This object has no fields of its own.</p>
          ) : (
            <dl>
              {selected.node.fields.map((field) => (
                <div key={field.name} className="prop" data-changed={field.changed || undefined}>
                  <dt className="mono">{field.name}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {selected.node.children.length > 0 && (
            <ul className="model-children" aria-label="Objects it holds">
              {selected.node.children.map((child) => (
                <li key={child.name}>
                  <button type="button" onClick={() => select(`${selected.path}.${child.name}`)}>
                    <span className="mono">{child.name}</span>
                    <span className="model-type">{child.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected.changed && (
            <p className="legend">
              <span className="legend-mark" aria-hidden="true" /> Changed by “{snapshot.version.transaction}” on{" "}
              {formatDateTime(snapshot.version.at)}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
