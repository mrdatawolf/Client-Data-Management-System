/** Fetch JSON for display. Any failure throws with a reason that can be shown. */
export async function loadJson(url: string): Promise<any> {
  const response = await fetch(url, { cache: "no-store" });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) {
    throw new Error(result?.detail || result?.error || `HTTP ${response.status}`);
  }
  return result;
}
