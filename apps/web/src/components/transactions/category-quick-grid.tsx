"use client";

import { useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";

import { moveFocus } from "@/lib/roving-focus";
import { cn } from "@/lib/utils";
import { nextCategoryOnTap, quickGridIds } from "@/lib/category-quick-grid";
import { useIsMobile } from "@/hooks/use-mobile";
import { CategoryPicker, CategoryTile, flattenCategories } from "./category-picker";
import { CategorySheet } from "./category-sheet";
import type { Category } from "@/types/models";

interface CategoryQuickGridProps {
  /** Categories of the current type (parents may carry children). */
  categories: Category[];
  /** Recently used category ids of this type, most recent first. */
  recentIds: string[];
  /** Selected category id, or "". */
  value: string;
  onChange: (id: string) => void;
  /** Category currently suggested for the description. */
  suggestedId?: string | null;
  /** The description the suggestion came from, for the label. */
  suggestionSource?: string;
  disabled?: boolean;
  className?: string;
}

const LABEL_ID = "category-quick-grid-label";

const TILE =
  "flex min-h-16 flex-col items-center justify-start gap-1 rounded-lg border px-1 py-2 text-center transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** 7 quick category tiles plus "All categories", for the quick-add dialog. */
export function CategoryQuickGrid({
  categories,
  recentIds,
  value,
  onChange,
  suggestedId,
  suggestionSource,
  disabled,
  className,
}: CategoryQuickGridProps) {
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const flat = useMemo(
    () => flattenCategories(categories).sort((a, b) => a.name.localeCompare(b.name)),
    [categories]
  );
  const byId = useMemo(() => new Map(flat.map((c) => [c.id, c])), [flat]);
  const ids = quickGridIds({
    recentIds,
    categories: flat,
    selectedId: value || null,
    suggestedId,
    pinnedId,
  });
  const isMobile = useIsMobile();
  const gridRef = useRef<HTMLDivElement>(null);
  const pickFromList = (id: string) => {
    setPinnedId(id);
    onChange(id);
  };
  const searchTile = (
    <button
      type="button"
      disabled={disabled}
      aria-haspopup="dialog"
      className={cn(TILE, "bg-elevated text-muted-foreground hover:bg-accent")}
    >
      <span className="flex size-8 items-center justify-center">
        <Search className="size-4" aria-hidden />
      </span>
      <span className="text-[11px] leading-tight">All categories</span>
    </button>
  );
  const fromSuggestion = !!value && value === suggestedId && !!suggestionSource;

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span id={LABEL_ID} className="text-sm font-medium">
          Category
        </span>
        {fromSuggestion && (
          <span className="text-primary truncate text-xs">
            Suggested from “{suggestionSource}”
          </span>
        )}
      </div>
      <div
        ref={gridRef}
        role="radiogroup"
        aria-labelledby={LABEL_ID}
        onKeyDown={(e) => moveFocus(e, gridRef.current, 4)}
        className="grid grid-cols-4 gap-2"
      >
        {ids.map((id) => {
          const c = byId.get(id);
          if (!c) return null;
          const selected = value === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              // One tab stop: the selected tile, else the first.
              tabIndex={(value && ids.includes(value) ? selected : id === ids[0]) ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(nextCategoryOnTap(value, id))}
              className={cn(
                TILE,
                selected
                  ? "border-primary bg-primary/10"
                  : "bg-elevated hover:bg-accent"
              )}
            >
              <CategoryTile category={c} />
              <span
                lang="en"
                className="text-[11px] leading-tight break-words hyphens-auto"
              >
                {c.name}
              </span>
            </button>
          );
        })}
        {isMobile ? (
          <CategorySheet categories={categories} value={value} onSelect={pickFromList}>
            {searchTile}
          </CategorySheet>
        ) : (
          <CategoryPicker
            categories={categories}
            value={value}
            allowNone={false}
            onSelect={(id) => id && pickFromList(id)}
            align="end"
            modal
          >
            {searchTile}
          </CategoryPicker>
        )}
      </div>
    </div>
  );
}
