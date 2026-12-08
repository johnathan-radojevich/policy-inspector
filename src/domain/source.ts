// The single seam between the UI and wherever policy data comes from.
// Today it returns mock data. Later, swap the bodies for Tauri `invoke` calls
// into Rust commands that talk to the real servers; the UI will not change.

import { mockBoardItem, mockIncident, mockMyIncidents, mockProductionRequests, mockListNotes, mockLookup, mockMoveBoardItem, mockPostNote, SERVERS } from "./mock";
import type { BoardColumn, BoardItem, Incident, IncidentSummary, LookupResult, NoteTarget, PostedNote, ProductionRequest, Server } from "./types";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function listServers(): Server[] {
  return SERVERS;
}

/** State of one policy or quote on one server. `asOf` null means latest. */
export async function lookup(serverId: string, number: string, asOf: string | null): Promise<LookupResult> {
  await wait(140);
  return mockLookup(serverId, number, asOf);
}

/**
 * What production received about a record and what it answered, newest first.
 * The real source is the data behind the team's Microsoft Fabric dashboard;
 * which kind of Fabric item that is decides how this is queried.
 */
export async function listProductionRequests(number: string): Promise<ProductionRequest[]> {
  await wait(250);
  return mockProductionRequests(number);
}

/** Open ServiceNow incidents assigned to the signed-in person, most recently updated first. */
export async function listMyIncidents(): Promise<IncidentSummary[]> {
  await wait(250);
  return mockMyIncidents();
}

/** One ServiceNow incident by number, whoever it is assigned to. Null when there is no such incident. */
export async function fetchIncident(incidentId: string): Promise<Incident | null> {
  await wait(250);
  return mockIncident(incidentId);
}

/**
 * The Digital.ai Agility card tracking this incident, or null when it cannot be found.
 * The card's name does not contain the incident number, so the real lookup has to
 * follow a link between the two systems, not search by name.
 */
export async function boardItemFor(incidentId: string): Promise<BoardItem | null> {
  await wait(140);
  return mockBoardItem(incidentId);
}

/**
 * Moves the incident's Agility card to another column and returns the card as
 * Agility now holds it. Rejects when Agility does not accept the move.
 */
export async function moveBoardItem(incidentId: string, column: BoardColumn): Promise<BoardItem> {
  await wait(300);
  return mockMoveBoardItem(incidentId, column);
}

/**
 * What is already there, oldest first: the incident's work notes, or the posts
 * in the Agility card's conversation.
 */
export async function listNotes(target: NoteTarget, incidentId: string): Promise<PostedNote[]> {
  await wait(200);
  return mockListNotes(target, incidentId);
}

/**
 * Adds a work note to the ServiceNow incident, or a post to its Agility card's conversation.
 * Rejects when the destination does not accept it.
 */
export async function postNote(target: NoteTarget, incidentId: string, text: string): Promise<PostedNote> {
  await wait(300);
  return mockPostNote(target, incidentId, text);
}
