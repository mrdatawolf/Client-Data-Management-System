/**
 * How many leading tabs fit in `available` px (TASK-011). Tabs that don't fit
 * go into a "More" menu, whose button then needs room of its own.
 */
export function countFittingTabs(
  widths: number[],
  moreWidth: number,
  gap: number,
  available: number,
): number {
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
  if (total <= available) return widths.length;

  let used = moreWidth;
  let count = 0;
  for (const width of widths) {
    used += width + gap;
    if (used > available) break;
    count++;
  }
  return count;
}
