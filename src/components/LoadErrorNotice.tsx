"use client";

import { createContext, useContext } from "react";

export interface LoadFailure {
  label: string;
  reason: string;
}

/** Data that failed to load, so an empty list is never mistaken for "none recorded". */
export const LoadFailuresContext = createContext<LoadFailure[]>([]);

export function LoadErrorNotice() {
  const failures = useContext(LoadFailuresContext);
  if (failures.length === 0) return null;
  const reasons = [...new Set(failures.map((failure) => failure.reason))];
  return (
    <div
      role="alert"
      className="shrink-0 mb-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-2 rounded text-sm"
    >
      <p className="m-0 font-semibold">
        Could not load: {failures.map((failure) => failure.label).join(", ")}. An empty list here may be wrong.
      </p>
      <p className="m-0 mt-1">{reasons.join(" ")}</p>
    </div>
  );
}
