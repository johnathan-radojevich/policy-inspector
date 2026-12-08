export type Env = "prod" | "uat" | "qa" | "dev";

export interface Server {
  id: string;
  host: string;
  env: Env;
  region: string;
}

export type RecordKind = "policy" | "quote";

export type RecordStatus =
  | "Quote"
  | "Active"
  | "Pending cancellation"
  | "Cancelled";

/** One transaction in a record's history. The record holds this state until the next one. */
export interface Version {
  id: string;
  /** ISO timestamp */
  at: string;
  transaction: string;
  status: RecordStatus;
}

export interface Property {
  label: string;
  value: string;
  /** Identifier-like values render in the monospace face. */
  mono?: boolean;
  /** Differs from the previous version. */
  changed?: boolean;
}

export interface PropertyGroup {
  title: string;
  properties: Property[];
  /** Shown instead of properties when the group does not apply in this state. */
  empty?: string;
}

export interface Section {
  id: string;
  title: string;
  groups: PropertyGroup[];
}

/** One field as a transaction left it. */
export interface FieldChange {
  /** The panel the field is shown in: the id and title of its section. */
  sectionId: string;
  section: string;
  group: string;
  label: string;
  /** Null when the field did not exist before. */
  from: string | null;
  /** Null when the transaction removed the field. */
  to: string | null;
  mono?: boolean;
}

export interface VersionHistory {
  version: Version;
  /** What this transaction changed from the version before it. Empty for the first. */
  changes: FieldChange[];
}

export interface ModelField {
  name: string;
  value: string;
  /** Differs from the previous version. */
  changed?: boolean;
}

/** One object in a record's object model. */
export interface ModelNode {
  /** The property on its parent that holds it, such as `line` or `coverages[0]`. Unique among siblings. */
  name: string;
  /** Its class in the policy system. */
  type: string;
  id: string;
  fields: ModelField[];
  children: ModelNode[];
}

export interface Snapshot {
  number: string;
  kind: RecordKind;
  serverId: string;
  /** The version in effect at the requested time. */
  version: Version;
  versions: Version[];
  /** Every version, oldest first, with what each one changed. Includes versions after the one in effect. */
  history: VersionHistory[];
  sections: Section[];
  /** The record as the policy system holds it. */
  model: ModelNode;
  raw: unknown;
}

export type LookupResult =
  | { found: true; snapshot: Snapshot }
  | { found: false; reason: "not-on-server" }
  | { found: false; reason: "before-first-version"; firstAt: string; kind: RecordKind };

/** One request production received about a record, as the team's Fabric dashboard reports it. */
export interface ProductionRequest {
  id: string;
  /** ISO timestamp */
  at: string;
  /** Method and path, such as `POST /api/policies/804417726/endorsements`. */
  endpoint: string;
  /** Headers as sent and as returned, in order. */
  requestHeaders: [string, string][];
  responseHeaders: [string, string][];
  /** The JSON bodies; null when there was none. */
  request: unknown;
  response: unknown;
}

/** An incident as ServiceNow lists it. */
export interface IncidentSummary {
  /** The incident number, such as INC0045127. */
  id: string;
  shortDescription: string;
  priority: string;
  state: string;
  /** ISO timestamp */
  updatedAt: string;
}

export interface Incident extends IncidentSummary {
  description: string;
}

/** Where a note can be sent. */
export type NoteTarget = "servicenow" | "board";

/**
 * The Digital.ai Agility card (story or defect) that tracks an incident.
 * Each incident has exactly one. Its title is the team's own wording and does
 * not contain the incident number, so it cannot be found by name.
 */
export interface BoardItem {
  /** Agility number, such as S-01234 or D-01234. */
  key: string;
  title: string;
  column: BoardColumn;
}

/**
 * The columns a card moves through, in order. PLACEHOLDER NAMES: they must
 * match the status names the team's board uses in Agility.
 */
export const BOARD_COLUMNS = ["Ready", "In Progress", "Review", "Done"] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

/**
 * A note held by a destination system: a work note on the ServiceNow incident,
 * or a post in the Agility card's conversation.
 */
export interface PostedNote {
  id: string;
  target: NoteTarget;
  incidentId: string;
  /** What it was attached to: the incident number or the board card key. */
  ref: string;
  author: string;
  text: string;
  /** ISO timestamp */
  at: string;
}
