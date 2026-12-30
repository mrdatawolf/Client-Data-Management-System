/** Rules for the values a license record may be saved with. */

/** A whole number of 1 or more, null when blank, or undefined when invalid */
export function parseQuantity(value: unknown): number | null | undefined {
  const text = value == null ? "" : String(value).trim();
  if (!text) return null;
  const number = Number(text);
  return /^\d+$/.test(text) && Number.isSafeInteger(number) && number >= 1 ? number : undefined;
}

/**
 * Check and tidy values before they are saved. Works for a whole new record or
 * a single edited field. Throws with a message for the user when a value is invalid.
 */
export function prepareLicense(values: Record<string, unknown>): Record<string, unknown> {
  const result = { ...values };
  if ("Product" in result) {
    result.Product = String(result.Product ?? "").trim();
    if (!result.Product) throw new Error("Product is required");
  }
  if ("Quantity" in result) {
    const quantity = parseQuantity(result.Quantity);
    if (quantity === undefined) throw new Error("Quantity must be a whole number of 1 or more, or blank");
    result.Quantity = quantity;
  }
  if ("License" in result && !String(result.License ?? "").trim()) result.License = null;
  return result;
}
