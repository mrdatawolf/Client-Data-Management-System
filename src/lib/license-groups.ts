import { parseQuantity } from "@/lib/license-quantity";
import type { License } from "@/types/data";

export interface ProductGroup {
  /** Unique across all vendors; safe for React keys and expanded-state sets */
  key: string;
  /** Trimmed product name; empty when the records have none */
  product: string;
  label: string;
  /** Every record for the product, with or without a license */
  licenses: License[];
  /** Records that have a license */
  licenseCount: number;
  /** Sum of recorded quantities; null when none is recorded */
  quantity: number | null;
}

export interface VendorGroup {
  key: string;
  /** Trimmed vendor name; empty when the records have none */
  vendor: string;
  label: string;
  products: ProductGroup[];
}

const SEARCH_FIELDS = [
  "Vendor", "Product", "License", "Quantity", "Note 1", "Note 2", "Note 3",
] as const;

const text = (value: unknown): string => (value == null ? "" : String(value).trim());

// Vendor/product spelling is hand-entered, so "Adobe" and "adobe " are one group.
const normalize = (value: unknown): string => text(value).toLowerCase();

export const vendorKey = (vendor: unknown): string => JSON.stringify([normalize(vendor)]);

export const productKey = (vendor: unknown, product: unknown): string =>
  JSON.stringify([normalize(vendor), normalize(product)]);

/** Alphabetical, with the blank group last */
function compareNames(a: string, b: string): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
}

/** Group license records by vendor, then product, keeping only those matching `search`. */
export function groupLicenses(licenses: License[], search = ""): VendorGroup[] {
  const query = normalize(search);
  const vendors = new Map<string, { vendor: string; products: Map<string, ProductGroup> }>();

  for (const license of licenses) {
    if (query && !SEARCH_FIELDS.some((field) => normalize(license[field]).includes(query))) {
      continue;
    }

    const vKey = vendorKey(license.Vendor);
    let vendor = vendors.get(vKey);
    if (!vendor) {
      vendor = { vendor: text(license.Vendor), products: new Map() };
      vendors.set(vKey, vendor);
    }

    const pKey = productKey(license.Vendor, license.Product);
    let product = vendor.products.get(pKey);
    if (!product) {
      const name = text(license.Product);
      product = { key: pKey, product: name, label: name || "No product", licenses: [], licenseCount: 0, quantity: null };
      vendor.products.set(pKey, product);
    }
    product.licenses.push(license);
    if (text(license.License)) product.licenseCount += 1;
    const quantity = parseQuantity(license.Quantity);
    if (quantity) product.quantity = (product.quantity ?? 0) + quantity;
  }

  return [...vendors.entries()]
    .map(([key, { vendor, products }]) => {
      const sorted = [...products.values()].sort((a, b) => compareNames(a.product, b.product));
      return {
        key,
        vendor,
        label: vendor || "No vendor",
        products: sorted,
      };
    })
    .sort((a, b) => compareNames(a.vendor, b.vendor));
}
