import type { RecordStatus } from "../domain/types";

const TONE: Record<RecordStatus, string> = {
  Quote: "quote",
  Active: "active",
  "Pending cancellation": "pending",
  Cancelled: "cancelled",
};

export function StatusPill({ status }: { status: RecordStatus }) {
  return <span className={`status status-${TONE[status]}`}>{status}</span>;
}
