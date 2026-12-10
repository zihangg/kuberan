"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface DiscardConfirmProps {
  open: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
  title: string;
  description: string;
}

/** In-dialog confirmation shown when closing the quick-add form with changes. */
export function DiscardConfirm({
  open,
  onKeepEditing,
  onDiscard,
  title,
  description,
}: DiscardConfirmProps) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onKeepEditing()}>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {/* Radix focuses Cancel by default: Keep editing is the safe default. */}
          <AlertDialogCancel variant="outline" size="lg" onClick={onKeepEditing}>
            Keep editing
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" size="lg" onClick={onDiscard}>
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
