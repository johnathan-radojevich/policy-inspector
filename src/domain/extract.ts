import type { RecordKind } from "./types";

// PLACEHOLDER FORMATS. Replace these with the real policy, quote and incident
// number patterns. Everything else reads numbers through this file.
const INCIDENT = /\bINC\d{5,10}\b/i;
const QUOTE = /\bQ-?\d{6,12}\b/gi;
const POLICY = /\b\d{9,12}\b/g;

export function kindOf(number: string): RecordKind {
  return /^Q/i.test(number) ? "quote" : "policy";
}

export function normalize(number: string): string {
  return number.trim().toUpperCase();
}

export function extractIncidentId(text: string): string | null {
  return text.match(INCIDENT)?.[0].toUpperCase() ?? null;
}

/** Policy and quote numbers in the order they first appear. */
export function extractNumbers(text: string): string[] {
  const hits: { index: number; value: string }[] = [];
  for (const m of text.matchAll(QUOTE)) {
    hits.push({ index: m.index, value: normalize(m[0]) });
  }
  // Blank out quotes and the incident id so their digits are not read as policies.
  const rest = text
    .replace(QUOTE, (s) => " ".repeat(s.length))
    .replace(INCIDENT, (s) => " ".repeat(s.length));
  for (const m of rest.matchAll(POLICY)) {
    hits.push({ index: m.index, value: m[0] });
  }
  hits.sort((a, b) => a.index - b.index);
  return [...new Set(hits.map((h) => h.value))];
}
