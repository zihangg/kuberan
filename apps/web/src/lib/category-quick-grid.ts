/** Pure logic behind the quick-add category grid. */

export const QUICK_GRID_SLOTS = 7;

interface QuickGridInput {
  /** Recently used category ids of this type, most recent first. */
  recentIds: string[];
  /** Every selectable category of this type, sorted by name. */
  categories: ReadonlyArray<{ id: string }>;
  slots?: number;
  /** The current selection (may be a suggestion or a search pick). */
  selectedId?: string | null;
  suggestedId?: string | null;
  /** A category the user picked from search; keeps its slot until replaced. */
  pinnedId?: string | null;
}

/**
 * The ordered ids of the grid tiles: recents first (only ids that exist),
 * topped up alphabetically. A selected, pinned or suggested category that is
 * not among them takes the last slot without reordering the rest.
 */
export function quickGridIds({
  recentIds,
  categories,
  slots = QUICK_GRID_SLOTS,
  selectedId,
  suggestedId,
  pinnedId,
}: QuickGridInput): string[] {
  const exists = new Set(categories.map((c) => c.id));
  const base: string[] = [];
  const add = (id: string) => {
    if (base.length < slots && exists.has(id) && !base.includes(id)) base.push(id);
  };
  recentIds.forEach(add);
  categories.forEach((c) => add(c.id));

  const extra = [selectedId, pinnedId, suggestedId].find(
    (id): id is string => !!id && exists.has(id) && !base.includes(id)
  );
  if (extra && slots > 0) {
    if (base.length >= slots) base[slots - 1] = extra;
    else base.push(extra);
  }
  return base;
}

/** Who owns the category value: the suggestion until the user touches it. */
export interface CategoryChoice {
  value: string;
  /** The user picked (or cleared) a tile; suggestions no longer apply. */
  touched: boolean;
  /** The current value came from a suggestion. */
  fromSuggestion: boolean;
}

export const INITIAL_CATEGORY_CHOICE: CategoryChoice = {
  value: "",
  touched: false,
  fromSuggestion: false,
};

export type CategoryChoiceAction =
  | { type: "suggest"; categoryId: string | null }
  | { type: "pick"; categoryId: string }
  | { type: "reset" };

export function categoryChoiceReducer(
  state: CategoryChoice,
  action: CategoryChoiceAction
): CategoryChoice {
  switch (action.type) {
    case "pick":
      // "" is the user clearing the selection; it still counts as a choice.
      return { value: action.categoryId, touched: true, fromSuggestion: false };
    case "suggest":
      if (state.touched) return state;
      if (action.categoryId) {
        return { value: action.categoryId, touched: false, fromSuggestion: true };
      }
      // The suggestion went away (description cleared or changed): drop the
      // pre-selection, but only if it was ours.
      return state.fromSuggestion ? INITIAL_CATEGORY_CHOICE : state;
    case "reset":
      return INITIAL_CATEGORY_CHOICE;
  }
}

/** The tile click rule: tapping the selected tile clears it. */
export function nextCategoryOnTap(current: string, tapped: string): string {
  return current === tapped ? "" : tapped;
}
