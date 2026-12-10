# Plan 026: Quick add (the new transaction dialog) redesign

**Status: in progress.** Design canvas (private, ask the owner for access): "Kuberan transaction entry redesign".

## Why

Two independent UX reviews rated the current `create-transaction-dialog.tsx` 4.5 and 5 out of 10. The root causes:

1. **Amount field model.** It started with a literal `0.00` value and its operator row unmounted on blur, so the
   tap that followed missed. Fixed separately (commits "start amount fields empty and stop losing the next tap",
   "default new transaction and trade dates to the local day").
2. **Bolted-on progressive disclosure.** Category chips scroll sideways and hide most of the list behind "All…";
   account and date sit below the fold; Save is not sticky on phones (396-668 px below the fold in the audit).
3. **Desktop-first habits on phones.** "Save and add another" exists only as a keyboard shortcut, the hint shows Mac
   glyphs everywhere, and the success toast sits over the tab bar's "+".

## The design (phone first; desktop is the same form in a centred dialog)

Field order: **Type, Amount, Description, Category, Account + Date, extras (Owed back / Receipt / Note)**.
Footer is sticky: a one-line context (`Dining · Today`) and one full-width primary button whose label names the
amount and the account: `Save RM 12.50 · DBS Everyday`, `Save +RM 100.00 · DBS Everyday` for income,
`Transfer RM 500.00` for a transfer. No "Save + new" button on phones.

### Category
- A 4-column grid of 7 tiles + an "All categories" tile (opens the full list: a bottom sheet to browse or search on phones, a search popover on desktop; one matcher, lib/category-search.ts).
- The 7 are the most recently used categories of this type, topped up alphabetically.
- A category picked from search takes the **last** slot; the others do not move.
- Typing a description asks `POST /api/v1/transactions/suggest-category` (rules, then history; debounced). The
  suggestion is pre-selected and labelled `Suggested from "Grab"` until the user picks a tile themselves; then the
  suggestion never overrides them. The suggested category is shown in the grid even if not in the 7 (last slot).
- No category is selected by default unless suggested.

### Account and date
- Account is a field button (`Paid from` / `Paid into` for income / `From` and `To` for transfers) that opens a
  picker: a bottom sheet on phones, a popover on desktop.
- Picker groups: **Cash & bank**, **Cards**, **Other currencies** (any account whose currency is not the user's base
  currency, whatever its type). No "Recent" group. Search box when there are more than 8 accounts.
- Each row: name, meta (`MYR · due 24 Dec` / `MYR · default`), balance via `<Money>` (respects Hide balances), and a
  separate star button (44 px) to make that account the default (`useSetDefaultAccount`). Only accounts where
  `canBeDefaultAccount` is true get a star.
- Date: a field button showing `Today` / `Yesterday` / `8 Dec`; the picker has Today and Yesterday chips plus a month
  calendar. **Future days are disabled.** Dates are local (`toLocalDateString`).

### Transfer
- From and To field buttons, a swap button between them (`aria-label="Swap From and To"`).
- When To is a credit card with a balance owed: one chip `Pay full balance · RM 1,842.30` that fills the amount
  (in the From currency; when currencies differ, it fills the received amount with the card balance and the sent
  amount from the rate). No "statement balance" chip: the API has no statement balance.
- Cross-currency: label `<To name> receives (<To currency>)`, pre-filled from `useFxLatest`, editable, with a rate line.

### Owed back
Unchanged behaviour (`money-owed-back-section.tsx` already matches `lib/shared-expense.ts`). Only the toggle label
changes from "Split with someone" to "Owed back".

### After save (phone)
- The dialog closes. A toast: `Saved RM 12.50 · Dining` with **Add another** and a dismiss ×.
- The toast has **no timer**. It goes when dismissed, on navigation, or on the next save. Only its text is in the
  live region; its buttons sit outside it. Focus returns to the tab bar "+".
- **Add another** reopens with the same type, account and date.
- **"+"** reopens with the same type and date and the **default** account.
- A receipt upload failure after save: toast `1 of 2 receipts didn't upload` with **Retry** (re-sends the failed
  files); the transaction itself is already saved.

### After save (desktop)
`Save and add another` is a visible text button next to Save; it keeps the dialog open (type, account and date
kept, focus back on Amount). The shortcut hint follows the platform: `⌘ ↵` on Mac, `Ctrl Enter` elsewhere.

### Closing
Closing (×, Escape, swipe, overlay) with changes asks in-dialog: **Discard this expense?** `RM 12.50 · Lunch will not
be saved.` [Keep editing] [Discard]. An untouched dialog just closes.

### Validation
Save with no amount: inline error under the amount (`aria-invalid`, destructive border, `Enter an amount above
zero.`), focus moves to the amount, nothing is sent.

## Work split

| Part | Files (new unless noted) | Owner |
|---|---|---|
| A. Category quick grid + suggestion | `components/transactions/category-quick-grid.tsx`, `hooks/use-category-suggestion.ts`, `lib/category-quick-grid.ts` (+test) | subagent |
| B. Account and date pickers | `components/transactions/account-field.tsx`, `components/transactions/date-field.tsx`, `lib/account-groups.ts`, `lib/date-field.ts` (+tests) | subagent |
| C. After-save toast, "+" memory, discard confirm | `components/transactions/quick-add-toast.tsx`, `lib/quick-add-memory.ts` (+test), `components/transactions/discard-confirm.tsx` | subagent |
| D. Dialog layout, transfer section, footer, integration | `create-transaction-dialog.tsx` (edit), `mobile-tab-bar.tsx` / launcher wiring | lead |

Parts A-C do not edit `create-transaction-dialog.tsx`; D integrates them.
