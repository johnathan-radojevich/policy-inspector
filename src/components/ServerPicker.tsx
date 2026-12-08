import { useEffect, useMemo, useRef, useState } from "react";
import { listServers } from "../domain/source";
import type { Env, Server } from "../domain/types";
import { useStore } from "../state/store";

const ENV_LABEL: Record<Env, string> = { prod: "Production", uat: "UAT", qa: "QA", dev: "Development" };

export function EnvTag({ env }: { env: Env }) {
  return <span className={`env env-${env}`}>{env}</span>;
}

interface Row {
  server: Server;
  group: string;
}

export function ServerPicker() {
  const { state, dispatch } = useStore();
  const servers = useMemo(listServers, []);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = servers.find((s) => s.id === state.serverId) ?? null;

  const rows = useMemo<Row[]>(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) {
      const recent = state.recentServerIds
        .map((id) => servers.find((s) => s.id === id))
        .filter((s): s is Server => !!s)
        .map((server) => ({ server, group: "Recent" }));
      return [...recent, ...servers.map((server) => ({ server, group: ENV_LABEL[server.env] }))];
    }
    return servers
      .filter((s) => {
        const haystack = `${s.host} ${s.env} ${ENV_LABEL[s.env]} ${s.region}`.toLowerCase();
        return terms.every((t) => haystack.includes(t));
      })
      .map((server) => ({ server, group: ENV_LABEL[server.env] }));
  }, [query, servers, state.recentServerIds]);

  const openPicker = () => {
    setQuery("");
    setCursor(0);
    setOpen(true);
  };

  // Cmd/Ctrl+K opens the picker from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openPicker();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [cursor, open]);

  const choose = (server: Server) => {
    dispatch({ type: "server/select", serverId: server.id });
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, rows.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter" && rows[cursor]) {
      e.preventDefault();
      choose(rows[cursor].server);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="picker">
      <button
        type="button"
        className="picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPicker())}
      >
        {selected ? (
          <>
            <EnvTag env={selected.env} />
            <span className="mono">{selected.host}</span>
          </>
        ) : (
          <span className="picker-placeholder">Choose a server</span>
        )}
        <kbd>⌘K</kbd>
      </button>

      {open && (
        <>
          <div className="picker-scrim" onClick={() => setOpen(false)} />
          <div className="picker-panel" onKeyDown={onKeyDown}>
            <input
              ref={inputRef}
              className="picker-search"
              placeholder={`Search ${servers.length} servers by name, environment or region`}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              aria-label="Search servers"
            />
            <div className="picker-list" role="listbox" ref={listRef}>
              {rows.length === 0 && <p className="picker-empty">No server matches “{query}”.</p>}
              {rows.map((row, i) => (
                <div key={`${row.group}-${row.server.id}`}>
                  {(i === 0 || rows[i - 1].group !== row.group) && (
                    <div className="picker-group">{row.group}</div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={row.server.id === state.serverId}
                    data-active={i === cursor}
                    className="picker-row"
                    onMouseMove={() => setCursor(i)}
                    onClick={() => choose(row.server)}
                  >
                    <EnvTag env={row.server.env} />
                    <span className="mono">{row.server.host}</span>
                    <span className="picker-region">{row.server.region}</span>
                  </button>
                </div>
              ))}
            </div>
            <div className="picker-foot">
              <span>
                {rows.length} of {servers.length}
              </span>
              <span>↑↓ to move, Enter to select, Esc to close</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
