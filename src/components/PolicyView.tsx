import { useState } from "react";
import { listServers } from "../domain/source";
import type { LookupResult, Section, Snapshot } from "../domain/types";
import { formatDateTime } from "../format";
import { useStore } from "../state/store";
import { AsOfControl, AsOfSide } from "./AsOfRail";
import {
  CompareBar,
  ModelDiff,
  SectionDiff,
  countModelDifferences,
  countSectionDifferences,
  useOther,
} from "./CompareView";
import { HistoryView } from "./HistoryView";
import { ObjectModel } from "./ObjectModel";
import { ProductionRequests } from "./ProductionRequests";
import { StatusPill } from "./StatusPill";

const SUMMARY = "summary";

/** Set while comparison is on and the other record has been found. */
interface Comparison {
  other: Snapshot;
  onlyDifferent: boolean;
}

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="message">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function Groups({ snapshot, section }: { snapshot: Snapshot; section: Section }) {
  const anyChanged = section.groups.some((g) => g.properties.some((p) => p.changed));
  return (
    <div className="groups">
      {section.groups.map((group) => (
        <section key={group.title} className="group">
          <h3>{group.title}</h3>
          {group.properties.length === 0 ? (
            <p className="group-empty">{group.empty}</p>
          ) : (
            <dl>
              {group.properties.map((p) => (
                <div key={p.label} className="prop" data-changed={p.changed || undefined}>
                  <dt>{p.label}</dt>
                  <dd className={p.mono ? "mono" : undefined}>{p.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      ))}
      {anyChanged && (
        <p className="legend">
          <span className="legend-mark" aria-hidden="true" /> Changed by “{snapshot.version.transaction}” on{" "}
          {formatDateTime(snapshot.version.at)}
        </p>
      )}
    </div>
  );
}

/** A panel of the record: both records side by side while comparing, the open one alone otherwise. */
function Panel({ snapshot, sectionId, comparison }: { snapshot: Snapshot; sectionId: string; comparison: Comparison | null }) {
  if (comparison) {
    return (
      <SectionDiff a={snapshot} b={comparison.other} sectionId={sectionId} onlyDifferent={comparison.onlyDifferent} />
    );
  }
  const section = snapshot.sections.find((s) => s.id === sectionId);
  return section ? <Groups snapshot={snapshot} section={section} /> : null;
}

function TabBody({ snapshot, tab, comparison }: { snapshot: Snapshot; tab: string; comparison: Comparison | null }) {
  if (tab === "history") {
    return <HistoryView snapshot={snapshot} />;
  }
  if (tab === "production") {
    return <ProductionRequests key={snapshot.number} snapshot={snapshot} />;
  }
  if (tab === "model") {
    if (comparison) return <ModelDiff a={snapshot} b={comparison.other} onlyDifferent={comparison.onlyDifferent} />;
    // Keyed by record so opening another one starts from a fresh tree.
    return <ObjectModel key={snapshot.number} snapshot={snapshot} />;
  }
  if (tab === "raw") {
    return <pre className="raw mono">{JSON.stringify(snapshot.raw, null, 2)}</pre>;
  }
  return <Panel snapshot={snapshot} sectionId={tab} comparison={comparison} />;
}

function RecordView({ snapshot, host }: { snapshot: Snapshot; host: string }) {
  const { state, dispatch } = useStore();
  const [onlyDifferent, setOnlyDifferent] = useState(false);

  // While comparing, the other record defaults to the next one in the workspace.
  const comparing = !!state.comparing;
  const chosen = state.compareWith && state.compareWith !== snapshot.number ? state.compareWith : null;
  const otherNumber = comparing ? (chosen ?? state.numbers.find((n) => n !== snapshot.number) ?? null) : null;
  const otherResult = useOther(snapshot.serverId, otherNumber, state.asOf);
  const comparison: Comparison | null =
    otherNumber && otherResult?.found ? { other: otherResult.snapshot, onlyDifferent } : null;

  // The summary is always on screen beside the tabs, so it is not one of them.
  const panels = snapshot.sections.filter((s) => s.id !== SUMMARY);
  // While comparing in a narrow window there is no room for it there, so it becomes a tab; CSS shows one or the other.
  const tabs = [
    ...(comparison ? [{ id: SUMMARY, title: "Summary" }] : []),
    { id: "history", title: "History" },
    ...panels.map((s) => ({ id: s.id, title: s.title })),
    { id: "production", title: "Production requests" },
    { id: "model", title: "Object model" },
    { id: "raw", title: "Raw" },
  ];
  const tab = tabs.some((t) => t.id === state.tab) ? state.tab : "history";

  /** How many fields differ behind a tab; null for tabs that are not compared. */
  const differences = (id: string): number | null => {
    if (!comparison) return null;
    if (id === "model") return countModelDifferences(snapshot.model, comparison.other.model);
    const find = (s: Snapshot) => s.sections.find((section) => section.id === id);
    return id === SUMMARY || panels.some((p) => p.id === id)
      ? countSectionDifferences(find(snapshot), find(comparison.other))
      : null;
  };
  const summaryDifferences = differences(SUMMARY);

  return (
    <main className="policy" data-comparing={comparison ? true : undefined}>
      <header className="policy-head">
        <div>
          <p className="policy-kind">
            {snapshot.kind === "quote" ? "Quote" : "Policy"} on <span className="mono">{host}</span>
          </p>
          <div className="policy-title">
            <h1 className="mono">{snapshot.number}</h1>
            <StatusPill status={snapshot.version.status} />
            <button
              type="button"
              className="compare-toggle"
              aria-pressed={comparing}
              onClick={() => dispatch({ type: "compare/toggle", on: !comparing })}
            >
              Compare
            </button>
          </div>
        </div>
        <AsOfSide current={snapshot.version} />
      </header>

      {comparing && (
        <CompareBar
          snapshot={snapshot}
          other={otherNumber}
          result={otherResult}
          onlyDifferent={onlyDifferent}
          onOnlyDifferent={setOnlyDifferent}
        />
      )}

      <div className="policy-main">
        <aside className="summary-panel" aria-label="Summary">
          <h2>
            Summary
            {summaryDifferences !== null && (
              <span className="count" title="Fields that differ">
                {summaryDifferences} differ
              </span>
            )}
          </h2>
          <Panel snapshot={snapshot} sectionId={SUMMARY} comparison={comparison} />
        </aside>

        <div className="policy-work">
          <div className="tabs" role="tablist">
            {tabs.map((t) => {
              const count = differences(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className={t.id === SUMMARY ? "tab-summary" : undefined}
                  aria-selected={t.id === tab}
                  onClick={() => dispatch({ type: "tab/set", tab: t.id })}
                >
                  {t.title}
                  {count !== null && (
                    <span className="tab-diff" data-none={count === 0 || undefined} title="Fields that differ">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="policy-body" role="tabpanel">
            <TabBody snapshot={snapshot} tab={tab} comparison={comparison} />
          </div>
        </div>
      </div>
    </main>
  );
}

export function PolicyView({ result }: { result: LookupResult | undefined }) {
  const { state, dispatch } = useStore();
  const number = state.activeNumber;
  const server = listServers().find((s) => s.id === state.serverId);

  if (!number) {
    return (
      <main className="policy">
        <Message title="No policy or quote selected">
          <p>
            {state.mode === "lookup"
              ? "Enter a policy or quote number on the left to look it up."
              : "Paste the incident description on the right. Each policy and quote number it mentions is listed on the left, and you can add more there."}
          </p>
        </Message>
      </main>
    );
  }
  if (!server) {
    return (
      <main className="policy">
        <Message title={`Choose a server to look up ${number}`}>
          <p>Use the server menu at the top, or press ⌘K and start typing.</p>
        </Message>
      </main>
    );
  }
  if (!result) {
    return (
      <main className="policy" aria-busy="true">
        <p className="loading">
          Looking up <span className="mono">{number}</span> on <span className="mono">{server.host}</span>
        </p>
      </main>
    );
  }
  if (!result.found) {
    return (
      <main className="policy">
        {result.reason === "not-on-server" ? (
          <Message title={`${number} is not on this server`}>
            <p>
              <span className="mono">{server.host}</span> has no record of it. Try another server from the menu at the
              top.
            </p>
          </Message>
        ) : (
          <Message title={`${number} did not exist yet`}>
            <p>
              Its first record on <span className="mono">{server.host}</span> is from {formatDateTime(result.firstAt)}.
              Pick that time or later.
            </p>
            <div className="message-actions">
              <button type="button" onClick={() => dispatch({ type: "asOf/set", at: result.firstAt })}>
                Go to first record
              </button>
            </div>
            <AsOfControl />
          </Message>
        )}
      </main>
    );
  }

  return <RecordView snapshot={result.snapshot} host={server.host} />;
}
