import type { License } from "@/types/data";

// Browser calls stay on CDMS. The data service credential never enters this module.
async function read(path: string, signal?: AbortSignal) {
  const response = await fetch("/api/data/" + path, { cache: "no-store", redirect: "error", signal });
  if (!response.ok) throw new Error("Unable to load records.");
  const result = await response.json();
  signal?.throwIfAborted();
  return result;
}

export type ClientOption = { value: string; label: string; group?: string };

export async function loadClients(signal?: AbortSignal): Promise<ClientOption[]> {
  const { clients } = await read("clients", signal);
  if (!Array.isArray(clients)) throw new Error("Invalid client list.");
  return clients;
}

export async function loadCompany(client: string) {
  const { company } = await read("companies?abbrv=" + encodeURIComponent(client));
  if (!company || !Number.isSafeInteger(company._apiId)) throw new Error("Invalid company.");
  return company;
}

function rows(data: unknown): any[] {
  if (!Array.isArray(data)) throw new Error("Invalid records.");
  return data;
}

export async function loadPhones(client: string, signal: AbortSignal) {
  const result = await read("phone-list?client=" + encodeURIComponent(client), signal);
  if (result.available === false) return { available: false, users: [], callQueues: [] };
  if (result.available !== true) throw new Error("Invalid phone list.");
  return { available: true, users: rows(result.users), callQueues: rows(result.callQueues) };
}

export async function loadLicenses(client: string, signal: AbortSignal): Promise<License[]> {
  return rows((await read("licenses?client=" + encodeURIComponent(client), signal)).data);
}

const datasets = {
  externalInfo: "external-info", coreInfra: "core", workstationsUsers: "workstations-users",
  managedInfo: "managed-info", guacamoleHosts: "guacamole", devices: "devices",
  containers: "containers", vms: "vms", daemons: "daemons", services: "services",
  domains: "domains", cameras: "cameras", emails: "emails", users: "users",
  workstations: "workstations", miscData: "misc", phoneNumbers: "phone-numbers", websites: "websites",
};

type DashboardRows = Record<keyof typeof datasets, any[]>;

async function loadRows(code: string, signal: AbortSignal) {
  const entries = await Promise.all(Object.entries(datasets).map(async ([key, route]) => {
    const path = route === "misc" ? "misc/" + code : route + "?client=" + code;
    const data = rows((await read(path, signal)).data);
    return [key, route === "misc" ? data.map((row, _rowIndex) => ({ ...row, _rowIndex })) : data];
  }));
  return Object.fromEntries(entries) as DashboardRows;
}

function adminRows(input: Record<string, unknown>) {
  return {
    adminEmails: rows(input.adminEmails),
    voipLogins: rows(input.voipLogins),
    acronisBackups: rows(input.acronisBackups),
    cloudflareAdmins: rows(input.cloudflareAdmins),
  };
}

export const emptyDashboard = {
  ...Object.fromEntries(Object.keys(datasets).map(key => [key, new Array<unknown>()])) as DashboardRows,
  adminCredentials: adminRows({ adminEmails: [], voipLogins: [], acronisBackups: [], cloudflareAdmins: [] }),
};

export async function loadDashboard(client: string, signal: AbortSignal) {
  const code = encodeURIComponent(client);
  const [data, admin] = await Promise.all([
    loadRows(code, signal),
    read("admin-credentials?client=" + code, signal),
  ]);
  return { ...data, adminCredentials: adminRows(admin) };
}

export async function postChange(route: "update" | "companies" | `misc/${string}`, body: object) {
  const failed = "Unable to save. Refresh before trying again.";
  let response: Response;
  let result;
  try {
    response = await fetch("/api/data/" + route, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", "X-BT-CSRF": "1" },
      body: JSON.stringify(body),
    });
    result = await response.json();
  } catch {
    throw new Error(failed);
  }
  if (response.ok && result?.success === true) return;
  if ([400, 409, 422].includes(response.status) && typeof result?.error === "string") {
    throw new Error(result.error);
  }
  throw new Error(failed);
}
