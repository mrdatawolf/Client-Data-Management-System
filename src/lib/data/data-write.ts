import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { dataErrorResponse } from "@/lib/data/api-client";
import { DATASETS, readApiDataset, type MigratedDatasetKey } from "@/lib/data/silver-datasets";

type Fields = Record<string, unknown>;

export function invalidWrite(error = "Invalid data request", status = 400) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function isRecord(value: unknown): value is Fields {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isClient(value: unknown): value is string {
  // The phone exporter has its own narrower filename rules.
  return typeof value === "string" && value.trim().length > 0 && value !== "." && value !== ".."
    && !/[\\/\p{Cc}]/u.test(value);
}

export function isRowId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isCell(value: unknown) {
  return value === null || typeof value === "string" ||
    typeof value === "boolean" || Number.isFinite(value);
}

// The client and archive state cannot be changed via ordinary cell edits.
// Only send known fields. A mixed submission must never drop an unknown field silently.
export function validFields(key: MigratedDatasetKey, values: unknown, create = false): values is Fields {
  if (!isRecord(values) || !Object.keys(values).length) return false;
  const fields = DATASETS[key].fields;
  if (create && fields.client && !isClient(values[fields.client])) return false;
  const allowed = new Set(Object.values(fields));
  allowed.delete("Inactive");
  allowed.delete("Source Row");
  if (!create) allowed.delete(fields.client);
  return Object.entries(values).every(([field, value]) => allowed.has(field) && isCell(value));
}

// The CDMS service can list by client but cannot GET an individual row.
// Check the selected client as well as the stable ID before editing or archiving.
export async function hasClientRow(key: MigratedDatasetKey, client: string, id: number) {
  const rows = await readApiDataset(key, client, { includeInactive: true });
  const field = DATASETS[key].fields.client ?? DATASETS[key].fields.abbrv;
  return rows.some(row => row._apiId === id && row[field] === client);
}

export async function dataWrite(request: NextRequest, save: (body: Fields) => Promise<NextResponse>) {
  const origin = process.env.CDMS_ORIGIN;
  if (!origin || request.headers.get("origin") !== origin || request.headers.get("x-bt-csrf") !== "1") {
    return invalidWrite("Forbidden", 403);
  }
  const mime = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (mime !== "application/json") return invalidWrite("Expected JSON", 415);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidWrite("Invalid JSON");
  }
  if (!isRecord(body)) return invalidWrite();
  try {
    const response = await save(body);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return dataErrorResponse(error);
  }
}
