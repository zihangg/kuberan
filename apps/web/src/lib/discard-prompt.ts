export type DiscardType = "expense" | "income" | "transfer";

/** The meaningful form fields compared to decide if closing needs a prompt. */
export interface QuickAddDraft {
  amount: string;
  description: string;
  categoryId: string;
  notes: string;
  owedBackEnabled: boolean;
  stagedFilesCount: number;
  toAccountId: string;
}

/** True when any meaningful field differs from the opening state. */
export function hasUnsavedChanges(current: QuickAddDraft, initial: QuickAddDraft): boolean {
  return (
    current.amount.trim() !== initial.amount.trim() ||
    current.description.trim() !== initial.description.trim() ||
    current.categoryId !== initial.categoryId ||
    current.notes.trim() !== initial.notes.trim() ||
    current.owedBackEnabled !== initial.owedBackEnabled ||
    current.stagedFilesCount !== initial.stagedFilesCount ||
    current.toAccountId !== initial.toAccountId
  );
}

/** Title and description for the discard confirmation. */
export function discardPrompt(input: {
  type: DiscardType;
  amountLabel?: string;
  description?: string;
}): { title: string; description: string } {
  const title = `Discard this ${input.type}?`;
  const parts = [input.amountLabel?.trim(), input.description?.trim()].filter(
    (p): p is string => !!p,
  );
  if (!input.amountLabel?.trim()) {
    return { title, description: "What you entered will not be saved." };
  }
  return { title, description: `${parts.join(" · ")} will not be saved.` };
}
