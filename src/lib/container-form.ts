/** Rules for saving a container from the add/edit form (TASK-015). */

const FIELDS = ["Name", "Host", "IP", "Port", "Daemon", "Grouping", "Startup Notes"];

const text = (value: unknown): string => (value == null ? "" : String(value).trim());

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error("Port must be a whole number from 1 to 65535, or blank");
  }
  return port;
}

/**
 * The fields to save: those that differ from `saved`, or every filled field for
 * a new container. Cleared fields become null. Throws with a message for the user.
 */
export function containerChanges(
  form: Record<string, unknown>,
  saved: Record<string, unknown> = {},
): Record<string, string | number | null> {
  if (!text(form.Name)) throw new Error("Name is required");
  const changes: Record<string, string | number | null> = {};
  for (const field of FIELDS) {
    const value = text(form[field]);
    if (value === text(saved[field])) continue;
    changes[field] = !value ? null : field === "Port" ? parsePort(value) : value;
  }
  return changes;
}
