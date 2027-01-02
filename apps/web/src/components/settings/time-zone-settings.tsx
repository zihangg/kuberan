"use client";

import { useMemo, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAuth } from "@/hooks/use-auth";
import { useSetTimeZone } from "@/hooks/use-profile";
import { ApiClientError } from "@/lib/api-client";
import {
  browserTimeZone,
  timeZoneLabel,
  timeZoneOptions,
} from "@/lib/time-zone";

export function TimeZoneSettings() {
  const { user } = useAuth();
  const setTimeZone = useSetTimeZone();
  const [open, setOpen] = useState(false);

  const current = user?.time_zone ?? "";
  const deviceZone = browserTimeZone();
  const options = useMemo(
    () => timeZoneOptions(current, deviceZone),
    [current, deviceZone]
  );

  function save(zone: string) {
    setOpen(false);
    if (zone === current) return;
    setTimeZone.mutate(zone, {
      onSuccess: () => toast.success(`Time zone set to ${timeZoneLabel(zone)}`),
      onError: (err) =>
        toast.error(
          err instanceof ApiClientError
            ? err.message
            : "Failed to update time zone"
        ),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Time zone</CardTitle>
        <CardDescription>
          Decides which day a Telegram entry is saved under, and when a new
          month starts in summaries and budgets. Existing entries keep their
          dates.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={open}
              aria-label="Time zone"
              className="w-full justify-between font-normal sm:w-72"
              disabled={!user || setTimeZone.isPending}
            >
              <span className="truncate">
                {current ? timeZoneLabel(current) : "Not set (UTC)"}
              </span>
              <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            className="w-[var(--radix-popover-trigger-width)] p-0"
            align="start"
          >
            <Command>
              <CommandInput placeholder="Find a city or region" />
              <CommandList>
                <CommandEmpty>No time zone found.</CommandEmpty>
                {options.map((zone) => (
                  <CommandItem
                    key={zone}
                    value={timeZoneLabel(zone)}
                    onSelect={() => save(zone)}
                  >
                    <span className="truncate">{timeZoneLabel(zone)}</span>
                    {zone === current && <Check className="ml-auto size-4" />}
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {user && deviceZone && deviceZone !== current && (
          <p className="text-xs text-muted-foreground">
            This device is in {timeZoneLabel(deviceZone)}.{" "}
            <Button
              variant="link"
              className="h-auto p-0 text-xs"
              disabled={setTimeZone.isPending}
              onClick={() => save(deviceZone)}
            >
              Use it
            </Button>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
