"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { countFittingTabs } from "@/lib/overflow-tabs";

export interface OverflowTab {
  id: string;
  /** Short label for the button row */
  label: string;
  /** Full name for the More menu */
  menuLabel: string;
  title?: string;
  disabled?: boolean;
  accent?: boolean;
}

const GAP_PX = 4; // matches gap-1

const BASE_CLASS =
  "shrink-0 whitespace-nowrap px-2 py-1 border rounded-md cursor-pointer text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50";
const DEFAULT_CLASS =
  "border-gray-500 dark:border-gray-500 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 enabled:hover:bg-gray-100 dark:enabled:hover:bg-gray-600";
const ACCENT_CLASS =
  "border-purple-500 dark:border-purple-500 bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 enabled:hover:bg-purple-100 dark:enabled:hover:bg-purple-900/50";

const tabClass = (tab: OverflowTab) => `${BASE_CLASS} ${tab.accent ? ACCENT_CLASS : DEFAULT_CLASS}`;

interface OverflowTabsProps {
  /** In display order; the last ones move into the More menu first */
  tabs: OverflowTab[];
  onSelect: (id: string) => void;
}

export function OverflowTabs({ tabs, onSelect }: OverflowTabsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const [visibleCount, setVisibleCount] = useState(tabs.length);
  const [menuOpen, setMenuOpen] = useState(false);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const update = () => {
      // The hidden row holds every tab, then the More button
      const widths = Array.from(measure.children, (el) => el.getBoundingClientRect().width);
      const moreWidth = widths.pop() ?? 0;
      const count = countFittingTabs(widths, moreWidth, GAP_PX, container.getBoundingClientRect().width);
      setVisibleCount(count);
      if (count === widths.length) setMenuOpen(false);
    };

    // Fires on observe, on resize, and when a label or font changes a width
    const observer = new ResizeObserver(update);
    observer.observe(container);
    observer.observe(measure);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      moreRef.current?.focus();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  const overflowTabs = tabs.slice(visibleCount);

  // w-0 stops the visible tabs from propping the row open, so it can shrink
  return (
    <div ref={containerRef} className="relative flex-1 w-0 min-w-[64px] flex gap-1">
      <div aria-hidden="true" className="absolute inset-0 overflow-hidden invisible pointer-events-none">
        <div ref={measureRef} className="flex gap-1 w-max">
          {tabs.map((tab) => (
            <span key={tab.id} className={tabClass(tab)}>{tab.label}</span>
          ))}
          <span className={`${BASE_CLASS} ${DEFAULT_CLASS}`}>More ▾</span>
        </div>
      </div>

      {tabs.slice(0, visibleCount).map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelect(tab.id)}
          disabled={tab.disabled}
          title={tab.title ?? tab.menuLabel}
          className={tabClass(tab)}
        >
          {tab.label}
        </button>
      ))}

      {overflowTabs.length > 0 && (
        <div className="relative shrink-0">
          <button
            ref={moreRef}
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className={`${BASE_CLASS} ${DEFAULT_CLASS}`}
          >
            More ▾
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md shadow-lg z-50 py-1">
                {overflowTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    disabled={tab.disabled}
                    title={tab.title}
                    onClick={() => {
                      setMenuOpen(false);
                      onSelect(tab.id);
                    }}
                    className="w-full text-left px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 enabled:hover:bg-gray-100 dark:enabled:hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {tab.menuLabel}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
