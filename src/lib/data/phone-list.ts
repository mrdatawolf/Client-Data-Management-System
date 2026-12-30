import "server-only";
import { DataApiError, fetchPhoneList } from "./api-client";

type PhoneRow = Record<string, string>;
type PhoneListResult =
  | { available: false }
  | { available: true; users: PhoneRow[]; callQueues: PhoneRow[] };

function validRows(rows: unknown): rows is PhoneRow[] {
  return Array.isArray(rows) && rows.every(row =>
    row !== null && typeof row === "object" && !Array.isArray(row)
    && Object.values(row).every(value => typeof value === "string"));
}

export async function readPhoneList(client: string): Promise<PhoneListResult> {
  const data = await fetchPhoneList(client);
  if (data && typeof data === "object" && "available" in data) {
    if (data.available === false && Object.keys(data).length === 1) return { available: false };
    if (data.available === true && "users" in data && "callQueues" in data
        && validRows(data.users) && validRows(data.callQueues)) {
      return { available: true, users: data.users, callQueues: data.callQueues };
    }
  }
  throw new DataApiError();
}
