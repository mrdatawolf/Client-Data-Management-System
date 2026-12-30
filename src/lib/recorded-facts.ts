/** Summaries that report what is recorded without filling gaps. */

const text = (value: unknown): string => (value == null ? "" : String(value).trim());

/**
 * Location of a workstation, taken from its users: the shared location,
 * "Multiple" when they differ, or "-" when none is recorded.
 */
export function workstationLocation(users: { SubName?: unknown }[]): string {
  const locations = users.map((user) => text(user.SubName));
  if (new Set(locations.map((location) => location.toLowerCase())).size > 1) return "Multiple";
  return locations[0] || "-";
}

export interface MfaGroups<T> {
  enabledOrIgnored: T[];
  notEnabled: T[];
  notRecorded: T[];
  /** Share of all active accounts recorded as enabled or ignored */
  percent: number;
}

/** Group active email accounts by the recorded "MFA or Ignore" value. */
export function groupByMfa<T extends Record<string, any>>(emails: T[]): MfaGroups<T> {
  const active = emails.filter((email) => email.Active === undefined || text(email.Active) === "1");
  const withValue = (value: string) => active.filter((email) => text(email["MFA or Ignore"]) === value);
  const enabledOrIgnored = withValue("1");
  const notEnabled = withValue("0");
  return {
    enabledOrIgnored,
    notEnabled,
    notRecorded: active.filter((email) => !enabledOrIgnored.includes(email) && !notEnabled.includes(email)),
    percent: active.length ? Math.round((enabledOrIgnored.length / active.length) * 100) : 0,
  };
}
