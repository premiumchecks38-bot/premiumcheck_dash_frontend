"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { Send, SquarePen } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ComposeEmail, ThreadSummary } from "@/lib/api/schemas";
import { admin } from "@/lib/client/api";
import { actionErrorMessage } from "@/lib/client/errors";

const teams = "teams@premiumchecks.co.uk";
const reply = "reply@premiumchecks.co.uk";
const empty: Omit<ComposeEmail, "request_id"> = { sender: teams, to: "", subject: "", body: "" };

export function ComposeDialog({ onSent }: { onSent: (thread: ThreadSummary) => void }) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(empty);
  const requestId = React.useRef<string | null>(null);
  const send = useMutation({
    mutationFn: (json: ComposeEmail) => admin<ThreadSummary>("/inbox/compose", { json }),
    onSuccess: (thread) => {
      requestId.current = null;
      setDraft(empty);
      setOpen(false);
      onSent(thread);
    },
  });

  function edit<K extends keyof typeof empty>(field: K, value: (typeof empty)[K]) {
    if (send.isError) send.reset();
    requestId.current = null;
    setDraft((current) => ({ ...current, [field]: value }));
  }

  const to = draft.to.trim();
  const subject = draft.subject.trim();
  const body = draft.body.trim();
  const ready = Boolean(to && subject && body);
  return (
    <Dialog open={open} onOpenChange={(next) => !send.isPending && setOpen(next)}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="xs"
          className="relative h-8 shrink-0 gap-1.5 px-2.5 after:absolute after:inset-x-0 after:-inset-y-1.5"
        >
          <SquarePen className="size-3.5" aria-hidden="true" />
          New email
        </Button>
      </DialogTrigger>
      <DialogContent
        className="w-[calc(100%-1.5rem)] max-w-lg overflow-hidden rounded-xl p-0 [&>button]:top-1.5 [&>button]:right-2"
        hideClose={send.isPending}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <form
          className="flex max-h-[calc(100dvh-2rem)] min-w-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (send.isPending || !ready) return;
            requestId.current ??= crypto.randomUUID();
            send.mutate({ sender: draft.sender, to, subject, body, request_id: requestId.current });
          }}
        >
          <div className="flex min-h-14 shrink-0 items-center border-b border-border pr-14 pl-4 sm:pl-5">
            <DialogTitle className="text-lg text-primary">New email</DialogTitle>
            <DialogDescription className="sr-only">
              Replies come back to this inbox.
            </DialogDescription>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <fieldset disabled={send.isPending} className="min-w-0 space-y-3 px-4 py-3.5 sm:px-5">
              <FormField id="compose-from" label="From" className="gap-1">
                <Select
                  value={draft.sender}
                  disabled={send.isPending}
                  onValueChange={(address) => {
                    if (address === teams || address === reply) edit("sender", address);
                  }}
                >
                  <SelectTrigger
                    id="compose-from"
                    className="min-h-10 px-3 py-1.5 text-small sm:min-h-9"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-modal">
                    <SelectItem value={teams}>{teams}</SelectItem>
                    <SelectItem value={reply}>{reply}</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField id="compose-to" label="To" className="gap-1">
                <Input
                  id="compose-to"
                  className="min-h-10 px-3 py-1.5 sm:min-h-9 sm:text-small"
                  type="email"
                  required
                  autoComplete="off"
                  placeholder="name@example.com"
                  value={draft.to}
                  maxLength={320}
                  onChange={(event) => edit("to", event.target.value)}
                />
              </FormField>
              <FormField id="compose-subject" label="Subject" className="gap-1">
                <Input
                  id="compose-subject"
                  className="min-h-10 px-3 py-1.5 sm:min-h-9 sm:text-small"
                  required
                  placeholder="Add a subject"
                  maxLength={300}
                  value={draft.subject}
                  onChange={(event) => edit("subject", event.target.value)}
                />
              </FormField>
              <FormField id="compose-body" label="Message" className="gap-1">
                <Textarea
                  id="compose-body"
                  required
                  rows={4}
                  className="h-[clamp(5rem,16dvh,8rem)] min-h-20 resize-y px-3 py-2 leading-relaxed sm:text-small"
                  maxLength={20000}
                  placeholder="Write your email"
                  value={draft.body}
                  onChange={(event) => edit("body", event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
              </FormField>
            </fieldset>
          </div>
          {send.isError && (
            <p role="alert" className="shrink-0 px-4 pb-3 text-small text-error-text sm:px-5">
              {actionErrorMessage(send.error)}
            </p>
          )}
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-2.5 sm:px-5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-9 px-3 py-1.5"
              disabled={send.isPending}
              onClick={() => {
                send.reset();
                requestId.current = null;
                setDraft(empty);
                setOpen(false);
              }}
            >
              Discard
            </Button>
            <Button
              type="submit"
              size="sm"
              className="min-h-9 gap-2 px-3.5 py-1.5"
              disabled={!ready}
              loading={send.isPending}
            >
              {!send.isPending && <Send className="size-3.5" aria-hidden="true" />}
              Send email
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
