"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, CornerDownLeft, Search, X } from "lucide-react";

import { categoryRows } from "@/lib/category-search";
import { moveFocus } from "@/lib/roving-focus";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { CategoryTile } from "./category-picker";
import type { Category } from "@/types/models";

interface CategorySheetProps {
  categories: Category[];
  /** Selected category id, or "". */
  value: string;
  onSelect: (id: string) => void;
  /** The trigger element (rendered `asChild`). */
  children: ReactNode;
}

/**
 * Every category in a bottom sheet, for phones: a browsable list (parents
 * with their children under them) with big rows, and a search field that
 * waits to be tapped instead of throwing up the keyboard over the list.
 */
export function CategorySheet({
  categories,
  value,
  onSelect,
  children,
}: CategorySheetProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rows = useMemo(
    () => categoryRows(categories, query),
    [categories, query],
  );
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Clearing keeps focus (and the phone keyboard) in the search field.
  const clearSearch = () => {
    setQuery("");
    searchRef.current?.focus();
  };
  const searching = query.trim() !== "";
  // One tab stop in the list: the choice when it is listed, else the top.
  const hasChecked = rows.some((r) => r.category.id === value);

  // Start with the current choice in view.
  useEffect(() => {
    if (!open || !value) return;
    const id = requestAnimationFrame(() => {
      listRef.current
        ?.querySelector<HTMLElement>('[aria-checked="true"]')
        ?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(id);
  }, [open, value]);

  function pick(id: string) {
    onSelect(id);
    setOpen(false);
    setQuery("");
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent
        side="bottom"
        // Same footprint as the quick-add sheet: it rides on the keyboard
        // and keeps one height, so the list does not jump while filtering.
        className="bottom-(--kb-inset) h-(--sheet-max-h) gap-0 rounded-t-2xl pb-(--sheet-safe-bottom)"
        // Focus the sheet, not the search field: on a phone a focused field
        // throws up the keyboard over the list people came to browse.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus({
            preventScroll: true,
          });
        }}
      >
        <SheetHeader className="pb-2">
          <SheetTitle>Category</SheetTitle>
          <SheetDescription className="sr-only">
            Choose a category, or search for one
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-2">
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                const first = rows[0];
                if (first) pick(first.category.id);
              }}
              enterKeyHint="go"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Search categories"
              aria-label="Search categories"
              aria-controls="category-sheet-list"
              className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full rounded-control border bg-background pr-10 pl-9 text-base outline-none focus-visible:ring-[3px] [&::-webkit-search-cancel-button]:hidden"
            />
            {searching && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={clearSearch}
                className="text-muted-foreground absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center"
              >
                <X className="size-4" aria-hidden />
              </button>
            )}
          </div>
        </div>
        <p role="status" className="sr-only">
          {!searching
            ? ""
            : rows.length === 0
              ? `No category matches “${query.trim()}”.`
              : rows.length === 1
                ? "1 category. Enter picks it."
                : `${rows.length} categories. Enter picks the first.`}
        </p>
        <div
          ref={listRef}
          id="category-sheet-list"
          role="radiogroup"
          aria-label="Categories"
          onKeyDown={(e) => moveFocus(e, listRef.current)}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2"
        >
          {rows.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
              <p className="text-muted-foreground text-sm">
                No category matches “{query.trim()}”.
              </p>
              <Button type="button" variant="outline" onClick={clearSearch}>
                Clear search
              </Button>
            </div>
          )}
          {rows.map(({ category, parentName, depth }, i) => {
            const checked = category.id === value;
            // While searching, Enter picks the first row: show which.
            const enterTarget = searching && i === 0;
            return (
              <button
                key={category.id}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={(hasChecked ? checked : i === 0) ? 0 : -1}
                onClick={() => pick(category.id)}
                className={cn(
                  "focus-visible:ring-ring/50 flex min-h-12 w-full items-center gap-3 rounded-control px-2 py-1.5 text-left outline-none focus-visible:ring-[3px]",
                  depth === 1 && "pl-8",
                  checked
                    ? "bg-primary/10"
                    : enterTarget
                      ? "bg-accent"
                      : "active:bg-accent"
                )}
              >
                <CategoryTile
                  category={category}
                  size={depth === 1 ? "sm" : "md"}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-base">{category.name}</span>
                  {searching && parentName && (
                    <span className="text-muted-foreground truncate text-sm">
                      in {parentName}
                    </span>
                  )}
                </span>
                {checked ? (
                  <Check className="text-primary size-5 shrink-0" aria-hidden />
                ) : (
                  enterTarget && (
                    <CornerDownLeft
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden
                    />
                  )
                )}
              </button>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
