// All UI state changes go through these plain, serializable actions.
// That keeps the app drivable from outside: an agent can later send the same
// actions (over a Tauri event or an MCP tool) that the buttons dispatch.
//
// Work happens in a workspace. There is always one free "lookup" workspace for
// looking up any policy or quote, and any number of incident sessions, each
// holding the records, server, place in history and note draft for one
// incident. Components see the current workspace's fields directly on `state`,
// and every workspace action applies to the current workspace.

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";
import { starterRequests, type HttpRequest } from "../domain/http";
import type { NoteTarget } from "../domain/types";
import { extractIncidentId, extractNumbers, normalize } from "../domain/extract";

export type View = "records" | "requests";

export const LOOKUP_ID = "lookup";

export interface Workspace {
  /** `LOOKUP_ID` for the free lookup workspace; otherwise an incident session's id. */
  id: string;
  mode: "lookup" | "incident";
  incidentText: string;
  incidentId: string | null;
  /** The session was started for a known incident, so its number is not read from the text. */
  incidentPinned?: boolean;
  /** In a session: numbers found in the incident text plus any added by hand. In lookup: every number looked up. */
  numbers: string[];
  manualNumbers: string[];
  serverId: string | null;
  activeNumber: string | null;
  /** ISO timestamp to view state at; null means latest. */
  asOf: string | null;
  tab: string;
  /** Path of the object selected in the object model; null means the root. */
  modelPath: string | null;
  /** Comparison mode: every panel shows the open record beside another one. */
  comparing?: boolean;
  /** The record to compare with. It need not be in `numbers`; unset means the next one in the workspace. */
  compareWith?: string | null;
  /** The note being written. Sending it is a person's click, not an action. */
  noteDraft: string;
  noteTargets: NoteTarget[];
}

interface Root {
  lookup: Workspace;
  /** Incident sessions, in the order they were started. Kept between runs of the app. */
  sessions: Workspace[];
  currentId: string;
  recentServerIds: string[];
  /** Which tool fills the main area. */
  view: View;
  /** Saved HTTP requests. Kept between runs of the app. */
  requests: HttpRequest[];
  activeRequestId: string | null;
}

/** What components read: everything shared, plus the current workspace's own fields. */
export type State = Omit<Root, "lookup"> & Workspace;

type WorkspaceAction =
  | { type: "incident/setText"; text: string }
  | { type: "numbers/add"; number: string }
  | { type: "numbers/remove"; number: string }
  | { type: "server/select"; serverId: string }
  | { type: "record/open"; number: string }
  | { type: "asOf/set"; at: string | null }
  | { type: "tab/set"; tab: string }
  | { type: "model/select"; path: string }
  | { type: "compare/toggle"; on: boolean }
  /** Chooses the record to compare with, which also turns comparison on. */
  | { type: "compare/set"; number: string | null }
  | { type: "note/setDraft"; text: string }
  | { type: "note/setTarget"; target: NoteTarget; on: boolean };

export type Action =
  | WorkspaceAction
  /**
   * Starts an incident session and switches to it, or switches to the session
   * that incident already has. Both the number and the description are optional:
   * without them the session is blank and takes its number from pasted text.
   */
  | { type: "session/start"; id: string; incidentId?: string; text?: string }
  /** Switches to a session, or to free lookup with `LOOKUP_ID`. */
  | { type: "session/open"; id: string }
  | { type: "session/close"; id: string }
  | { type: "view/set"; view: View }
  // Requests can be written and opened by action, but only a click sends one.
  | { type: "request/add"; request: HttpRequest }
  | { type: "request/update"; id: string; patch: Partial<Omit<HttpRequest, "id">> }
  | { type: "request/open"; id: string }
  | { type: "request/remove"; id: string };

function emptyWorkspace(id: string, mode: Workspace["mode"]): Workspace {
  return {
    id,
    mode,
    incidentText: "",
    incidentId: null,
    numbers: [],
    manualNumbers: [],
    serverId: null,
    activeNumber: null,
    asOf: null,
    tab: "history",
    modelPath: null,
    noteDraft: "",
    noteTargets: ["servicenow", "board"],
  };
}

const initialRoot: Root = {
  lookup: emptyWorkspace(LOOKUP_ID, "lookup"),
  sessions: [],
  currentId: LOOKUP_ID,
  recentServerIds: [],
  view: "records",
  requests: [],
  activeRequestId: null,
};

function withNumbers(ws: Workspace, text: string, manual: string[]): Workspace {
  const numbers = [...new Set([...extractNumbers(text), ...manual])];
  const activeNumber = ws.activeNumber && numbers.includes(ws.activeNumber) ? ws.activeNumber : (numbers[0] ?? null);
  return { ...ws, numbers, manualNumbers: manual, activeNumber };
}

function workspaceReducer(ws: Workspace, action: WorkspaceAction): Workspace {
  switch (action.type) {
    case "incident/setText":
      // Free lookup has no incident.
      if (ws.mode === "lookup") return ws;
      return withNumbers(
        {
          ...ws,
          incidentText: action.text,
          incidentId: ws.incidentPinned ? ws.incidentId : extractIncidentId(action.text),
        },
        action.text,
        ws.manualNumbers,
      );
    case "numbers/add": {
      const number = normalize(action.number);
      if (!number) return ws;
      const manual = ws.numbers.includes(number) ? ws.manualNumbers : [...ws.manualNumbers, number];
      return { ...withNumbers(ws, ws.incidentText, manual), activeNumber: number };
    }
    case "numbers/remove":
      // Numbers that come from the incident text stay until the text changes.
      return withNumbers(
        ws,
        ws.incidentText,
        ws.manualNumbers.filter((n) => n !== action.number),
      );
    case "server/select":
      return { ...ws, serverId: action.serverId };
    case "record/open":
      return ws.numbers.includes(action.number) ? { ...ws, activeNumber: action.number } : ws;
    case "asOf/set":
      return { ...ws, asOf: action.at };
    case "tab/set":
      return { ...ws, tab: action.tab };
    case "model/select":
      return { ...ws, modelPath: action.path };
    case "compare/toggle":
      return { ...ws, comparing: action.on };
    case "compare/set":
      return { ...ws, compareWith: action.number ? normalize(action.number) : null, comparing: action.number !== null };
    case "note/setDraft":
      return { ...ws, noteDraft: action.text };
    case "note/setTarget": {
      const others = ws.noteTargets.filter((t) => t !== action.target);
      return { ...ws, noteTargets: action.on ? [...others, action.target] : others };
    }
  }
}

const currentOf = (root: Root) => root.sessions.find((s) => s.id === root.currentId) ?? root.lookup;

function reducer(root: Root, action: Action): Root {
  switch (action.type) {
    case "session/start": {
      if (action.id === LOOKUP_ID || root.sessions.some((s) => s.id === action.id)) return root;
      const existing = action.incidentId && root.sessions.find((s) => s.incidentId === action.incidentId);
      if (existing) return { ...root, currentId: existing.id };
      let session = emptyWorkspace(action.id, "incident");
      if (action.incidentId) session = { ...session, incidentId: action.incidentId, incidentPinned: true };
      if (action.text) session = workspaceReducer(session, { type: "incident/setText", text: action.text });
      return { ...root, sessions: [...root.sessions, session], currentId: session.id };
    }
    case "session/open":
      return action.id === LOOKUP_ID || root.sessions.some((s) => s.id === action.id)
        ? { ...root, currentId: action.id }
        : root;
    case "session/close": {
      const index = root.sessions.findIndex((s) => s.id === action.id);
      if (index < 0) return root;
      const sessions = root.sessions.filter((s) => s.id !== action.id);
      // Closing the session on screen moves to its neighbour, or to lookup when it was the last.
      const currentId =
        root.currentId === action.id
          ? (sessions[Math.min(index, sessions.length - 1)]?.id ?? LOOKUP_ID)
          : root.currentId;
      return { ...root, sessions, currentId };
    }
    case "view/set":
      return { ...root, view: action.view };
    case "request/add":
      return { ...root, requests: [...root.requests, action.request], activeRequestId: action.request.id };
    case "request/update":
      return {
        ...root,
        requests: root.requests.map((r) => (r.id === action.id ? { ...r, ...action.patch } : r)),
      };
    case "request/open":
      return root.requests.some((r) => r.id === action.id) ? { ...root, activeRequestId: action.id } : root;
    case "request/remove":
      return { ...root, requests: root.requests.filter((r) => r.id !== action.id) };
    default: {
      const current = currentOf(root);
      const next = workspaceReducer(current, action);
      const updated: Root =
        current.mode === "lookup"
          ? { ...root, lookup: next }
          : { ...root, sessions: root.sessions.map((s) => (s === current ? next : s)) };
      if (action.type !== "server/select") return updated;
      return {
        ...updated,
        recentServerIds: [action.serverId, ...root.recentServerIds.filter((id) => id !== action.serverId)].slice(0, 5),
      };
    }
  }
}

const REQUESTS_KEY = "policy-inspector/requests";
const WORK_KEY = "policy-inspector/work";

type SavedWork = Pick<Root, "lookup" | "sessions" | "currentId" | "recentServerIds">;

function read<T>(key: string): T | null {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : null;
  } catch {
    // Unreadable storage is treated as a first run.
    return null;
  }
}

function load(): Root {
  return {
    ...initialRoot,
    ...read<SavedWork>(WORK_KEY),
    requests: read<HttpRequest[]>(REQUESTS_KEY) ?? starterRequests(),
  };
}

const StoreContext = createContext<{ state: State; dispatch: Dispatch<Action> } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [root, dispatch] = useReducer(reducer, undefined, load);

  useEffect(() => {
    localStorage.setItem(REQUESTS_KEY, JSON.stringify(root.requests));
  }, [root.requests]);

  useEffect(() => {
    const work: SavedWork = {
      lookup: root.lookup,
      sessions: root.sessions,
      currentId: root.currentId,
      recentServerIds: root.recentServerIds,
    };
    localStorage.setItem(WORK_KEY, JSON.stringify(work));
  }, [root.lookup, root.sessions, root.currentId, root.recentServerIds]);

  const value = useMemo(() => {
    const { lookup: _lookup, ...shared } = root;
    return { state: { ...shared, ...currentOf(root) }, dispatch };
  }, [root]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}
