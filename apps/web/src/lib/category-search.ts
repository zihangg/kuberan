/**
 * Rows for the full category list behind "Search all": parents with their
 * children under them while browsing, and a ranked flat list while searching.
 */

export interface SearchableCategory {
  id: string;
  name: string;
  parent_id?: string | null;
  children?: SearchableCategory[];
}

export interface CategoryRow<C extends SearchableCategory> {
  category: C;
  /** The parent's name, for a child category. */
  parentName: string | null;
  /** 1 for a child listed under its parent while browsing. */
  depth: 0 | 1;
}

/** Lower case, accents dropped, spaces collapsed: "Café " matches "cafe". */
export function normalizeQuery(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name);

export function categoryRows<C extends SearchableCategory>(
  categories: C[],
  query = "",
): CategoryRow<C>[] {
  // Index every category once, children included, and remember each
  // child's parent whether the API nested it or listed it flat.
  const all = new Map<string, C>();
  const parentOf = new Map<string, string>();
  for (const c of categories) {
    if (!all.has(c.id)) all.set(c.id, c);
    for (const child of (c.children ?? []) as C[]) {
      if (!all.has(child.id)) all.set(child.id, child);
      parentOf.set(child.id, c.id);
    }
  }
  for (const c of all.values()) {
    if (c.parent_id && !parentOf.has(c.id)) parentOf.set(c.id, c.parent_id);
  }
  const parentName = (id: string) => {
    const p = parentOf.get(id);
    return (p && all.get(p)?.name) || null;
  };

  const needle = normalizeQuery(query);
  if (!needle) {
    const kids = new Map<string, C[]>();
    const tops: C[] = [];
    for (const c of all.values()) {
      const p = parentOf.get(c.id);
      if (p && all.has(p)) kids.set(p, [...(kids.get(p) ?? []), c]);
      else tops.push(c);
    }
    return tops
      .sort(byName)
      .flatMap((top) => [
        { category: top, parentName: null, depth: 0 as const },
        ...(kids.get(top.id) ?? [])
          .sort(byName)
          .map((c) => ({
            category: c,
            parentName: top.name,
            depth: 1 as const,
          })),
      ]);
  }

  // 0: name starts with the query, 1: a word in it does, 2: it contains
  // it, 3: only the parent's name matches, 4: the letters appear in order
  // ("hlth" finds Health), for typos and shorthand of three letters or more.
  const letters = needle.replace(/ /g, "");
  const rank = (c: C): number | null => {
    const name = normalizeQuery(c.name);
    if (name.startsWith(needle)) return 0;
    if (name.split(" ").some((w) => w.startsWith(needle))) return 1;
    if (name.includes(needle)) return 2;
    const p = parentName(c.id);
    if (p && normalizeQuery(p).includes(needle)) return 3;
    if (letters.length >= 3 && inOrder(letters, name.replace(/ /g, ""))) return 4;
    return null;
  };
  return [...all.values()]
    .map((c) => ({ c, r: rank(c) }))
    .filter((x): x is { c: C; r: number } => x.r !== null)
    .sort((a, b) => a.r - b.r || byName(a.c, b.c))
    .map(({ c }) => ({
      category: c,
      parentName: parentName(c.id),
      depth: 0 as const,
    }));
}

/** True when every letter of `needle` appears in `hay`, in order. */
function inOrder(needle: string, hay: string): boolean {
  let i = 0;
  for (const ch of hay) if (ch === needle[i] && ++i === needle.length) return true;
  return false;
}
