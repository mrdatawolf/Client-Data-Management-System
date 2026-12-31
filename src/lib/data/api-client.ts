import "server-only";

const DEFAULT_PAGE_SIZE = 1000;
const DEFAULT_TIMEOUT_MS = 10_000;

export interface SilverRow extends Record<string, unknown> {
  id: number;
  created_at?: string;
  updated_at?: string;
}

interface SilverMutationResponse {
  row: SilverRow;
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
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "DataApiError";
  }
}

/** Check the raw address before URL normalization can hide userinfo or a path. */
export function getDataApiOrigin(): string {
  const value = process.env.DATA_API_BASE_URL?.trim();
  if (!value) throw new DataApiError("DATA_API_BASE_URL is not configured");
  if (!/^https:\/\/127\.0\.0\.1(?::[1-9]\d{0,4})?\/?$/.test(value) || !URL.canParse(value)) {
    throw new DataApiError("DATA_API_BASE_URL must be an HTTPS origin on 127.0.0.1");
  }
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new DataApiError("TLS certificate verification is required. Check NODE_EXTRA_CA_CERTS");
  }
  return new URL(value).origin;
}

/**
 * Credential header for the data API (BTClientDataAPI CONTRACT-006). Throws
 * rather than calling without a token or over an unverified connection.
 * Messages must never include the token.
 */
function getAuthorization(): string {
  const token = process.env.DATA_API_TOKEN?.trim();
  if (!token) throw new DataApiError("DATA_API_TOKEN is not configured");
  if (!/^[0-9a-f]{64}$/.test(token)) {
    throw new DataApiError("DATA_API_TOKEN is invalid; expected 64 lowercase hexadecimal characters");
  }
  return `Bearer ${token}`;
}

function describeFailure(status: number, detail: string): string {
  if (status === 401) return "The data API rejected the CDMS sign-in (HTTP 401). Check DATA_API_TOKEN";
  if (status === 403) return "The data API does not allow CDMS to do this (HTTP 403)";
  return `Data API request failed with HTTP ${status}${detail ? `: ${detail}` : ""}`;
}

/** fetch reports only "fetch failed"; the useful part is the code of its cause. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause as { code?: string; message?: string } | undefined;
  const reason = cause?.code || cause?.message;
  return reason ? `${error.message} (${reason})` : error.message;
}

function getPositiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value || "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

async function requestJson<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; anonymous?: boolean } = {},
): Promise<T> {
  const baseUrl = getDataApiOrigin();
  const authorization = options.anonymous ? undefined : getAuthorization();
  const timeoutMs = getPositiveInteger(process.env.DATA_API_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method || "GET",
      cache: "no-store",
      // A redirect could carry the credential to another address
      redirect: "error",
      headers: {
        Accept: "application/json",
        ...(authorization ? { Authorization: authorization } : {}),
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = "";
      try {
        const payload = await response.json() as { error?: string; message?: string };
        detail = payload.error || payload.message || "";
      } catch {
        // Keep the status-only error when the upstream body is not JSON.
      }
      throw new DataApiError(
        describeFailure(response.status, detail),
        response.status,
      );
    }

    return await response.json() as T;
  } catch (error) {
    if (error instanceof DataApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new DataApiError(`Data API request timed out after ${timeoutMs}ms`);
    }
    throw new DataApiError(
      `Data API request failed: ${describeError(error)}`,
    );
  } finally {
    clearTimeout(timer);
  }
}

export function fetchPhoneList(client: string): Promise<unknown> {
  return requestJson("/api/data/phone-list?" + new URLSearchParams({ client }));
}

export async function listSilverRows(
  table: string,
  options: { client?: string } = {},
): Promise<SilverRow[]> {
  const pageSize = Math.min(
    getPositiveInteger(process.env.DATA_API_PAGE_SIZE, DEFAULT_PAGE_SIZE),
    1000,
  );
  const rows: SilverRow[] = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (offset < total) {
    const query = new URLSearchParams({
      limit: String(pageSize),
      offset: String(offset),
    });
    if (options.client) query.set("client", options.client);

    const page = await requestJson<SilverListResponse>(
      `/api/data/${encodeURIComponent(table)}?${query.toString()}`,
    );

    if (!Array.isArray(page.rows) || !Number.isFinite(page.total)) {
      throw new DataApiError(`Data API returned an invalid list response for ${table}`);
    }

    rows.push(...page.rows);
    total = page.total;
    if (page.rows.length === 0) break;
    offset += page.rows.length;
  }

  return rows;
}

/** /health answers without a credential, so a signed-in read is needed as well. */
export async function checkDataApiHealth(): Promise<boolean> {
  const response = await requestJson<{ ok?: boolean }>("/health", { anonymous: true });
  if (response.ok !== true) return false;
  const page = await requestJson<SilverListResponse>("/api/data/companies?limit=1");
  return Array.isArray(page.rows);
}

export async function createSilverRow(
  table: string,
  values: Record<string, unknown>,
): Promise<SilverRow> {
  const response = await requestJson<SilverMutationResponse>(`/api/data/${encodeURIComponent(table)}`, {
    method: "POST",
    body: values,
  });
  return response.row;
}

export async function updateSilverRow(
  table: string,
  id: number,
  values: Record<string, unknown>,
): Promise<SilverRow> {
  const response = await requestJson<SilverMutationResponse>(
    `/api/data/${encodeURIComponent(table)}/${encodeURIComponent(String(id))}`,
    { method: "PATCH", body: values },
  );
  return response.row;
}

export async function archiveSilverRow(table: string, id: number): Promise<SilverRow> {
  const response = await requestJson<SilverMutationResponse>(
    `/api/data/${encodeURIComponent(table)}/${encodeURIComponent(String(id))}`,
    { method: "DELETE" },
  );
  return response.row;
}
