// Deterministic fake data so the UI can be built before real servers are wired in.
// Nothing here reflects real systems, hosts, policies or people.

import { kindOf } from "./extract";
import { BOARD_COLUMNS } from "./types";
import type {
  BoardColumn,
  BoardItem,
  Env,
  FieldChange,
  Incident,
  IncidentSummary,
  ModelField,
  ModelNode,
  LookupResult,
  NoteTarget,
  PostedNote,
  ProductionRequest,
  Property,
  RecordKind,
  RecordStatus,
  Section,
  Server,
  Version,
} from "./types";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: () => number, items: T[]): T => items[Math.floor(r() * items.length)];

// ---------- servers ----------

const REGIONS = ["east", "central", "west", "south"];
const PER_REGION: Record<Env, number> = { prod: 24, uat: 12, qa: 12, dev: 12 };

export const SERVERS: Server[] = (Object.keys(PER_REGION) as Env[]).flatMap((env) =>
  REGIONS.flatMap((region) =>
    Array.from({ length: PER_REGION[env] }, (_, i) => {
      const id = `${env}-${region}-${String(i + 1).padStart(2, "0")}`;
      return { id, env, region, host: `pol-${id}.internal.example` };
    }),
  ),
);

// ---------- records ----------

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 1, 15, 0, 0);

const INSURED = ["Jordan Sample", "Riley Placeholder", "Casey Example", "Morgan Testcase", "Avery Fixture"];
const AGENTS = ["Northside Agency (A-1042)", "Lakeview Agency (A-2217)", "Direct (web)", "Call center"];
const ADDRESSES = [
  "12 Example Ave, Springfield, IL 62701",
  "400 Sample St, Austin, TX 78701",
  "9 Placeholder Rd, Columbus, OH 43004",
  "77 Fixture Ln, Mesa, AZ 85201",
];
const VEHICLES = ["2019 Honda CR-V", "2021 Toyota Camry", "2017 Ford F-150", "2023 Subaru Outback"];
const LIABILITY = ["50/100", "100/300", "250/500"];
const PLANS = ["Monthly, automatic", "Monthly, by invoice", "Paid in full"];

function buildVersions(number: string, kind: RecordKind): Version[] {
  const r = rng(hash(number));
  let t = NOW - (kind === "quote" ? 8 + Math.floor(r() * 40) : 300 + Math.floor(r() * 400)) * DAY;

  const steps: { transaction: string; status: RecordStatus; gapDays: [number, number] }[] = [];
  if (kind === "quote") {
    const rerates = 1 + Math.floor(r() * 2);
    for (let i = 0; i < rerates; i++) {
      steps.push({ transaction: "Quote re-rated", status: "Quote", gapDays: [1, 3] });
    }
  } else {
    const endorsements = Math.floor(r() * 4);
    for (let i = 0; i < endorsements; i++) {
      steps.push({ transaction: "Endorsement", status: "Active", gapDays: [15, 80] });
    }
    if (r() < 0.5) steps.push({ transaction: "Renewal", status: "Active", gapDays: [30, 90] });
    const ending = r();
    if (ending > 0.5) {
      steps.push({ transaction: "Cancellation requested", status: "Pending cancellation", gapDays: [10, 40] });
    }
    if (ending > 0.75) {
      steps.push({ transaction: "Cancellation", status: "Cancelled", gapDays: [5, 20] });
    }
  }

  const versions: Version[] = [
    {
      id: "v1",
      at: new Date(t).toISOString(),
      transaction: kind === "quote" ? "Quote created" : "New business",
      status: kind === "quote" ? "Quote" : "Active",
    },
  ];
  for (const step of steps) {
    const [min, max] = step.gapDays;
    t += (min + Math.floor(r() * (max - min))) * DAY + Math.floor(r() * 9 * 3_600_000);
    if (t >= NOW) break;
    versions.push({
      id: `v${versions.length + 1}`,
      at: new Date(t).toISOString(),
      transaction: step.transaction,
      status: step.status,
    });
  }
  return versions;
}

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const dateOnly = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

function buildSections(number: string, kind: RecordKind, versions: Version[], index: number): Section[] {
  // Every random draw happens up front so the result is stable across versions.
  const r = rng(hash(number) ^ 0x9e3779b9);
  const line = r() < 0.6 ? "Auto" : "Home";
  const insured = pick(r, INSURED);
  const agent = pick(r, AGENTS);
  const addressA = pick(r, ADDRESSES);
  const addressB = pick(r, ADDRESSES.filter((a) => a !== addressA));
  const vehicle = pick(r, VEHICLES);
  const vin = `1EX${(hash(number + "vin") % 1e9).toString().padStart(9, "0")}AMPLE`;
  const liabilityStart = Math.floor(r() * 2);
  const plan = pick(r, PLANS);
  const dwelling = 180_000 + Math.floor(r() * 30) * 10_000;
  let premium = 600 + Math.floor(r() * 1400);
  let deductible = pick(r, [250, 500]);

  const upTo = versions.slice(0, index + 1);
  const version = versions[index];
  const endorsements = upTo.filter((v) => v.transaction === "Endorsement").length;
  const rerates = upTo.filter((v) => v.transaction === "Quote re-rated").length;
  const renewal = upTo.find((v) => v.transaction === "Renewal");
  const cancelRequest = upTo.find((v) => v.transaction === "Cancellation requested");

  let liability = LIABILITY[liabilityStart];
  let address = addressA;
  if (endorsements >= 1) {
    liability = LIABILITY[liabilityStart + 1];
    premium += 84;
  }
  if (endorsements >= 2) {
    address = addressB;
    premium -= 37;
  }
  if (endorsements >= 3) {
    deductible = 1000;
    premium -= 61;
  }
  if (renewal) premium = Math.round(premium * 1.06);
  premium -= rerates * 23;

  const termStart = Date.parse((renewal ?? versions[0]).at);
  const termEnd = termStart + 365 * DAY;
  const changedAt = Date.parse(version.at);

  const sections: Section[] = [
    {
      id: "summary",
      title: "Summary",
      groups: [
        {
          title: "Status",
          properties: [
            { label: "Status", value: version.status },
            { label: "Last transaction", value: version.transaction },
            { label: "Transaction ID", value: `TX-${(hash(number + version.id) % 1e8).toString().padStart(8, "0")}`, mono: true },
          ],
        },
        {
          title: kind === "quote" ? "Quote" : "Term",
          properties:
            kind === "quote"
              ? [
                  { label: "Line of business", value: line },
                  { label: "Requested effective date", value: dateOnly(termStart + 14 * DAY) },
                  { label: "Quote expires", value: dateOnly(termStart + 60 * DAY) },
                  { label: "Quoted premium", value: money(premium) },
                ]
              : [
                  { label: "Line of business", value: line },
                  { label: "Effective", value: dateOnly(termStart) },
                  { label: "Expires", value: dateOnly(termEnd) },
                  { label: "Term premium", value: money(premium) },
                ],
        },
        {
          title: "Cancellation",
          properties: cancelRequest
            ? [
                { label: "Requested", value: dateOnly(Date.parse(cancelRequest.at)) },
                { label: "Reason", value: "Insured request" },
                {
                  label: "Cancellation effective",
                  value: version.status === "Cancelled" ? dateOnly(changedAt) : "Not yet processed",
                },
              ]
            : [],
          empty: kind === "quote" ? "Quotes cannot be cancelled." : "No cancellation on record at this time.",
        },
      ],
    },
    {
      id: "coverages",
      title: "Coverages",
      groups:
        line === "Auto"
          ? [
              {
                title: "Vehicle",
                properties: [
                  { label: "Vehicle", value: vehicle },
                  { label: "VIN", value: vin, mono: true },
                  { label: "Garaged at", value: address },
                ],
              },
              {
                title: "Limits and deductibles",
                properties: [
                  { label: "Bodily injury", value: `${liability} thousand` },
                  { label: "Property damage", value: money(50_000) },
                  { label: "Collision deductible", value: money(deductible) },
                  { label: "Comprehensive deductible", value: money(deductible) },
                ],
              },
            ]
          : [
              {
                title: "Property",
                properties: [
                  { label: "Location", value: address },
                  { label: "Construction", value: "Frame" },
                ],
              },
              {
                title: "Limits and deductibles",
                properties: [
                  { label: "Dwelling", value: money(dwelling) },
                  { label: "Personal property", value: money(dwelling / 2) },
                  { label: "Personal liability", value: `${liability} thousand` },
                  { label: "All-peril deductible", value: money(deductible * 2) },
                ],
              },
            ],
    },
    {
      id: "parties",
      title: "Parties",
      groups: [
        {
          title: "Named insured",
          properties: [
            { label: "Name", value: insured },
            { label: "Mailing address", value: address },
          ],
        },
        { title: "Agent", properties: [{ label: "Agent of record", value: agent }] },
      ],
    },
    {
      id: "billing",
      title: "Billing",
      groups: [
        {
          title: "Account",
          properties:
            kind === "quote"
              ? []
              : [
                  { label: "Billing account", value: `BA-${(hash(number + "ba") % 1e7).toString().padStart(7, "0")}`, mono: true },
                  { label: "Payment plan", value: plan },
                  { label: "Balance", value: version.status === "Cancelled" ? money(0) : money(Math.round(premium / 12)) },
                  {
                    label: "Next due",
                    value: version.status === "Cancelled" ? "None, policy cancelled" : dateOnly(changedAt + 30 * DAY),
                  },
                ],
          empty: "A quote has no billing account until it is bound.",
        },
      ],
    },
  ];
  return sections;
}

function flatten(sections: Section[]): Map<string, string> {
  const flat = new Map<string, string>();
  for (const s of sections) {
    for (const g of s.groups) {
      for (const p of g.properties) flat.set(`${s.id}/${g.title}/${p.label}`, p.value);
    }
  }
  return flat;
}

function changesBetween(previous: Section[], current: Section[]): FieldChange[] {
  const before = flatten(previous);
  const changes: FieldChange[] = [];
  const seen = new Set<string>();
  for (const s of current) {
    for (const g of s.groups) {
      for (const p of g.properties) {
        const key = `${s.id}/${g.title}/${p.label}`;
        seen.add(key);
        const from = before.get(key);
        if (from !== p.value) {
          changes.push({ sectionId: s.id, section: s.title, group: g.title, label: p.label, from: from ?? null, to: p.value, mono: p.mono });
        }
      }
    }
  }
  for (const s of previous) {
    for (const g of s.groups) {
      for (const p of g.properties) {
        if (!seen.has(`${s.id}/${g.title}/${p.label}`)) {
          changes.push({ sectionId: s.id, section: s.title, group: g.title, label: p.label, from: p.value, to: null, mono: p.mono });
        }
      }
    }
  }
  return changes;
}

function markChanges(current: Section[], previous: Section[]): Section[] {
  const before = flatten(previous);
  return current.map((s) => ({
    ...s,
    groups: s.groups.map((g) => ({
      ...g,
      properties: g.properties.map((p): Property => {
        const key = `${s.id}/${g.title}/${p.label}`;
        return before.get(key) === p.value ? p : { ...p, changed: true };
      }),
    })),
  }));
}

// PLACEHOLDER SHAPE. The class and property names are invented; the real ones
// come from the policy system. It is built from the sections so the two views
// always agree, including on what the last transaction changed.
function buildModel(number: string, kind: RecordKind, sections: Section[]): ModelNode {
  const find = (sectionId: string, group: string, label: string) =>
    sections
      .find((s) => s.id === sectionId)
      ?.groups.find((g) => g.title === group)
      ?.properties.find((p) => p.label === label);

  /** A field read from a section property; left out when the property is absent. */
  const from = (name: string, sectionId: string, group: string, label: string): ModelField[] => {
    const p = find(sectionId, group, label);
    return p ? [{ name, value: p.value, changed: p.changed }] : [];
  };
  const node = (name: string, type: string, fields: ModelField[], children: ModelNode[] = []): ModelNode => ({
    name,
    type,
    id: `${type}:${(hash(`${number}/${name}`) % 1e6).toString().padStart(6, "0")}`,
    fields,
    children,
  });

  const term = kind === "quote" ? "Quote" : "Term";
  const auto = find("coverages", "Vehicle", "VIN") !== undefined;
  const limits = "Limits and deductibles";
  const coverage = (i: number, code: string, amount: string, label: string) =>
    node(`coverages[${i}]`, "Coverage", [{ name: "code", value: code }, ...from(amount, "coverages", limits, label)]);

  const period = node(
    "period",
    kind === "quote" ? "QuotePeriod" : "PolicyPeriod",
    kind === "quote"
      ? [
          ...from("requestedEffectiveDate", "summary", term, "Requested effective date"),
          ...from("expirationDate", "summary", term, "Quote expires"),
          ...from("quotedPremium", "summary", term, "Quoted premium"),
        ]
      : [
          ...from("effectiveDate", "summary", term, "Effective"),
          ...from("expirationDate", "summary", term, "Expires"),
          ...from("termPremium", "summary", term, "Term premium"),
        ],
    [
      node("transaction", "Transaction", [
        ...from("type", "summary", "Status", "Last transaction"),
        ...from("id", "summary", "Status", "Transaction ID"),
      ]),
      ...(find("summary", "Cancellation", "Requested")
        ? [
            node("cancellation", "Cancellation", [
              ...from("requestedDate", "summary", "Cancellation", "Requested"),
              ...from("reason", "summary", "Cancellation", "Reason"),
              ...from("effectiveDate", "summary", "Cancellation", "Cancellation effective"),
            ]),
          ]
        : []),
    ],
  );

  const line = auto
    ? node("line", "AutoLine", [], [
        node("vehicles[0]", "Vehicle", [
          ...from("description", "coverages", "Vehicle", "Vehicle"),
          ...from("vin", "coverages", "Vehicle", "VIN"),
          ...from("garagingAddress", "coverages", "Vehicle", "Garaged at"),
        ]),
        coverage(0, "BI", "limit", "Bodily injury"),
        coverage(1, "PD", "limit", "Property damage"),
        coverage(2, "COLL", "deductible", "Collision deductible"),
        coverage(3, "COMP", "deductible", "Comprehensive deductible"),
      ])
    : node("line", "HomeLine", from("deductible", "coverages", limits, "All-peril deductible"), [
        node("dwelling", "Dwelling", [
          ...from("location", "coverages", "Property", "Location"),
          ...from("construction", "coverages", "Property", "Construction"),
        ]),
        coverage(0, "DWELL", "limit", "Dwelling"),
        coverage(1, "PERS_PROP", "limit", "Personal property"),
        coverage(2, "PERS_LIAB", "limit", "Personal liability"),
      ]);

  return node(
    kind,
    kind === "quote" ? "Quote" : "Policy",
    [
      { name: "number", value: number },
      ...from("status", "summary", "Status", "Status"),
      ...from("lineOfBusiness", "summary", term, "Line of business"),
    ],
    [
      period,
      line,
      node("insured", "NamedInsured", [
        ...from("name", "parties", "Named insured", "Name"),
        ...from("mailingAddress", "parties", "Named insured", "Mailing address"),
      ]),
      node("producer", "Producer", from("name", "parties", "Agent", "Agent of record")),
      ...(find("billing", "Account", "Billing account")
        ? [
            node("billingAccount", "BillingAccount", [
              ...from("number", "billing", "Account", "Billing account"),
              ...from("paymentPlan", "billing", "Account", "Payment plan"),
              ...from("balance", "billing", "Account", "Balance"),
              ...from("nextDueDate", "billing", "Account", "Next due"),
            ]),
          ]
        : []),
    ],
  );
}

export function mockLookup(serverId: string, number: string, asOf: string | null): LookupResult {
  if (hash(`${number}@${serverId}`) % 4 === 0) return { found: false, reason: "not-on-server" };

  const kind = kindOf(number);
  const versions = buildVersions(number, kind);
  let index = versions.length - 1;
  if (asOf) {
    const at = Date.parse(asOf);
    index = versions.findLastIndex((v) => Date.parse(v.at) <= at);
    if (index < 0) return { found: false, reason: "before-first-version", firstAt: versions[0].at, kind };
  }

  let sections = buildSections(number, kind, versions, index);
  if (index > 0) sections = markChanges(sections, buildSections(number, kind, versions, index - 1));

  const history = versions.map((version, i) => ({
    version,
    changes:
      i === 0
        ? []
        : changesBetween(buildSections(number, kind, versions, i - 1), buildSections(number, kind, versions, i)),
  }));

  const properties = Object.fromEntries(
    sections.map((s) => [s.id, Object.fromEntries(groupValues(s))]),
  );

  return {
    found: true,
    snapshot: {
      number,
      kind,
      serverId,
      version: versions[index],
      versions,
      history,
      sections,
      model: buildModel(number, kind, sections),
      raw: { number, kind, server: serverId, asOf: asOf ?? "latest", version: versions[index], properties },
    },
  };
}

function groupValues(section: Section): [string, Record<string, string>][] {
  return section.groups
    .filter((g) => g.properties.length > 0)
    .map((g) => [g.title, Object.fromEntries(g.properties.map((p) => [p.label, p.value]))]);
}

// ---------- production requests ----------

const key = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, "");

const TRANSACTION_PATH: Record<string, string> = {
  "New business": "",
  "Quote created": "",
  "Quote re-rated": "/rate",
  Endorsement: "/endorsements",
  Renewal: "/renewals",
  "Cancellation requested": "/cancellation-requests",
  Cancellation: "/cancellations",
};

/** Invented traffic: the write behind each transaction, and a read shortly after it. Newest first. */
export function mockProductionRequests(number: string): ProductionRequest[] {
  const kind = kindOf(number);
  const base = `/api/${kind === "quote" ? "quotes" : "policies"}`;
  const versions = buildVersions(number, kind);
  const requests: ProductionRequest[] = [];

  const headers = (id: string, hasBody: boolean) => {
    const correlation = `corr-${hash(number + id).toString(16).padStart(8, "0")}`;
    const sent: [string, string][] = [
      ["Accept", "application/json"],
      ...(hasBody ? ([["Content-Type", "application/json"]] as [string, string][]) : []),
      ["X-Correlation-Id", correlation],
      ["X-Client", hasBody ? "agent-portal" : "service-desk"],
    ];
    const returned: [string, string][] = [
      ["Content-Type", "application/json"],
      ["X-Correlation-Id", correlation],
      ["X-Served-By", "pol-prod-east-03.internal.example"],
    ];
    return { requestHeaders: sent, responseHeaders: returned };
  };

  versions.forEach((version, i) => {
    const sections = buildSections(number, kind, versions, i);
    const changes = i === 0 ? [] : changesBetween(buildSections(number, kind, versions, i - 1), sections);
    const transactionId = flatten(sections).get("summary/Status/Transaction ID");
    const body = Object.fromEntries(
      changes.filter((c) => c.label !== "Transaction ID" && c.label !== "Last transaction").map((c) => [key(c.label), c.to]),
    );
    requests.push({
      id: `${version.id}-write`,
      ...headers(`${version.id}-write`, true),
      at: version.at,
      endpoint: `POST ${base}${i === 0 ? "" : `/${number}`}${TRANSACTION_PATH[version.transaction] ?? ""}`,
      request: i === 0 ? { number, source: "agent-portal" } : { number, ...body },
      response: { number, transactionId, status: version.status, transaction: version.transaction },
    });
    requests.push({
      id: `${version.id}-read`,
      ...headers(`${version.id}-read`, false),
      at: new Date(Date.parse(version.at) + 4 * 60_000 + (hash(number + version.id) % 50) * 1000).toISOString(),
      endpoint: `GET ${base}/${number}`,
      request: null,
      response: { number, status: version.status, properties: Object.fromEntries(groupValues(sections[0])) },
    });
  });
  return requests.reverse();
}

// ---------- incidents ----------

const MY_INCIDENTS: Incident[] = [
  {
    id: "INC0045127",
    shortDescription: "Premium changed after address update",
    priority: "2 - High",
    state: "In Progress",
    updatedAt: new Date(NOW - 3 * 3_600_000).toISOString(),
    description:
      "Customer reports premium changed after address update.\nPolicy 804417726 shows a different premium than the renewal notice. Spouse's policy 913350284 may be affected too.\nOriginal quote Q-20481177 was issued by the agent in November.",
  },
  {
    id: "INC0045301",
    shortDescription: "Cancellation notice sent for reinstated policy",
    priority: "3 - Moderate",
    state: "New",
    updatedAt: new Date(NOW - 26 * 3_600_000).toISOString(),
    description:
      "Insured received a cancellation notice on policy 771204593 after paying the reinstatement amount. Please confirm the policy status and when the notice was generated.",
  },
  {
    id: "INC0044980",
    shortDescription: "Quote will not bind, effective date rejected",
    priority: "3 - Moderate",
    state: "On Hold",
    updatedAt: new Date(NOW - 4 * DAY).toISOString(),
    description:
      "Agent cannot bind quote Q-20517734. The requested effective date is rejected. An earlier quote Q-20517001 for the same customer bound without trouble as policy 660318275.",
  },
  {
    id: "INC0044712",
    shortDescription: "Billing schedule out of step with policy term",
    priority: "4 - Low",
    state: "In Progress",
    updatedAt: new Date(NOW - 9 * DAY).toISOString(),
    description: "Instalment dates on policy 529946310 do not line up with the renewed term.",
  },
];

/** Incidents assigned to the signed-in person, most recently updated first. */
export function mockMyIncidents(): IncidentSummary[] {
  return MY_INCIDENTS.map(({ description: _description, ...summary }) => summary);
}

/** Any incident by number, whoever it is assigned to. Null when ServiceNow has none. */
export function mockIncident(id: string): Incident | null {
  const mine = MY_INCIDENTS.find((i) => i.id === id);
  if (mine) return mine;
  const h = hash(`incident|${id}`);
  if (h % 5 === 0) return null;
  return {
    id,
    shortDescription: "Policy details do not match what the customer was told",
    priority: "3 - Moderate",
    state: "In Progress",
    updatedAt: new Date(NOW - 2 * DAY).toISOString(),
    description: `Customer was quoted different details than policy ${100_000_000 + (h % 900_000_000)} now shows. Assigned to another analyst.`,
  };
}

// ---------- notes ----------

/** Where cards have been moved to since the app started, by incident. */
const movedTo = new Map<string, BoardColumn>();

// Card names are written by the team and never contain the incident number.
const CARD_TITLES = [
  "Premium differs from renewal notice after address change",
  "Endorsement not reflected on declarations page",
  "Quote converted with wrong effective date",
  "Cancellation notice sent for reinstated policy",
  "Billing schedule out of step with policy term",
];

/** Agility numbers stories S-nnnnn and defects D-nnnnn. */
export function mockBoardItem(incidentId: string): BoardItem {
  const r = rng(hash(`board|${incidentId}`));
  return {
    key: `${pick(r, ["S", "D"])}-${String(10000 + Math.floor(r() * 90000))}`,
    title: pick(r, CARD_TITLES),
    column: movedTo.get(incidentId) ?? pick(r, [...BOARD_COLUMNS]),
  };
}

/** Pretends Agility moved the card. Nothing is sent anywhere. */
export function mockMoveBoardItem(incidentId: string, column: BoardColumn): BoardItem {
  movedTo.set(incidentId, column);
  return mockBoardItem(incidentId);
}

const NOTE_AUTHORS = ["Sam Placeholder", "Devon Example", "Taylor Fixture"];

const EXISTING: Record<NoteTarget, string[]> = {
  servicenow: [
    "Called the customer back. They confirmed the address change was made online, not through the agent.",
    "Assigned to policy support for a look at the rating.",
    "Customer asked for an update by end of week.",
  ],
  board: [
    "Picking this up. Will compare the state before and after the endorsement.",
    "Rating territory looks like the likely cause. Checking the renewal notice next.",
    "Can someone confirm which server the renewal ran on?",
  ],
};

const refFor = (target: NoteTarget, incidentId: string) =>
  target === "servicenow" ? incidentId : mockBoardItem(incidentId).key;

/** Notes added through `mockPostNote` since the app started. */
const posted: PostedNote[] = [];

/** What is already on the incident or the card, oldest first. */
export function mockListNotes(target: NoteTarget, incidentId: string): PostedNote[] {
  const r = rng(hash(`notes|${target}|${incidentId}`));
  const count = 1 + Math.floor(r() * 3);
  const existing = Array.from({ length: count }, (_, i) => ({
    id: `existing-${target}-${i}`,
    target,
    incidentId,
    ref: refFor(target, incidentId),
    author: pick(r, NOTE_AUTHORS),
    text: EXISTING[target][i],
    at: new Date(NOW - (count - i) * 5 * 3_600_000).toISOString(),
  }));
  return [...existing, ...posted.filter((n) => n.target === target && n.incidentId === incidentId)];
}

/** Pretends the destination accepted the note. Nothing is sent anywhere. */
export function mockPostNote(target: NoteTarget, incidentId: string, text: string): PostedNote {
  const note: PostedNote = {
    id: `note-${posted.length + 1}`,
    target,
    incidentId,
    ref: refFor(target, incidentId),
    author: "You",
    text,
    at: new Date().toISOString(),
  };
  posted.push(note);
  return note;
}
