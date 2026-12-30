import "server-only";
import { DEFAULT_JWT_SECRET } from "../auth/jwt";
import { NextResponse } from "next/server";

// Keep this boundary aligned with CONTRACT-006. Tests compare it with DATASETS.
export const readableTables = [
  "acronis_backups", "admin_emails", "admin_voip_logins", "cameras_external",
  "cloudflare_admins", "companies", "containers", "core", "daemons", "devices",
  "domains", "emails", "external_info", "guacamole_hosts", "licenses", "managed_info",
  "misc_rows", "phone_numbers", "services", "users", "vms", "websites", "workstations",
] as const;

export interface SilverRow extends Record<string, unknown> {
  id: number;
  created_at?: string;
  updated_at?: string;
}

interface SilverListResponse {
  table: string;
  columns: string[];
  total: number;
  rows: SilverRow[];
  limit: number;
  offset: number;
}

export class DataApiError extends Error {
  constructor(message = "Data service unavailable", public readonly status?: number) {
    super(message);
    this.name = "DataApiError";
  }
}

export function dataErrorResponse(error: unknown) {
  const unavailable = error instanceof DataApiError;
  return NextResponse.json(
    { error: unavailable ? "Data service unavailable" : "Data request failed" },
    { status: unavailable ? 503 : 500, headers: { "Cache-Control": "no-store" } },
  );
}

function canonicalOrigin(value: string | undefined) {
  return !!value && /^https?:\/\//.test(value) && URL.canParse(value) && new URL(value).origin === value;
}

export function validateDataApiConfig(env: NodeJS.ProcessEnv = process.env) {
  const base = env.DATA_API_BASE_URL;
  const token = env.DATA_API_TOKEN;
  const unsafeFallback = env.FALLBACK_ADMIN_USERNAME && env.FALLBACK_ADMIN_PASSWORD
    && (!env.JWT_SECRET?.trim() || env.JWT_SECRET === DEFAULT_JWT_SECRET);
  if (!base || !/^https:\/\/127\.0\.0\.1(?::[1-9]\d{0,4})?$/.test(base) || !canonicalOrigin(base)
      || !token || !/^[a-f0-9]{64}$/.test(token) || !canonicalOrigin(env.CDMS_ORIGIN)
      || env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
      || token === env.JWT_SECRET || token === env.FALLBACK_ADMIN_PASSWORD
      || (env.NODE_ENV === "production" && (env.DISABLE_AUTH === "true" || unsafeFallback))) {
    throw new DataApiError("Invalid CDMS service configuration. Check origin, API URL, credential and authentication settings.");
  }
  return { base, token };
}

function positiveInt(value: string | undefined, fallback: number) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n <= 2_147_483_647 ? n : fallback;
}

async function requestJson<T>(
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  body?: Record<string, unknown>,
): Promise<T> {
  const { base, token } = validateDataApiConfig();
  const signal = AbortSignal.timeout(positiveInt(process.env.DATA_API_TIMEOUT_MS, 10_000));
  try {
    const response = await fetch(base + path, {
      method, cache: "no-store", redirect: "error", credentials: "omit", signal,
      headers: {
        Accept: "application/json",
        ...(path === "/health" ? {} : { Authorization: "Bearer " + token }),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new DataApiError("Data service unavailable", response.status);
    }
    return await response.json() as T;
  } catch (error) {
    if (error instanceof DataApiError) throw error;
    // Network and parser errors can include URLs or response contents.
    throw new DataApiError(signal.aborted ? "Data service timed out" : "Data service unavailable");
  }
}

function tablePath(table: string) {
  if (!readableTables.some(name => name === table)) throw new DataApiError();
  return "/api/data/" + table;
}

function validRow(row: SilverRow) {
  return Number.isSafeInteger(row?.id) && row.id > 0;
}

async function readPage(table: string, limit: number, offset: number, client?: string) {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (client) query.set("client", client);
  const page = await requestJson<SilverListResponse>(tablePath(table) + "?" + query);
  if (page?.table !== table || page.offset !== offset || page.limit !== limit
      || !Array.isArray(page.columns) || !Number.isSafeInteger(page.total) || page.total < 0
      || !Array.isArray(page.rows) || !page.rows.every(validRow)
      || page.rows.length !== Math.min(limit, Math.max(0, page.total - offset))) {
    throw new DataApiError();
  }
  return page;
}

export async function listSilverRows(table: string, options: { client?: string } = {}): Promise<SilverRow[]> {
  const limit = Math.min(positiveInt(process.env.DATA_API_PAGE_SIZE, 1000), 1000);
  const rows: SilverRow[] = [];
  let total = Infinity;
  while (rows.length < total) {
    const page = await readPage(table, limit, rows.length, options.client);
    rows.push(...page.rows);
    total = page.total;
  }
  return rows;
}

export async function checkDataApiHealth(): Promise<boolean> {
  const health = await requestJson<{ ok?: boolean }>("/health");
  if (health?.ok !== true) return false;
  // A live listener may still reject the CDMS credential. Never return probe data.
  await readPage("companies", 1, 0);
  return true;
}

export function fetchPhoneList(client: string) {
  return requestJson<unknown>("/api/data/phone-list?" + new URLSearchParams({ client }));
}

async function mutate(table: string, method: "POST" | "PATCH" | "DELETE", id?: number, values?: Record<string, unknown>) {
  if (method !== "POST" && (!Number.isSafeInteger(id) || !id || id < 1)) throw new DataApiError();
  const path = tablePath(table) + (id === undefined ? "" : "/" + id);
  const result = await requestJson<{ row: SilverRow }>(path, method, values);
  if (!validRow(result?.row) || (id !== undefined && result.row.id !== id)) throw new DataApiError();
  return result.row;
}

export const createSilverRow = (table: string, values: Record<string, unknown>) =>
  mutate(table, "POST", undefined, values);
export const updateSilverRow = (table: string, id: number, values: Record<string, unknown>) =>
  mutate(table, "PATCH", id, values);
export const archiveSilverRow = (table: string, id: number) => mutate(table, "DELETE", id);
