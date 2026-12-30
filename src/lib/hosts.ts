/** Matching VMs, containers and daemons to the host recorded on them. */

export interface CoreHost {
  Name?: string;
  "IP address"?: string;
}

const normalize = (value: unknown): string => (value == null ? "" : String(value).trim().toLowerCase());

/** A recorded amount, or undefined when it is blank or not a number */
export function recordedNumber(value: unknown): number | undefined {
  if (value == null || String(value).trim() === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/** The Core item a recorded host refers to, by name (ignoring case) or IP address. */
export function findHost<T extends CoreHost>(coreInfra: T[], host: unknown): T | null {
  const wanted = normalize(host);
  if (!wanted) return null;
  return coreInfra.find((item) => normalize(item.Name) === wanted)
    ?? coreInfra.find((item) => normalize(item["IP address"]) === wanted)
    ?? null;
}

export interface HostGroup<H, V, C, D> {
  /** Unique; safe for React keys and expanded-state sets */
  key: string;
  /** The host as first recorded, or the unassigned heading */
  label: string;
  unassigned: boolean;
  hostInfo: H | null;
  vms: V[];
  containers: C[];
  daemons: D[];
  /** Totals of recorded VM values only */
  vmCores: number;
  vmRam: number;
}

interface Hosted {
  Host?: string;
}

/**
 * Group records under their recorded host. A host entered by name on one record
 * and by IP address on another is one group. Records with no host are unassigned:
 * a host is never inferred from an IP address, subnet or grouping.
 */
export function groupByHost<
  H extends CoreHost,
  V extends Hosted & { "Assigned cores"?: unknown; "Startup memory (GB)"?: unknown },
  C extends Hosted = Hosted,
  D extends Hosted = Hosted,
>(coreInfra: H[], vms: V[], containers: C[] = [], daemons: D[] = []): HostGroup<H, V, C, D>[] {
  const groups = new Map<string, HostGroup<H, V, C, D>>();

  const groupFor = (record: Hosted, unassignedLabel: string) => {
    const hostInfo = findHost(coreInfra, record.Host);
    const name = normalize(record.Host);
    const key = hostInfo
      ? `core:${coreInfra.indexOf(hostInfo)}`
      : name ? `host:${name}` : `unassigned:${unassignedLabel}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: name ? String(record.Host).trim() : unassignedLabel,
        unassigned: !name,
        hostInfo,
        vms: [], containers: [], daemons: [],
        vmCores: 0, vmRam: 0,
      };
      groups.set(key, group);
    }
    return group;
  };

  for (const vm of vms) {
    const group = groupFor(vm, "Unknown Host");
    group.vms.push(vm);
    group.vmCores += recordedNumber(vm["Assigned cores"]) ?? 0;
    group.vmRam += recordedNumber(vm["Startup memory (GB)"]) ?? 0;
  }
  for (const container of containers) groupFor(container, "Unassigned Containers").containers.push(container);
  for (const daemon of daemons) groupFor(daemon, "Unassigned Daemons").daemons.push(daemon);

  return [...groups.values()];
}
