"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search, Star } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSetDefaultAccount } from "@/hooks/use-profile";
import { accountMeta, groupAccounts } from "@/lib/account-groups";
import { canBeDefaultAccount } from "@/lib/default-account";
import { toLocalDateString } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { Account } from "@/types/models";

const SEARCH_THRESHOLD = 8;

export interface AccountFieldProps {
  id: string;
  /** Field label and picker title, e.g. "Paid from". */
  label: string;
  accounts: Account[];
  /** Selected account id, or "" for none. */
  value: string;
  onChange: (accountId: string) => void;
  baseCurrency: string;
  /** Account ids to leave out (e.g. the other side of a transfer). */
  exclude?: string[];
  disabled?: boolean;
}

/** A field button that opens an account picker: bottom sheet on phones, popover on desktop. */
export function AccountField({
  id,
  label,
  accounts,
  value,
  onChange,
  baseCurrency,
  exclude,
  disabled,
}: AccountFieldProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === value);

  const trigger = (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-labelledby={`${id}-label ${id}`}
      className="border-input focus-visible:border-ring focus-visible:ring-ring/50 flex min-h-11 w-full items-center justify-between gap-2 rounded-control border bg-background px-3 text-left text-base transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
    >
      <span
        className={cn("truncate", !selected && "text-muted-foreground")}
      >
        {selected?.name ?? "Select account"}
      </span>
      <ChevronDown className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </button>
  );

  const picker = (
    <AccountPicker
      label={label}
      accounts={accounts}
      value={value}
      baseCurrency={baseCurrency}
      exclude={exclude}
      onPick={(accountId) => {
        onChange(accountId);
        setOpen(false);
      }}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-label`} className="text-sm font-medium">
        {label}
      </span>
      {isMobile ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>{trigger}</SheetTrigger>
          <SheetContent
            side="bottom"
            className="bottom-(--kb-inset) max-h-(--sheet-max-h) gap-0 rounded-t-xl pb-(--sheet-safe-bottom)"
          >
            <SheetHeader>
              <SheetTitle>{label}</SheetTitle>
              <SheetDescription className="sr-only">
                Choose an account
              </SheetDescription>
            </SheetHeader>
            {picker}
          </SheetContent>
        </Sheet>
      ) : (
        // modal: the quick-add dialog's scroll lock would otherwise eat
        // the wheel over this portalled list.
        <Popover open={open} onOpenChange={setOpen} modal>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent
            align="start"
            aria-label={label}
            className="flex max-h-[min(28rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-72 flex-col gap-0 p-0"
          >
            <p className="px-4 pt-3 pb-1 text-sm font-semibold">{label}</p>
            {picker}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

interface AccountPickerProps {
  label: string;
  accounts: Account[];
  value: string;
  baseCurrency: string;
  exclude?: string[];
  onPick: (accountId: string) => void;
}

function AccountPicker({
  label,
  accounts,
  value,
  baseCurrency,
  exclude,
  onPick,
}: AccountPickerProps) {
  const { defaultAccountId } = useAuth();
  const setDefault = useSetDefaultAccount();
  const [query, setQuery] = useState("");
  const today = toLocalDateString();

  const pickable = useMemo(
    () => groupAccounts(accounts, { baseCurrency, exclude }),
    [accounts, baseCurrency, exclude]
  );
  const total = pickable.reduce((n, g) => n + g.accounts.length, 0);
  const needle = query.trim().toLowerCase();
  const groups = needle
    ? pickable
        .map((g) => ({
          ...g,
          accounts: g.accounts.filter((a) =>
            a.name.toLowerCase().includes(needle)
          ),
        }))
        .filter((g) => g.accounts.length > 0)
    : pickable;

  function makeDefault(account: Account) {
    setDefault.mutate(account.id, {
      onSuccess: () => toast.success(`${account.name} is now your default account`),
      onError: () => toast.error("Could not change the default account"),
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {total > SEARCH_THRESHOLD && (
        <div className="relative px-4 pb-2">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search accounts"
            aria-label="Search accounts"
            className="pl-9"
          />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {groups.length === 0 && (
          <p className="text-muted-foreground px-2 py-6 text-center text-sm">
            {needle ? "No accounts match." : "No accounts available."}
          </p>
        )}
        {groups.map((group) => (
          <div
            key={group.key}
            role="radiogroup"
            aria-label={`${label}: ${group.label}`}
          >
            <p className="text-muted-foreground px-2 pt-3 pb-1 text-xs font-medium tracking-wide uppercase">
              {group.label}
            </p>
            {group.accounts.map((account) => {
              const checked = account.id === value;
              const isDefault = account.id === defaultAccountId;
              return (
                <div key={account.id} className="flex items-center">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => onPick(account.id)}
                    className={cn(
                      "focus-visible:ring-ring/50 flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-control px-2 py-1.5 text-left outline-none focus-visible:ring-[3px]",
                      checked ? "bg-primary/10" : "hover:bg-accent"
                    )}
                  >
                    <Check
                      className={cn(
                        "text-primary size-4 shrink-0",
                        !checked && "invisible"
                      )}
                      aria-hidden
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">
                        {account.name}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {accountMeta(account, { defaultAccountId, today })}
                      </span>
                    </span>
                    <Money
                      amount={account.balance}
                      currency={account.currency}
                      className="shrink-0 text-sm"
                    />
                  </button>
                  {canBeDefaultAccount(account) && (
                    <button
                      type="button"
                      aria-pressed={isDefault}
                      aria-label={
                        isDefault
                          ? `${account.name} is the default account`
                          : `Make ${account.name} the default account`
                      }
                      disabled={setDefault.isPending || isDefault}
                      onClick={() => makeDefault(account)}
                      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex size-11 shrink-0 items-center justify-center rounded-control outline-none focus-visible:ring-[3px] disabled:cursor-default"
                    >
                      <Star
                        className={cn(
                          "size-4",
                          isDefault && "fill-primary text-primary"
                        )}
                        aria-hidden
                      />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="text-muted-foreground border-t px-4 py-2 text-xs">
        <span aria-hidden>★</span> marks the account new expenses start from.
      </p>
    </div>
  );
}
