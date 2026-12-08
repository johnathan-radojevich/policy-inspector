// The seam between the chat panel and whatever agent ends up driving the app.
// An agent never touches the UI directly: it returns the same serializable
// actions the buttons dispatch, and the chat panel applies them.
//
// NOT HOOKED UP YET. `askAgent` is a stand-in that recognises a few fixed
// phrasings so the path from prompt to action can be exercised. Swap its body
// for a call to the real agent; the chat panel will not change.

import { extractNumbers } from "../domain/extract";
import { listServers } from "../domain/source";
import { LOOKUP_ID, type Action, type State } from "../state/store";

export interface ChatMessage {
  id: string;
  role: "user" | "agent";
  text: string;
  /** What the agent did in the app as part of this reply. */
  actions?: Action[];
}

export interface AgentReply {
  text: string;
  actions: Action[];
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const TABS = ["history", "coverages", "parties", "billing", "production", "model", "raw"];

export const STAND_IN_EXAMPLES = [
  "Look up 804417726",
  "New incident",
  "Use prod-east-01",
  "Show billing",
  "As of 2026-11-20",
  "Back to latest",
  "Note: premium changed on the endorsement",
];

/**
 * Sends the prompt, with the conversation so far and the app's current state,
 * and gets back a reply plus the actions to apply.
 */
export async function askAgent(prompt: string, _history: ChatMessage[], state: State): Promise<AgentReply> {
  await wait(350);
  const actions: Action[] = [];
  const lower = prompt.toLowerCase();

  // Everything after "note:" is the note, so it is not read as a command.
  const note = prompt.match(/\bnote:\s*([\s\S]+)/i);
  const command = note ? lower.slice(0, note.index) : lower;
  if (note) actions.push({ type: "note/setDraft", text: note[1].trim() });

  const server = listServers().find((s) => command.includes(s.id) || command.includes(s.host));
  if (server) actions.push({ type: "server/select", serverId: server.id });

  const date = command.match(/\b\d{4}-\d{2}-\d{2}(t\d{2}:\d{2})?\b/);
  if (date) {
    actions.push({ type: "asOf/set", at: new Date(date[0].toUpperCase()).toISOString() });
  } else if (/\b(latest|current|now)\b/.test(command)) {
    actions.push({ type: "asOf/set", at: null });
  }

  const dateless = date ? command.replace(date[0], " ") : command;
  for (const number of extractNumbers(dateless)) {
    // Adding a number that is already listed just opens it, in whichever workspace ends up current.
    actions.push({ type: "numbers/add", number });
  }

  if (/\bstop comparing\b/.test(command)) actions.push({ type: "compare/toggle", on: false });
  else if (/\bcompare\b/.test(command)) actions.push({ type: "compare/toggle", on: true });

  const tab = TABS.find((t) => new RegExp(`\\b${t}\\b`).test(command));
  if (tab) actions.push({ type: "tab/set", tab });

  if (/\bnew incident\b/.test(command)) actions.push({ type: "session/start", id: crypto.randomUUID() });
  else if (/\blook ?up\b/.test(command) && state.mode !== "lookup") actions.unshift({ type: "session/open", id: LOOKUP_ID });

  if (/\brequests?\b/.test(command)) actions.push({ type: "view/set", view: "requests" });
  else if (/\brecords?\b/.test(command)) actions.push({ type: "view/set", view: "records" });

  if (actions.length === 0) {
    return {
      text: "No agent is connected yet, and this stand-in only recognises a few fixed phrasings. Try one of the examples.",
      actions,
    };
  }
  return { text: "Done.", actions };
}

/** A past-tense line for the chat log saying what an action did. */
export function describeAction(action: Action): string {
  switch (action.type) {
    case "session/start":
      return "Started an incident session";
    case "session/open":
      return action.id === LOOKUP_ID ? "Switched to lookup" : "Switched to another incident session";
    case "session/close":
      return "Closed an incident session";
    case "view/set":
      return `Showed ${action.view}`;
    case "request/add":
      return `Wrote the request “${action.request.name}”. It is not sent until you send it`;
    case "request/update":
      return "Edited a request. It is not sent until you send it";
    case "request/open":
      return "Opened a saved request";
    case "request/remove":
      return "Deleted a saved request";
    case "incident/setText":
      return "Replaced the incident text";
    case "numbers/add":
      return `Added and opened ${action.number.trim().toUpperCase()}`;
    case "numbers/remove":
      return `Removed ${action.number}`;
    case "server/select":
      return `Switched to ${listServers().find((s) => s.id === action.serverId)?.host ?? action.serverId}`;
    case "record/open":
      return `Opened ${action.number}`;
    case "asOf/set":
      return action.at ? `Set the time to ${new Date(action.at).toLocaleString()}` : "Went back to the latest state";
    case "tab/set":
      return `Showed the ${action.tab} tab`;
    case "model/select":
      return `Selected ${action.path} in the object model`;
    case "compare/toggle":
      return action.on ? "Turned comparison on" : "Turned comparison off";
    case "compare/set":
      return action.number ? `Compared the open record with ${action.number}` : "Stopped comparing";
    case "note/setDraft":
      return "Drafted a note. It is not posted until you post it";
    case "note/setTarget":
      return `${action.on ? "Ticked" : "Unticked"} ${action.target === "servicenow" ? "ServiceNow" : "Agility"} for the note`;
  }
}
