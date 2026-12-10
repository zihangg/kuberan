"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { dateFieldLabel, isFutureDay, shortDay } from "@/lib/date-field";
import { toLocalDateString } from "@/lib/format";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export interface DateFieldProps {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  value: string;
  onChange: (iso: string) => void;
  disabled?: boolean;
}

function parseLocal(iso: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toLocalDateString(d);
}

/** A field button that opens a date picker: bottom sheet on phones, popover on desktop. */
export function DateField({ id, value, onChange, disabled }: DateFieldProps) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const today = toLocalDateString();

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
      <span className="truncate">{dateFieldLabel(value, today)}</span>
      <CalendarDays className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </button>
  );

  const picker = (
    <DatePicker
      value={value}
      today={today}
      onPick={(iso) => {
        onChange(iso);
        setOpen(false);
      }}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-label`} className="text-sm font-medium">
        Date
      </span>
      {isMobile ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>{trigger}</SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[90dvh] gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]"
          >
            <SheetHeader>
              <SheetTitle>Date</SheetTitle>
              <SheetDescription className="sr-only">
                Choose the day of the transaction
              </SheetDescription>
            </SheetHeader>
            {picker}
          </SheetContent>
        </Sheet>
      ) : (
        <Popover open={open} onOpenChange={setOpen} modal>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent align="start" aria-label="Date" className="w-auto p-0">
            <p className="px-4 pt-3 text-sm font-semibold">Date</p>
            {picker}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

interface DatePickerProps {
  value: string;
  today: string;
  onPick: (iso: string) => void;
}

function DatePicker({ value, today, onPick }: DatePickerProps) {
  const yesterday = daysAgo(1);
  const todayDate = parseLocal(today);
  const selected = parseLocal(value);

  const chips = [
    { label: "Today", iso: today },
    { label: "Yesterday", iso: yesterday },
  ];

  return (
    <div className="flex flex-col items-center">
      <div
        role="radiogroup"
        aria-label="Quick dates"
        className="flex w-full gap-2 px-4 pt-2 pb-1"
      >
        {chips.map((chip) => {
          const checked = value === chip.iso;
          return (
            <button
              key={chip.label}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onPick(chip.iso)}
              className={cn(
                "focus-visible:ring-ring/50 min-h-11 flex-1 rounded-control border px-3 text-sm outline-none focus-visible:ring-[3px]",
                checked
                  ? "border-primary bg-primary/10 font-medium"
                  : "hover:bg-accent"
              )}
            >
              {chip.label} · {shortDay(chip.iso)}
            </button>
          );
        })}
      </div>
      <Calendar
        // The month arrows are absolutely placed; anchor them to the calendar,
        // not to the sheet around it (they landed on the sheet's title).
        className="relative p-3"
        mode="single"
        selected={selected}
        defaultMonth={selected ?? todayDate}
        endMonth={todayDate}
        disabled={todayDate ? { after: todayDate } : undefined}
        onSelect={(d) => {
          if (!d) return;
          const iso = toLocalDateString(d);
          if (!isFutureDay(iso, today)) onPick(iso);
        }}
        classNames={{
          weekday:
            "text-muted-foreground rounded-md w-11 md:w-8 font-normal text-[0.8rem]",
          day_button: cn(
            buttonVariants({ variant: "ghost" }),
            "size-11 p-0 font-normal aria-selected:opacity-100 md:size-8"
          ),
          button_previous: cn(
            buttonVariants({ variant: "outline" }),
            "absolute left-1 top-2 size-9 bg-transparent p-0 opacity-70 hover:opacity-100 md:size-7"
          ),
          button_next: cn(
            buttonVariants({ variant: "outline" }),
            "absolute right-1 top-2 size-9 bg-transparent p-0 opacity-70 hover:opacity-100 md:size-7"
          ),
        }}
      />
      <p className="text-muted-foreground px-4 pb-3 text-xs">
        Dates use your device&apos;s time zone.
      </p>
    </div>
  );
}
