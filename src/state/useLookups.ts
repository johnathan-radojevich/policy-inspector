import { useEffect, useState } from "react";
import { lookup } from "../domain/source";
import type { LookupResult } from "../domain/types";

/**
 * Looks up every number on the selected server at the selected time.
 * A number missing from the returned map is still loading.
 */
export function useLookups(serverId: string | null, numbers: string[], asOf: string | null) {
  const [results, setResults] = useState<Record<string, LookupResult>>({});
  const scope = `${serverId}|${asOf}`;
  const [resultsScope, setResultsScope] = useState(scope);

  // Results from another server or time are stale: drop them before fetching.
  if (resultsScope !== scope) {
    setResultsScope(scope);
    setResults({});
  }

  const key = numbers.join(",");
  useEffect(() => {
    if (!serverId) return;
    let cancelled = false;
    for (const number of numbers) {
      lookup(serverId, number, asOf).then((result) => {
        if (!cancelled) setResults((prev) => ({ ...prev, [number]: result }));
      });
    }
    return () => {
      cancelled = true;
    };
    // `key` stands in for `numbers`, which is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId, asOf, key]);

  return results;
}
