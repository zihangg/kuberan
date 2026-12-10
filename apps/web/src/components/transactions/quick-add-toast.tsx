"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { XIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const TOAST_ID = "quick-add";

function focusAddButton() {
  const el = document.querySelector<HTMLElement>('[aria-label="Add transaction"]');
  // offsetParent is null for display:none (e.g. the tab bar on desktop).
  if (el && el.offsetParent !== null) el.focus();
}

/** Dismiss the quick-add toast (navigation, or just before the next save). */
export function dismissQuickAddToast(): void {
  toast.dismiss(TOAST_ID);
}

function dismissAndRestoreFocus() {
  dismissQuickAddToast();
  focusAddButton();
}

function QuickAddToastBody({
  message,
  actionLabel,
  onAction,
  destructive,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
  destructive?: boolean;
}) {
  return (
    <div
      className={cn(
        "bg-popover text-popover-foreground flex w-[min(calc(100vw-1.5rem),26rem)] items-center gap-1 rounded-card border py-1 pr-1 pl-4 shadow-lg",
        destructive && "border-destructive",
      )}
    >
      <span role="status" className="min-w-0 flex-1 text-sm">
        {message}
      </span>
      <button
        type="button"
        onClick={onAction}
        className="text-primary focus-visible:ring-ring/50 inline-flex h-11 shrink-0 items-center rounded-control px-3 text-sm font-medium outline-none hover:underline focus-visible:ring-[3px]"
      >
        {actionLabel}
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismissAndRestoreFocus}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex size-11 shrink-0 items-center justify-center rounded-control outline-none focus-visible:ring-[3px]"
      >
        <XIcon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function show(body: React.ReactElement) {
  toast.custom(() => body, { id: TOAST_ID, duration: Infinity });
}

/** "Saved RM 12.50 · Dining" with Add another. No timer; replaces any previous one. */
export function showSavedToast({
  message,
  onAddAnother,
  actionLabel = "Add another",
}: {
  message: string;
  onAddAnother: () => void;
  actionLabel?: string;
}): void {
  show(
    <QuickAddToastBody
      message={message}
      actionLabel={actionLabel}
      onAction={() => {
        dismissQuickAddToast();
        onAddAnother();
      }}
    />,
  );
}

/** "1 of 2 receipts didn't upload" with Retry. */
export function showReceiptFailedToast({
  failed,
  total,
  onRetry,
}: {
  failed: number;
  total: number;
  onRetry: () => void;
}): void {
  const noun = total === 1 ? "receipt" : "receipts";
  show(
    <QuickAddToastBody
      destructive
      message={`${failed} of ${total} ${noun} didn't upload`}
      actionLabel="Retry"
      onAction={() => {
        dismissQuickAddToast();
        onRetry();
      }}
    />,
  );
}

/** Dismiss the quick-add toast whenever the route changes. */
export function useDismissQuickAddToastOnNavigate(): void {
  const pathname = usePathname();
  useEffect(() => {
    dismissQuickAddToast();
  }, [pathname]);
}
