"use client";

import { useMemo, useState } from "react";
import { DataTable } from "@/components/DataTable";
import { groupLicenses, productKey, vendorKey, type ProductGroup } from "@/lib/license-groups";
import { prepareLicense } from "@/lib/license-quantity";
import type { License } from "@/types/data";

// Vendor and Product are editable here so a misfiled record can be regrouped.
const LICENSE_COLUMNS = [
  { key: "License", label: "License", sortable: true },
  { key: "Quantity", label: "Quantity", sortable: true },
  { key: "Note 1", label: "Note 1", sortable: true },
  { key: "Note 2", label: "Note 2", sortable: true },
  { key: "Note 3", label: "Note 3", sortable: true },
  { key: "Vendor", label: "Vendor", sortable: true },
  { key: "Product", label: "Product", sortable: true },
];

const CONTROL_CLASS =
  "px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 cursor-pointer text-[0.8125rem] hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors";
const HEADER_CLASS =
  "flex-1 min-w-0 flex items-center gap-3 px-4 py-3 border-none bg-transparent text-left cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500";

const countLabel = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const productSummary = ({ quantity, licenseCount }: ProductGroup) =>
  [
    quantity !== null && `Qty ${quantity}`,
    licenseCount > 0 && countLabel(licenseCount, "license"),
  ].filter(Boolean).join(" · ");

function Chevron({ open }: { open: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 text-sm text-gray-600 dark:text-gray-400 transition-transform duration-200 ${open ? "rotate-90" : ""}`}
    >
      ▶
    </span>
  );
}

interface LicensesViewProps {
  /** Undefined until the first load for this client finishes */
  licenses: License[] | undefined;
  error?: string;
  onAdd: (vendor?: string, product?: string) => void;
  onCellEdit: (row: License, columnKey: string, newValue: unknown) => Promise<boolean>;
  onInactivate: (row: License) => Promise<boolean>;
}

export function LicensesView({ licenses, error, onAdd, onCellEdit, onInactivate }: LicensesViewProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Matches start open while searching. Tracking what was closed separately
  // leaves `expanded` untouched, so clearing the search restores it.
  const [closedInSearch, setClosedInSearch] = useState<Set<string>>(new Set());

  const [editError, setEditError] = useState<string | null>(null);

  const groups = useMemo(() => groupLicenses(licenses ?? [], searchTerm), [licenses, searchTerm]);
  const allKeys = groups.flatMap((vendor) => [vendor.key, ...vendor.products.map((p) => p.key)]);
  const searching = searchTerm.trim() !== "";

  const isOpen = (key: string) => (searching ? !closedInSearch.has(key) : expanded.has(key));

  const toggle = (key: string) => {
    const update = searching ? setClosedInSearch : setExpanded;
    update((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  const setAllOpen = (open: boolean) => {
    if (searching) setClosedInSearch(new Set(open ? [] : allKeys));
    else setExpanded(new Set(open ? allKeys : []));
  };

  const handleEdit = async (row: License, columnKey: string, enteredValue: unknown) => {
    let newValue: unknown;
    try {
      newValue = prepareLicense({ [columnKey]: enteredValue })[columnKey];
      setEditError(null);
    } catch (invalid) {
      setEditError(`${(invalid as Error).message}. The change was not saved.`);
      return false;
    }
    const saved = await onCellEdit(row, columnKey, newValue);
    if (saved && (columnKey === "Vendor" || columnKey === "Product")) {
      // Open the group the record moves to so it doesn't vanish from view.
      const vendor = columnKey === "Vendor" ? newValue : row.Vendor;
      const product = columnKey === "Product" ? newValue : row.Product;
      setExpanded((prev) => new Set(prev).add(vendorKey(vendor)).add(productKey(vendor, product)));
    }
    return saved;
  };

  if (error) {
    return (
      <div
        role="alert"
        className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-3 rounded text-sm"
      >
        <p className="font-semibold">Licenses could not be loaded.</p>
        <p className="mt-1">{error}</p>
      </div>
    );
  }

  if (!licenses) {
    return <p role="status" className="text-sm text-gray-500 dark:text-gray-400">Loading licenses...</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-4 items-center flex-wrap">
        <input
          type="text"
          aria-label="Search licenses"
          placeholder="Search vendors, products, licenses, quantities, or notes..."
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setClosedInSearch(new Set());
          }}
          className="flex-1 min-w-[250px] px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button type="button" onClick={() => setAllOpen(true)} className={CONTROL_CLASS}>Expand All</button>
        <button type="button" onClick={() => setAllOpen(false)} className={CONTROL_CLASS}>Collapse All</button>
        <button
          type="button"
          onClick={() => onAdd()}
          className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white border-none rounded-md text-sm font-medium cursor-pointer transition-colors"
        >
          + Add New
        </button>
      </div>

      {editError && (
        <p
          role="alert"
          className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-2 rounded text-sm"
        >
          {editError}
        </p>
      )}

      {groups.length === 0 && (
        <p className="p-12 text-center text-gray-400 dark:text-gray-500 italic">
          {searching ? `No products or licenses match "${searchTerm.trim()}"` : "No products or licenses recorded for this client"}
        </p>
      )}

      {groups.map((vendor) => {
        const vendorOpen = isOpen(vendor.key);
        return (
          <section
            key={vendor.key}
            className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden"
          >
            <h3 className="m-0 flex bg-gray-50 dark:bg-gray-900">
              <button type="button" aria-expanded={vendorOpen} onClick={() => toggle(vendor.key)} className={HEADER_CLASS}>
                <Chevron open={vendorOpen} />
                <span className="truncate font-semibold text-[0.9375rem] text-gray-900 dark:text-gray-100">{vendor.label}</span>
                <span className="ml-auto shrink-0 text-xs font-normal text-gray-500 dark:text-gray-400">{countLabel(vendor.products.length, "product")}</span>
              </button>
            </h3>

            {vendorOpen && (
              <div className="p-3 flex flex-col gap-2 border-t border-gray-200 dark:border-gray-700">
                {vendor.products.map((product) => {
                  const productOpen = isOpen(product.key);
                  return (
                    <div key={product.key} className="border border-gray-200 dark:border-gray-700 rounded-md overflow-hidden">
                      <div className="flex items-center bg-gray-50 dark:bg-gray-900">
                        <h4 className="m-0 flex flex-1 min-w-0">
                          <button type="button" aria-expanded={productOpen} onClick={() => toggle(product.key)} className={HEADER_CLASS}>
                            <Chevron open={productOpen} />
                            <span className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{product.label}</span>
                            <span className="ml-auto shrink-0 text-xs font-normal text-gray-500 dark:text-gray-400">{productSummary(product)}</span>
                          </button>
                        </h4>
                        <button
                          type="button"
                          onClick={() => onAdd(vendor.vendor, product.product)}
                          aria-label={`Add to ${vendor.label} ${product.label}`}
                          className="shrink-0 mx-3 px-3 py-1 text-xs bg-emerald-500 hover:bg-emerald-600 text-white border-none rounded cursor-pointer transition-colors"
                        >
                          + Add
                        </button>
                      </div>
                      {productOpen && (
                        <div className="p-3 border-t border-gray-200 dark:border-gray-700">
                          <DataTable
                            data={product.licenses}
                            columns={LICENSE_COLUMNS}
                            enableSearch={false}
                            enableFilters={false}
                            enableExport={false}
                            hidePagination={true}
                            defaultSort={{ key: "License", direction: "asc" }}
                            editable={true}
                            onCellEdit={handleEdit}
                            onInactivate={onInactivate}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
