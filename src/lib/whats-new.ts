/** One changelog entry as "what's new" sees it: which patch, and which aircraft it touched. */
export type RecentChange = { key: string; version: string | null; touched: string[] };

/** The day in an entry's key, `<patch>|<date>` (`changelogKey`); days in ISO form sort as text. */
const dayOf = (key: string) => key.slice(key.lastIndexOf("|") + 1);

/** Whether `key` names an entry at least as recent as the last one seen, and another one. */
export const newerThanSeen = (key: string, seen: string) => key !== seen && dayOf(key) >= dayOf(seen);

/**
 * The entries newer than the last one this browser has seen, newest first.
 * Nothing for a first visit (nothing seen yet — a newcomer isn't "behind").
 * When the last one seen is no longer listed — dropped off the end, or taken
 * out by a correction — its day decides.
 */
export function unseenChanges(changes: readonly RecentChange[], seen: string | null): RecentChange[] {
  if (seen === null) return [];
  const index = changes.findIndex((change) => change.key === seen);
  return index === -1 ? changes.filter((change) => newerThanSeen(change.key, seen)) : changes.slice(0, index);
}

/** The favourites any of these entries changed, in the favourites' own order. */
export function favoritesTouched(changes: readonly RecentChange[], favorites: readonly string[]): string[] {
  const touched = new Set(changes.flatMap((change) => change.touched));
  return favorites.filter((id) => touched.has(id));
}
