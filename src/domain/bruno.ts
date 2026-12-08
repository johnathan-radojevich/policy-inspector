// Writes the saved requests out as a Bruno collection: a folder of `.bru`
// files, one per request, that Bruno opens directly and that can live in a
// repo. Variables keep their `{{name}}` form, which Bruno shares, and their
// current values go into an environment so the requests run as they do here.

import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { HttpRequest } from "./http";

export const COLLECTION_NAME = "Policy Inspector";

export interface BrunoFile {
  /** Path inside the collection folder. */
  path: string;
  content: string;
}

const indent = (text: string) =>
  text
    .split("\n")
    .map((line) => (line ? `  ${line}` : line))
    .join("\n");

const block = (name: string, lines: string[]) => `${name} {\n${lines.map((l) => `  ${l}`).join("\n")}\n}\n`;

/** A name that is safe as a file name on every platform. */
const fileName = (name: string) => name.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim() || "Untitled";

function requestFile(request: HttpRequest, seq: number): string {
  const sendsBody = request.method !== "GET" && request.method !== "HEAD" && request.body.trim() !== "";
  const headers = request.headers.filter((h) => h.name.trim());
  // The app adds this itself when sending; Bruno has to be told.
  if (!headers.some((h) => h.on && h.name.trim().toLowerCase() === "accept")) {
    headers.push({ name: "Accept", value: "application/json", on: true });
  }

  const parts = [
    block("meta", [`name: ${request.name || "Untitled"}`, "type: http", `seq: ${seq}`]),
    block(request.method.toLowerCase(), [
      `url: ${request.url.trim()}`,
      `body: ${sendsBody ? "json" : "none"}`,
      "auth: none",
    ]),
    // A leading ~ is how Bruno marks a header that is kept but not sent.
    block(
      "headers",
      headers.map((h) => `${h.on ? "" : "~"}${h.name.trim()}: ${h.value}`),
    ),
  ];
  if (sendsBody) parts.push(`body:json {\n${indent(request.body.trim())}\n}\n`);
  return parts.join("\n");
}

/** The files that make up the collection. `values` are the variables as they stand now. */
export function toBruno(requests: HttpRequest[], values: Record<string, string | undefined>): BrunoFile[] {
  const files: BrunoFile[] = [
    {
      path: "bruno.json",
      content: `${JSON.stringify({ version: "1", name: COLLECTION_NAME, type: "collection" }, null, 2)}\n`,
    },
    {
      path: `environments/${COLLECTION_NAME}.bru`,
      content: block(
        "vars",
        Object.entries(values).map(([name, value]) => `${name}: ${value ?? ""}`),
      ),
    },
  ];
  const taken = new Set<string>();
  requests.forEach((request, i) => {
    const base = fileName(request.name);
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    taken.add(name.toLowerCase());
    files.push({ path: `${name}.bru`, content: requestFile(request, i + 1) });
  });
  return files;
}

export const canExport = () => "__TAURI_INTERNALS__" in window;

/**
 * Asks where to put the collection and writes it into a "Policy Inspector"
 * folder there, replacing files of the same name. Resolves to the folder
 * written, or null when the person cancels.
 */
export async function exportBruno(
  requests: HttpRequest[],
  values: Record<string, string | undefined>,
): Promise<string | null> {
  const parent = await open({ directory: true, title: "Choose where to put the Bruno collection" });
  if (!parent) return null;
  try {
    return await invoke<string>("write_collection", {
      parent,
      name: COLLECTION_NAME,
      files: toBruno(requests, values).map((f) => [f.path, f.content]),
    });
  } catch (e) {
    throw new Error(String(e));
  }
}
