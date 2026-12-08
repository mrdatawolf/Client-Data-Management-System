/**
 * TASK-008: Build a Guacamole 1.6.0 batch-import file (JSON array of
 * connections) from a client's `core` and `workstations` rows.
 *
 * Format: https://guacamole.apache.org/doc/1.6.0/gug/batch-import.html
 *
 * Pure and framework-free so it can run in the browser and in unit tests.
 */

export type GuacamoleProtocol = "rdp" | "vnc" | "ssh";

export interface GuacamoleImportConnection {
  name: string;
  protocol: GuacamoleProtocol;
  group: string;
  parameters: Record<string, string>;
}

type Row = Record<string, unknown>;

export const GUACAMOLE_ROOT_GROUP = "ROOT";
export const GUACAMOLE_WORKSTATIONS_GROUP = "ROOT/Workstations";

const PORTS: Record<GuacamoleProtocol, string> = { rdp: "3389", vnc: "5900", ssh: "22" };

const CORE_PROTOCOLS: ReadonlyArray<{ flag: string; protocol: GuacamoleProtocol; label: string }> = [
  { flag: "RDP?", protocol: "rdp", label: "RDP" },
  { flag: "VNC?", protocol: "vnc", label: "VNC" },
  { flag: "SSH?", protocol: "ssh", label: "SSH" },
];

const WORKSTATION_PROTOCOLS: ReadonlyArray<{ protocol: GuacamoleProtocol; label: string }> = [
  { protocol: "rdp", label: "RDP" },
  { protocol: "vnc", label: "VNC" },
];

function isOne(value: unknown): boolean {
  return value === 1 || value === "1";
}

/** Same rule as `filterOutInactive` in silver-datasets. */
function isActive(row: Row): boolean {
  return !isOne(row.Inactive) && !isOne(row["Is Inactive"]);
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function buildParameters(
  protocol: GuacamoleProtocol,
  hostname: string,
  username?: string,
  password?: string,
): Record<string, string> {
  const parameters: Record<string, string> = { hostname, port: PORTS[protocol] };
  if (username) parameters.username = username;
  if (password) parameters.password = password;
  if (protocol === "rdp") {
    parameters["ignore-cert"] = "true";
    parameters.security = "any";
  }
  return parameters;
}

/** Appends " #2", " #3", … to repeated names within the same group. */
function dedupeNames(connections: GuacamoleImportConnection[]): GuacamoleImportConnection[] {
  const used = new Set<string>();
  const key = (group: string, name: string) => `${group}\u0000${name.toLowerCase()}`;
  return connections.map((connection) => {
    let name = connection.name;
    for (let n = 2; used.has(key(connection.group, name)); n++) {
      name = `${connection.name} #${n}`;
    }
    used.add(key(connection.group, name));
    return name === connection.name ? connection : { ...connection, name };
  });
}

export function buildGuacamoleImport(
  coreRows: ReadonlyArray<Row>,
  workstationRows: ReadonlyArray<Row>,
): GuacamoleImportConnection[] {
  const connections: GuacamoleImportConnection[] = [];

  for (const row of coreRows) {
    if (!isActive(row)) continue;
    const hostname = text(row["IP address"]);
    if (!hostname) continue;
    const baseName = text(row.Name) || hostname;
    const username = text(row.Login);
    const password = row.Password === null || row.Password === undefined ? "" : String(row.Password);
    for (const { flag, protocol, label } of CORE_PROTOCOLS) {
      if (!isOne(row[flag])) continue;
      connections.push({
        name: `${baseName} (${label})`,
        protocol,
        group: GUACAMOLE_ROOT_GROUP,
        parameters: buildParameters(protocol, hostname, username, password.trim() ? password : ""),
      });
    }
  }

  for (const row of workstationRows) {
    if (!isActive(row)) continue;
    const hostname = text(row["IP Address"]);
    if (!hostname) continue;
    const baseName = text(row["Computer Name"]) || hostname;
    for (const { protocol, label } of WORKSTATION_PROTOCOLS) {
      connections.push({
        name: `${baseName} (${label})`,
        protocol,
        group: GUACAMOLE_WORKSTATIONS_GROUP,
        parameters: buildParameters(protocol, hostname),
      });
    }
  }

  return dedupeNames(connections);
}

export function guacamoleImportFileName(clientAbbreviation: string): string {
  return `${clientAbbreviation}-guacamole-import.json`;
}
