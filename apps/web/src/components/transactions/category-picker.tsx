"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";
import { categoryRows, normalizeQuery } from "@/lib/category-search";
import { UNCATEGORISED } from "@/lib/transaction-list";
import { CategoryIcon } from "@/components/categories/category-icon";
import { Tile } from "@/components/ui/tile";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Category } from "@/types/models";

/** Parents and their children as one flat, de-duplicated list. */
export function flattenCategories(categories: Category[]): Category[] {
  const seen = new Set<string>();
  const out: Category[] = [];
  const add = (c: Category) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    out.push(c);
  };
  for (const c of categories) {
    add(c);
    for (const child of c.children ?? []) add(child);
  }
  return out;
}

/** A category's colour tile (icon on a wash of its colour). */
export function CategoryTile({
  category,
  size = "sm",
}: {
  category: Pick<Category, "icon" | "name" | "color">;
  size?: "sm" | "md";
}) {
  return (
    <Tile size={size} color={category.color || undefined} tone="neutral">
      <CategoryIcon icon={category.icon} name={category.name} />
    </Tile>
  );
}

interface CategoryPickerProps {
  categories: Category[];
  /** Selected category id; empty or null for none. */
  value?: string | null;
  onSelect: (categoryId: string | null) => void;
  /** Offer a "No category" row. */
  allowNone?: boolean;
  /** Label of that row (a filter says "Any category"). */
  noneLabel?: string;
  /**
   * Filters only: also offer an "Uncategorised" row, which selects
   * `UNCATEGORISED` (the API's `category_id=none`).
   */
  allowUncategorised?: boolean;
  /** The trigger element (rendered `asChild`). */
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  /**
   * Inside a dialog, pass true: the popover is portalled out of the dialog,
   * whose scroll lock would otherwise swallow the wheel and touch scrolling
   * of the list. A modal popover takes the lock over while it is open.
   */
  modal?: boolean;
  className?: string;
}

/** Searchable category list in a popover, opened from any trigger. */
export function CategoryPicker({
  categories,
  value,
  onSelect,
  allowNone = true,
  noneLabel = "No category",
  allowUncategorised = false,
  children,
  open,
  onOpenChange,
  align = "start",
  modal = false,
  className,
}: CategoryPickerProps) {
  const [innerOpen, setInnerOpen] = useState(false);
  const isOpen = open ?? innerOpen;
  const setOpen = (next: boolean) => {
    setInnerOpen(next);
    onOpenChange?.(next);
  };
  const [query, setQuery] = useState("");
  const rows = useMemo(() => categoryRows(categories, query), [categories, query]);
  const needle = normalizeQuery(query);
  const searching = needle !== "";
  // The fixed rows show while browsing, or when the search names them.
  const showNone =
    allowNone &&
    (!searching ||
      normalizeQuery(allowUncategorised ? noneLabel : `${noneLabel} uncategorised`).includes(needle));
  const showUncategorised =
    allowUncategorised &&
    (!searching || "uncategorised uncategorized".includes(needle));
  const pick = (id: string | null) => {
    onSelect(id);
    setOpen(false);
    setQuery("");
  };

  return (
    <Popover
      open={isOpen}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      modal={modal}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className={cn("w-72 p-0", className)}>
        {/* One matcher on every screen: lib/category-search ranks, cmdk
            only renders the rows and drives the arrow keys. */}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Find a category"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList className="max-h-[min(22rem,var(--radix-popover-content-available-height))]">
            <CommandEmpty>No category matches “{query.trim()}”.</CommandEmpty>
            {showNone && (
              <CommandItem value="__none__" onSelect={() => pick(null)}>
                <span className="text-muted-foreground">{noneLabel}</span>
                {!value && <Check className="ml-auto size-4" />}
              </CommandItem>
            )}
            {showUncategorised && (
              <CommandItem value="__uncategorised__" onSelect={() => pick(UNCATEGORISED)}>
                <span>Uncategorised</span>
                {value === UNCATEGORISED && <Check className="ml-auto size-4" />}
              </CommandItem>
            )}
            {rows.map(({ category: c, parentName, depth }) => (
              <CommandItem
                key={c.id}
                value={c.id}
                onSelect={() => pick(c.id)}
                className={cn(depth === 1 && "pl-7")}
              >
                <CategoryTile category={c} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{c.name}</span>
                  {searching && parentName && (
                    <span className="text-muted-foreground truncate text-xs">
                      in {parentName}
                    </span>
                  )}
                </span>
                {value === c.id && <Check className="ml-auto size-4" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
