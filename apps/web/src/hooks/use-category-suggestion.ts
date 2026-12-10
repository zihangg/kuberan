"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client";

export type SuggestionReason = "rule" | "history";

export interface SuggestCategoryRequest {
  description: string;
  type: "income" | "expense";
  account_id?: string;
  /** Cents. */
  amount?: number;
}

export interface SuggestCategoryResponse {
  category_id: string | null;
  category_name: string;
  reason: SuggestionReason;
}

export const categorySuggestionKeys = {
  all: ["category-suggestion"] as const,
  suggest: (req: SuggestCategoryRequest) =>
    [...categorySuggestionKeys.all, req] as const,
};

const DEBOUNCE_MS = 350;
const MIN_LENGTH = 2;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

interface Params {
  description: string;
  /** Anything but income/expense (transfers) never asks. */
  type: string;
  accountId?: string;
  amountCents?: number;
}

/**
 * Suggests a category for the description being typed: the user's rules
 * first, then the last category used for the same description.
 */
export function useCategorySuggestion({
  description,
  type,
  accountId,
  amountCents,
}: Params): { categoryId: string | null; reason: SuggestionReason | undefined } {
  const trimmed = useDebounced(description.trim(), DEBOUNCE_MS);
  const enabled =
    (type === "income" || type === "expense") && trimmed.length >= MIN_LENGTH;

  const request: SuggestCategoryRequest = {
    description: trimmed,
    type: type === "income" ? "income" : "expense",
    ...(accountId ? { account_id: accountId } : {}),
    ...(amountCents && amountCents > 0 ? { amount: amountCents } : {}),
  };

  const { data } = useQuery({
    queryKey: categorySuggestionKeys.suggest(request),
    queryFn: () =>
      apiClient.post<SuggestCategoryResponse>(
        "/api/v1/transactions/suggest-category",
        request
      ),
    enabled,
    staleTime: 60_000,
  });

  if (!enabled || !data?.category_id) {
    return { categoryId: null, reason: undefined };
  }
  return { categoryId: data.category_id, reason: data.reason || undefined };
}
