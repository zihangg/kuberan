"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpDown, CircleAlert, PencilLine, Receipt, Split } from "lucide-react";
import { ApiClientError, apiClient, getFxAmountRequired, type FxAmountRequired } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAccounts } from "@/hooks/use-accounts";
import { useAuth } from "@/hooks/use-auth";
import { useBaseCurrency } from "@/hooks/use-profile";
import { useCreateSharedExpense } from "@/hooks/use-receivables";
import {
  MoneyOwedBackSection,
  initialOwedBackState,
  owedShareMode,
  visibleOwedRows,
  type OwedBackState,
} from "@/components/receivables/money-owed-back-section";
import { buildSharedCounterparties } from "@/lib/shared-expense";
import {
  useCreateTransaction,
  useCreateTransfer,
  useTransactions,
  transactionKeys,
} from "@/hooks/use-transactions";
import { recentCategoryIds } from "@/lib/transaction-list";
import { CategoryQuickGrid } from "@/components/transactions/category-quick-grid";
import { useCategorySuggestion } from "@/hooks/use-category-suggestion";
import {
  INITIAL_CATEGORY_CHOICE,
  QUICK_GRID_SLOTS,
  categoryChoiceReducer,
} from "@/lib/category-quick-grid";
import { Segmented } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/textarea";
import { useCategories } from "@/hooks/use-categories";
import {
  CrossCurrencyAmount,
  useCrossAmount,
} from "@/components/transactions/cross-currency-amount";
import { StagedAttachments } from "@/components/transactions/transaction-attachments";
import { attachmentKeys } from "@/hooks/use-attachments";
import type { AttachmentResponse } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AccountField } from "@/components/transactions/account-field";
import { DiscardConfirm } from "@/components/transactions/discard-confirm";
import {
  dismissQuickAddToast,
  showReceiptFailedToast,
  showSavedToast,
} from "@/components/transactions/quick-add-toast";
import { discardPrompt, hasUnsavedChanges, type QuickAddDraft } from "@/lib/discard-prompt";
import { getQuickAddMemory, openingPreset, rememberQuickAdd } from "@/lib/quick-add-memory";
import { dateFieldLabel } from "@/lib/date-field";
import { DateField } from "@/components/transactions/date-field";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney, toLocalDateString, toRFC3339 } from "@/lib/format";
import {
  contextLine,
  payFullBalance,
  saveButtonLabel,
  shortcutKeys,
} from "@/lib/quick-add";
import {
  resolveDefaultAccountId,
  takesPlainActivity,
} from "@/lib/default-account";
import { receivableErrorMessage } from "@/lib/receivable-format";
import type { TransactionType } from "@/types/models";

type DialogType = "expense" | "income" | "transfer";

const TYPE_OPTIONS: { value: DialogType; label: string }[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
];

/** Notes are capped at 2,000 characters by the API. */
const NOTES_MAX = 2000;

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === "SAME_ACCOUNT") {
      return "Cannot transfer to the same account";
    }
    const friendly = receivableErrorMessage(error.code);
    if (friendly) return friendly;
    if (error.code === "INSUFFICIENT_BALANCE") {
      return "Insufficient balance for this transfer";
    }
    return error.message;
  }
  return "An unexpected error occurred";
}

interface CreateTransactionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Pin the dialog to an account when opening from the account detail page.
   * Without it, the user's saved default account is preselected.
   */
  defaultAccountId?: string;
  /** Open on this type, e.g. "transfer" for "Pay card". */
  defaultType?: DialogType;
  /** Preselect the transfer's destination, e.g. the card being paid. */
  defaultToAccountId?: string;
}

export function CreateTransactionDialog({
  open,
  onOpenChange,
  defaultAccountId,
  defaultType,
  defaultToAccountId,
}: CreateTransactionDialogProps) {
  // Explicit picks; empty means "use the preselected account" (see below).
  const [accountId, setAccountId] = useState<string>("");
  const [type, setType] = useState<DialogType>("expense");
  const [amount, setAmount] = useState(0);
  // The category: a description-based suggestion until the user picks a tile.
  const [categoryChoice, dispatchCategory] = useReducer(
    categoryChoiceReducer,
    INITIAL_CATEGORY_CHOICE
  );
  const categoryId = categoryChoice.value;
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(toLocalDateString());
  const [error, setError] = useState("");
  // Save was pressed without an amount: show the error on the field itself.
  const [amountMissing, setAmountMissing] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [owed, setOwed] = useState<OwedBackState>(initialOwedBackState);
  const [notes, setNotes] = useState("");
  // The optional extras stay folded away until asked for.
  const [showNotes, setShowNotes] = useState(false);
  const [showReceipts, setShowReceipts] = useState(false);
  const [showSplit, setShowSplit] = useState(false);

  // Transfer-specific state
  const [fromAccountId, setFromAccountId] = useState<string>("");
  const [toAccountId, setToAccountId] = useState<string>("");

  // How the next opening was asked for: the toast's "Add another" keeps the
  // last account; anything else ("+", the header button, a shortcut) starts
  // from the default account. Both keep the last type and today's date.
  const openVia = useRef<"plus" | "addAnother">("plus");
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Apply the opening presets each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    const via = openVia.current;
    openVia.current = "plus";
    if (defaultType || defaultToAccountId || defaultAccountId) {
      // Opened for a purpose (an account page, "Pay card"): that wins.
      setDate(toLocalDateString());
      if (defaultType) setType(defaultType);
      if (defaultToAccountId) setToAccountId(defaultToAccountId);
      return;
    }
    const preset = openingPreset(getQuickAddMemory(), {
      via,
      today: toLocalDateString(),
    });
    setType(preset.type);
    setDate(preset.date);
    if (via === "addAnother") {
      if (preset.accountId) setAccountId(preset.accountId);
      if (preset.fromAccountId) setFromAccountId(preset.fromAccountId);
    }
  }, [open, defaultType, defaultToAccountId, defaultAccountId]);
  // Set when the API asked for the received amount although the cached
  // accounts looked like same-currency (stale data).
  const [fxRequired, setFxRequired] = useState<FxAmountRequired | null>(null);

  const queryClient = useQueryClient();
  const createTransaction = useCreateTransaction();
  const createTransfer = useCreateTransfer();
  const createShared = useCreateSharedExpense();
  const { defaultAccountId: savedDefaultAccountId, hideBalances } = useAuth();
  const baseCurrency = useBaseCurrency();
  const { data: accountsData } = useAccounts({ page_size: 100 });
  const { data: categoriesData } = useCategories({
    page_size: 100,
    type: type === "income" ? "income" : "expense",
  });

  const accounts = [...(accountsData?.data ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const categories = [...(categoriesData?.data ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  // Quick category chips: the latest ones used for this type, topped up
  // alphabetically so a new user still sees something to tap.
  const { data: recentData } = useTransactions(
    { page_size: 50, type: type === "income" ? "income" : "expense" },
    { enabled: open && type !== "transfer" }
  );
  const recentIds = recentCategoryIds(
    recentData?.data ?? [],
    type === "income" ? "income" : "expense",
    QUICK_GRID_SLOTS
  );
  // The account detail page pins its own account; everywhere else fall back to
  // the user's saved default so the common case needs no account selection.
  const preselectedAccountId =
    defaultAccountId ?? resolveDefaultAccountId(savedDefaultAccountId, accounts);
  const selectedAccountId = accountId || preselectedAccountId;
  const selectedFromAccountId = fromAccountId || preselectedAccountId;
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);
  const isTransfer = type === "transfer";
  const fromAccount = accounts.find((a) => a.id === selectedFromAccountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  // The currency the entered amount is in: the source account for a transfer,
  // else the chosen account.
  const amountCurrency = isTransfer
    ? (fromAccount?.currency ?? baseCurrency)
    : (selectedAccount?.currency ?? baseCurrency);
  const receivedCurrency = fxRequired?.currency || toAccount?.currency || "";
  const received = useCrossAmount(
    isTransfer ? amountCurrency : "",
    isTransfer ? receivedCurrency : "",
    amount
  );
  const suggestion = useCategorySuggestion({
    description,
    type,
    accountId: selectedAccountId || undefined,
    amountCents: amount,
  });
  useEffect(() => {
    dispatchCategory({ type: "suggest", categoryId: suggestion.categoryId });
  }, [suggestion.categoryId]);
  const sharedActive = type === "expense" && owed.enabled;
  const isSubmitting =
    createTransaction.isPending ||
    createTransfer.isPending ||
    createShared.isPending ||
    uploading;

  // For transfer: filter to accounts, exclude selected from-account for to-account
  const toAccounts = accounts.filter(
    (a) => a.is_active && takesPlainActivity(a) && a.id !== selectedFromAccountId
  );

  function resetForm() {
    received.reset();
    setAccountId("");
    setType("expense");
    setAmount(0);
    dispatchCategory({ type: "reset" });
    setDescription("");
    setDate(toLocalDateString());
    setError("");
    setAmountMissing(false);
    setFromAccountId("");
    setToAccountId("");
    setFxRequired(null);
    setStagedFiles([]);
    setOwed(initialOwedBackState());
    setNotes("");
    setShowNotes(false);
    setShowReceipts(false);
    setShowSplit(false);
  }

  // After "save and add another": keep the type, account(s) and date, clear
  // what belongs to the entry just saved, and go back to the amount.
  function resetForAnother() {
    received.reset();
    setShowSplit(false);
    setAmount(0);
    dispatchCategory({ type: "reset" });
    setDescription("");
    setNotes("");
    setError("");
    setAmountMissing(false);
    setToAccountId("");
    setFxRequired(null);
    setStagedFiles([]);
    setOwed(initialOwedBackState());
    requestAnimationFrame(() => document.getElementById("tx-amount")?.focus());
  }

  // What the user has entered, against an untouched form, for "Discard?".
  const draft: QuickAddDraft = {
    amount: amount > 0 ? String(amount) : "",
    description,
    categoryId: categoryChoice.touched ? categoryId : "",
    notes,
    owedBackEnabled: type === "expense" && owed.enabled,
    stagedFilesCount: stagedFiles.length,
    toAccountId: isTransfer && !defaultToAccountId ? toAccountId : "",
  };
  const EMPTY_DRAFT: QuickAddDraft = {
    amount: "",
    description: "",
    categoryId: "",
    notes: "",
    owedBackEnabled: false,
    stagedFilesCount: 0,
    toAccountId: "",
  };

  function closeNow() {
    setConfirmDiscard(false);
    resetForm();
    onOpenChange(false);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      onOpenChange(true);
      return;
    }
    if (isSubmitting) return;
    // Closing with something typed asks first; an untouched form just closes.
    if (hasUnsavedChanges(draft, EMPTY_DRAFT)) {
      setConfirmDiscard(true);
      return;
    }
    closeNow();
  }

  function handleTypeChange(newType: DialogType) {
    setType(newType);
    dispatchCategory({ type: "reset" });
    setFxRequired(null);
    received.reset();
    if (newType === "transfer") {
      setFromAccountId(selectedAccountId);
    } else if (type === "transfer" && !defaultAccountId) {
      // An account page pins its account; a detour through Transfer must not
      // quietly move the expense to whatever From was set to.
      setAccountId(selectedFromAccountId);
    }
  }

  function handleFromAccountChange(value: string) {
    setFromAccountId(value);
    setFxRequired(null);
    received.reset();
    if (toAccountId === value) {
      setToAccountId("");
    }
  }

  function handleSwap() {
    if (!toAccountId) return;
    const from = selectedFromAccountId;
    setFromAccountId(toAccountId);
    setToAccountId(from);
    setFxRequired(null);
    received.reset();
  }

  // "Pay full balance" when the destination is a card with something owed.
  const fullPayment =
    isTransfer && toAccount?.type === "credit_card"
      ? payFullBalance({
          cardBalance: toAccount.balance,
          cardCurrency: toAccount.currency,
          fromCurrency: amountCurrency,
          rate: received.rate ? Number(received.rate) : undefined,
        })
      : null;

  function handlePayFull() {
    if (!fullPayment) return;
    setAmount(fullPayment.amount);
    setAmountMissing(false);
    if (fullPayment.received !== undefined) received.setValue(fullPayment.received);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submit(false);
  }

  // The latest submit, for the keyboard shortcut that waits a tick first.
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });

  /** Saves the entry; with `addAnother` the dialog stays open for the next one. */
  async function submit(addAnother: boolean) {
    if (isSubmitting) return;
    setError("");
    dismissQuickAddToast();
    const what = isTransfer
      ? `Transfer to ${toAccount?.name ?? "account"}`
      : (categories.find((c) => c.id === categoryId)?.name ?? "No category");
    const savedMessage = `Saved ${formatMoney(amount, amountCurrency, hideBalances)} · ${what}`;
    const finish = (failedReceipts?: { failed: File[]; total: number; txId: string }) => {
      rememberQuickAdd({
        type,
        accountId: isTransfer ? undefined : selectedAccountId,
        fromAccountId: isTransfer ? selectedFromAccountId : undefined,
        toAccountId: isTransfer ? toAccountId : undefined,
        date,
        savedOn: toLocalDateString(),
      });
      if (failedReceipts) {
        const { failed, total, txId } = failedReceipts;
        showReceiptFailedToast({
          failed: failed.length,
          total,
          onRetry: () => void retryReceipts(txId, failed, total),
        });
      } else if (!addAnother) {
        showSavedToast({
          message: savedMessage,
          onAddAnother: () => {
            openVia.current = "addAnother";
            onOpenChange(true);
          },
        });
      } else {
        toast.success(savedMessage);
      }
      if (addAnother) resetForAnother();
      else closeNow();
    };
    const noteText = notes.trim() || undefined;

    if (amount <= 0) {
      setAmountMissing(true);
      document.getElementById("tx-amount")?.focus();
      return;
    }

    if (isTransfer) {
      if (!selectedFromAccountId) {
        setError("Please select a source account");
        return;
      }
      if (!toAccountId) {
        setError("Please select a destination account");
        return;
      }
      if (selectedFromAccountId === toAccountId) {
        setError("Cannot transfer to the same account");
        return;
      }

      if (received.needed && received.value <= 0) {
        setError(`Enter the amount received in ${receivedCurrency}`);
        return;
      }

      createTransfer.mutate(
        {
          from_account_id: selectedFromAccountId,
          to_account_id: toAccountId,
          amount,
          to_amount: received.needed ? received.value : undefined,
          description: description.trim() || undefined,
          date: date ? toRFC3339(date) : undefined,
          notes: noteText,
        },
        {
          onSuccess: () => {
            finish();
          },
          onError: (err) => {
            const need = getFxAmountRequired(err);
            if (need && need.field === "to_amount") {
              // Reveal the field (even if the accounts looked same-currency)
              // and offer the server's suggestion.
              setFxRequired(need);
              if (need.suggestedAmount) received.setValue(need.suggestedAmount);
              setError(
                `The accounts are in different currencies. Confirm the amount received in ${need.currency}.`
              );
              return;
            }
            setError(getErrorMessage(err));
          },
        }
      );
    } else {
      if (!selectedAccountId) {
        setError("Please select an account");
        return;
      }

      let created;
      try {
        if (sharedActive) {
          const shareMode = owedShareMode(owed);
          const built = buildSharedCounterparties({
            amount,
            currency: amountCurrency,
            mode: shareMode,
            rows: visibleOwedRows(owed),
          });
          if (!built.ok) {
            setError(built.error);
            return;
          }
          created = await createShared.mutateAsync({
            account_id: selectedAccountId,
            category_id:
              categoryId || undefined,
            amount,
            description: description.trim() || undefined,
            date: date ? toRFC3339(date) : undefined,
            notes: noteText,
            kind: owed.mode,
            mode: shareMode,
            counterparties: built.counterparties,
          });
        } else {
          created = await createTransaction.mutateAsync({
            account_id: selectedAccountId,
            type: type as TransactionType,
            amount,
            category_id:
              categoryId || undefined,
            description: description.trim() || undefined,
            date: date ? toRFC3339(date) : undefined,
            notes: noteText,
          });
        }
      } catch (err) {
        setError(getErrorMessage(err));
        return;
      }

      const total = stagedFiles.length;
      const failed = await uploadStagedReceipts(created.id, stagedFiles);
      // The transaction is saved either way; a failed file can be retried
      // from the toast or added again from the edit dialog.
      finish(failed.length > 0 ? { failed, total, txId: created.id } : undefined);
    }
  }

  // Two-step create: attachments can only be uploaded once the transaction
  // exists, so we upload the staged files sequentially after the create
  // mutation resolves. Individual failures don't block the rest — the
  // transaction itself is already saved. Returns the files that failed.
  async function uploadStagedReceipts(txId: string, files: File[]): Promise<File[]> {
    if (files.length === 0) return [];
    setUploading(true);
    const failures: File[] = [];
    for (const file of files) {
      const form = new FormData();
      form.append("file", file);
      try {
        await apiClient.upload<AttachmentResponse>(
          `/api/v1/transactions/${txId}/attachments`,
          form
        );
      } catch {
        failures.push(file);
      }
    }
    setUploading(false);
    // Refresh every cache the new receipts touch: the transaction's own
    // attachment list and detail (so the edit dialog opens fresh) plus the list
    // rows that carry the paperclip indicator.
    queryClient.invalidateQueries({ queryKey: attachmentKeys.list(txId) });
    queryClient.invalidateQueries({ queryKey: transactionKeys.detail(txId) });
    queryClient.invalidateQueries({ queryKey: transactionKeys.lists() });
    queryClient.invalidateQueries({ queryKey: transactionKeys.userLists() });
    return failures;
  }

  async function retryReceipts(txId: string, files: File[], total: number) {
    const stillFailed = await uploadStagedReceipts(txId, files);
    if (stillFailed.length > 0) {
      showReceiptFailedToast({
        failed: stillFailed.length,
        total,
        onRetry: () => void retryReceipts(txId, stillFailed, total),
      });
    } else {
      showSavedToast({
        message: `${total === 1 ? "Receipt" : "Receipts"} uploaded`,
        onAddAnother: () => {
          openVia.current = "plus";
          onOpenChange(true);
        },
      });
    }
  }

  const accountName = isTransfer ? undefined : selectedAccount?.name;
  const saveLabel = saveButtonLabel({
    type,
    amount,
    currency: amountCurrency,
    accountName,
    submitting: isSubmitting,
    masked: hideBalances,
  });
  const footerContext = contextLine({
    type,
    categoryName: categories.find((c) => c.id === categoryId)?.name,
    dateLabel: dateFieldLabel(date, toLocalDateString()),
    fromName: fromAccount?.name,
    toName: toAccount?.name,
  });
  const [keys, setKeys] = useState(() => shortcutKeys(""));
  useEffect(() => {
    setKeys(shortcutKeys(typeof navigator === "undefined" ? "" : navigator.platform));
  }, []);
  const prompt = discardPrompt({
    type,
    amountLabel: amount > 0 ? formatMoney(amount, amountCurrency, hideBalances) : undefined,
    description: description.trim() || undefined,
  });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        mobileFull
        // The sheet itself does not scroll here: the fields scroll in their
        // own body and the footer is a plain row below them, so Save never
        // covers a field and nothing is pulled out with negative margins.
        className="gap-0 overflow-hidden px-0 pb-0 sm:max-w-xl sm:px-0 sm:pb-0"
        onOpenAutoFocus={(e) => {
          // Amount first: land the cursor there, not on the close button.
          e.preventDefault();
          document.getElementById("tx-amount")?.focus();
        }}
      >
        <DialogHeader className="shrink-0 px-5 pb-4 sm:px-6">
          <DialogTitle>
            {isTransfer ? "Transfer funds" : "New transaction"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isTransfer
              ? "Move money between your accounts."
              : "Record an income or expense."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            // Cmd/Ctrl+Enter saves; adding Shift saves and starts another.
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              const another = e.shiftKey;
              // Let the focused field commit first (an amount like
              // "3*(4+1" only becomes 15.00 on commit), then save with the
              // state that commit produced.
              (document.activeElement as HTMLElement | null)?.blur();
              setTimeout(() => void submitRef.current(another), 0);
            }
          }}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="scrollbar-slim flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">
            <Segmented
              full
              aria-label="Transaction type"
              value={type}
              onValueChange={handleTypeChange}
              options={TYPE_OPTIONS.map((o) => ({
                ...o,
                disabled: isSubmitting,
              }))}
            />

            {/* Amount: first and largest */}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tx-amount">
                {isTransfer ? `Amount sent (${amountCurrency})` : "Amount"}
              </Label>
              <CurrencyInput
                id="tx-amount"
                value={amount}
                onChange={(cents) => {
                  setAmount(cents);
                  if (cents > 0) setAmountMissing(false);
                }}
                currency={amountCurrency}
                placeholder="0.00"
                disabled={isSubmitting}
                aria-invalid={amountMissing || undefined}
                aria-describedby={amountMissing ? "tx-amount-error" : undefined}
                className="font-figures h-16 pl-16 text-4xl font-medium tracking-tight md:text-4xl"
              />
              {amountMissing && (
                <p
                  id="tx-amount-error"
                  role="alert"
                  className="text-destructive flex items-center gap-1.5 text-[13px]"
                >
                  <CircleAlert className="size-3.5" aria-hidden />
                  Enter an amount above zero.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tx-description">
                Description
              </Label>
              <Input
                id="tx-description"
                placeholder={isTransfer ? "e.g. Card payment" : "What was it for? e.g. Lunch"}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isSubmitting}
                maxLength={500}
              />
            </div>

            {!isTransfer && (
              <CategoryQuickGrid
                categories={categories}
                recentIds={recentIds}
                value={categoryId}
                onChange={(id) => dispatchCategory({ type: "pick", categoryId: id })}
                suggestedId={suggestion.categoryId}
                suggestionSource={description.trim()}
                disabled={isSubmitting}
              />
            )}

            {/* From / To (transfer) */}
            {isTransfer && (
              <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <AccountField
                  id="tx-from-account"
                  label="From"
                  accounts={accounts}
                  value={selectedFromAccountId}
                  onChange={handleFromAccountChange}
                  baseCurrency={baseCurrency}
                  disabled={isSubmitting}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Swap From and To"
                  onClick={handleSwap}
                  disabled={isSubmitting || !toAccountId}
                  className="size-11 justify-self-end"
                >
                  <ArrowUpDown className="sm:rotate-90" />
                </Button>
                <AccountField
                  id="tx-to-account"
                  label="To"
                  accounts={toAccounts}
                  value={toAccountId}
                  onChange={(v) => {
                    setToAccountId(v);
                    setFxRequired(null);
                    received.reset();
                  }}
                  baseCurrency={baseCurrency}
                  exclude={[selectedFromAccountId]}
                  disabled={isSubmitting}
                />
              </div>
            )}

            {fullPayment && (
              <button
                type="button"
                onClick={handlePayFull}
                disabled={isSubmitting}
                className="focus-visible:ring-ring/50 bg-elevated hover:text-foreground text-muted-foreground inline-flex min-h-11 items-center self-start rounded-control border px-3 text-[13px] outline-none focus-visible:ring-[3px] disabled:opacity-50 sm:min-h-9"
              >
                Pay full balance ·{" "}
                {formatMoney(toAccount!.balance, toAccount!.currency, hideBalances)}
              </button>
            )}

            {/* Amount received (cross-currency transfer) */}
            {isTransfer && received.needed && (
              <CrossCurrencyAmount
                id="tx-to-amount"
                label={`${toAccount?.name ?? "Destination"} receives (${receivedCurrency})`}
                fromCurrency={amountCurrency}
                fromAmount={amount}
                toCurrency={receivedCurrency}
                value={received.value}
                onChange={received.setValue}
                rate={received.rate}
                disabled={isSubmitting}
              />
            )}

            {/* Account, date */}
            <div className="grid grid-cols-2 gap-3">
              {!isTransfer && !defaultAccountId && (
                <AccountField
                  id="tx-account"
                  label={type === "income" ? "Paid into" : "Paid from"}
                  accounts={accounts}
                  value={selectedAccountId}
                  onChange={setAccountId}
                  baseCurrency={baseCurrency}
                  disabled={isSubmitting}
                />
              )}
              <div className={cn(isTransfer || defaultAccountId ? "col-span-2" : "")}>
                <DateField id="tx-date" value={date} onChange={setDate} disabled={isSubmitting} />
              </div>
            </div>

            {/* Optional extras, folded away until asked for */}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {type === "expense" && (
                <ExtraToggle
                  icon={<Split />}
                  label="Owed back"
                  active={showSplit || owed.enabled}
                  onClick={() => {
                    const next = !(showSplit || owed.enabled);
                    setShowSplit(next);
                    setOwed({ ...owed, enabled: next });
                  }}
                />
              )}
              <ExtraToggle
                icon={<Receipt />}
                label={
                  stagedFiles.length > 0
                    ? `Receipts (${stagedFiles.length})`
                    : "Attach receipt"
                }
                active={showReceipts || stagedFiles.length > 0}
                onClick={() => setShowReceipts((v) => !v)}
                hidden={isTransfer}
              />
              <ExtraToggle
                icon={<PencilLine />}
                label="Add note"
                active={showNotes || notes !== ""}
                onClick={() => setShowNotes((v) => !v)}
              />
            </div>

            {(showNotes || notes !== "") && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tx-notes">Note</Label>
                <Textarea
                  id="tx-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={NOTES_MAX}
                  disabled={isSubmitting}
                  placeholder="Anything worth remembering"
                  className="min-h-[72px]"
                />
                {notes.length > NOTES_MAX - 200 && (
                  <span className="text-muted-foreground self-end text-xs">
                    {notes.length}/{NOTES_MAX}
                  </span>
                )}
              </div>
            )}

            {type === "expense" && (showSplit || owed.enabled) && (
              <MoneyOwedBackSection
                state={owed}
                onChange={(next) => {
                  setOwed(next);
                  if (!next.enabled) setShowSplit(false);
                }}
                amount={amount}
                currency={amountCurrency}
                disabled={isSubmitting}
              />
            )}

            {!isTransfer && (showReceipts || stagedFiles.length > 0) && (
              <StagedAttachments
                files={stagedFiles}
                onChange={setStagedFiles}
                disabled={isSubmitting}
              />
            )}

          </div>

          {/* Footer: Save is always in reach, above the keyboard. */}
          <div className="bg-elevated flex shrink-0 flex-col gap-2 border-t px-5 pt-3 pb-[calc(0.75rem+var(--sheet-safe-bottom))] sm:px-6 sm:pt-4 sm:pb-5">
            {error && (
              <div
                role="alert"
                className="bg-destructive/10 text-destructive rounded-md p-3 text-sm"
              >
                {error}
              </div>
            )}
            <p className="text-muted-foreground truncate text-center text-xs sm:hidden">
              {footerContext}
            </p>
            <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="link"
                  className="hidden sm:inline-flex"
                  disabled={isSubmitting}
                  onClick={() => void submit(true)}
                >
                  Save and add another
                </Button>
                <Button
                  type="submit"
                  className="h-12 min-w-0 flex-1 truncate text-base sm:h-9 sm:flex-none sm:text-sm"
                  disabled={isSubmitting}
                >
                  {saveLabel}
                </Button>
            </div>
            <p className="text-muted-foreground hidden text-right text-xs sm:block">
              <kbd className="font-sans">{keys.mod}</kbd>{" "}
              <kbd className="font-sans">{keys.enter}</kbd> save ·{" "}
              <kbd className="font-sans">{keys.shift}</kbd>{" "}
              <kbd className="font-sans">{keys.mod}</kbd>{" "}
              <kbd className="font-sans">{keys.enter}</kbd> save and add another
            </p>
          </div>
        </form>
        <DiscardConfirm
          open={confirmDiscard}
          title={prompt.title}
          description={prompt.description}
          onKeepEditing={() => setConfirmDiscard(false)}
          onDiscard={closeNow}
        />
      </DialogContent>
    </Dialog>
  );
}

/** A text button that folds an optional section in or out. */
function ExtraToggle({
  icon,
  label,
  active,
  onClick,
  hidden,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  hidden?: boolean;
}) {
  if (hidden) return null;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "focus-visible:ring-ring/50 inline-flex min-h-9 items-center gap-1.5 rounded-sm text-[13px] transition-colors outline-none focus-visible:ring-[3px] [&_svg]:size-4",
        active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
      )}
    >
      {icon}
      {label}
    </button>
  );
}
