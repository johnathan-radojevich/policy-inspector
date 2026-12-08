import { useEffect, useRef, useState } from "react";
import { askAgent, describeAction, STAND_IN_EXAMPLES, type ChatMessage } from "../agent/agent";
import { useStore } from "../state/store";

let seq = 0;
const nextId = () => `m${++seq}`;

/**
 * A conversation with an agent that can operate the app. Whatever the agent
 * decides to do arrives as store actions, which are applied here and listed
 * under its reply. Stays mounted while closed so the conversation is kept.
 */
export function ChatPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, waiting]);

  const send = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || waiting) return;
    const history = messages;
    setMessages([...history, { id: nextId(), role: "user", text: prompt }]);
    setDraft("");
    setWaiting(true);
    try {
      const reply = await askAgent(prompt, history, state);
      for (const action of reply.actions) dispatch(action);
      setMessages((prev) => [...prev, { id: nextId(), role: "agent", text: reply.text, actions: reply.actions }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "agent", text: "The agent could not be reached. Nothing was changed." },
      ]);
    }
    setWaiting(false);
    input.current?.focus();
  };

  return (
    <aside className="chat" hidden={!open} aria-label="Agent">
      <div className="chat-head">
        <h2>Agent</h2>
        <span className="chat-badge">Not connected</span>
        <button type="button" className="chat-close" aria-label="Close agent panel" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="chat-log" ref={log}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>
              No agent is connected yet. Until one is, a stand-in recognises a few fixed phrasings so you can see
              prompts turn into actions.
            </p>
            <ul>
              {STAND_IN_EXAMPLES.map((example) => (
                <li key={example}>
                  <button type="button" className="link" onClick={() => send(example)}>
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className="chat-message" data-role={m.role}>
            <p>{m.text}</p>
            {m.actions && m.actions.length > 0 && (
              <ul className="chat-actions">
                {m.actions.map((action, i) => (
                  <li key={i}>{describeAction(action)}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {waiting && <p className="chat-waiting">Working</p>}
      </div>

      <form
        className="chat-compose"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          ref={input}
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(draft);
            }
          }}
          placeholder="Ask the agent to do something"
          aria-label="Message to the agent"
        />
        <button type="submit" disabled={!draft.trim() || waiting}>
          Send
        </button>
      </form>
    </aside>
  );
}
