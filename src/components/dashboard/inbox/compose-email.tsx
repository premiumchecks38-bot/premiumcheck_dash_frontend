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
        <Button type="button" size="sm" className="shrink-0 gap-1.5 px-3">
          <SquarePen className="size-4" aria-hidden="true" />
          New email
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-xl p-0"
        hideClose={send.isPending}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (send.isPending || !ready) return;
            requestId.current ??= crypto.randomUUID();
            send.mutate({ sender: draft.sender, to, subject, body, request_id: requestId.current });
          }}
        >
          <div className="border-b border-border px-5 py-4 pr-14 sm:px-6 sm:pr-16">
            <DialogTitle className="text-h4 text-primary">New email</DialogTitle>
            <DialogDescription className="mt-1 text-small [overflow-wrap:anywhere]">
              Replies come back to this inbox.
            </DialogDescription>
          </div>
          <fieldset disabled={send.isPending} className="min-w-0 space-y-4 px-5 py-5 sm:px-6">
            <FormField id="compose-from" label="From">
              <Select
                value={draft.sender}
                disabled={send.isPending}
                onValueChange={(address) => {
                  if (address === teams || address === reply) edit("sender", address);
                }}
              >
                <SelectTrigger id="compose-from" className="text-small">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-modal">
                  <SelectItem value={teams}>{teams}</SelectItem>
                  <SelectItem value={reply}>{reply}</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="compose-to" label="To">
              <Input
                id="compose-to"
                type="email"
                required
                autoComplete="off"
                placeholder="name@example.com"
                value={draft.to}
                maxLength={320}
                onChange={(event) => edit("to", event.target.value)}
              />
            </FormField>
            <FormField id="compose-subject" label="Subject">
              <Input
                id="compose-subject"
                required
                placeholder="Add a subject"
                maxLength={300}
                value={draft.subject}
                onChange={(event) => edit("subject", event.target.value)}
              />
            </FormField>
            <FormField id="compose-body" label="Message">
              <Textarea
                id="compose-body"
                required
                rows={7}
                className="h-[clamp(8rem,24dvh,18rem)] resize-y leading-relaxed"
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
            {send.isError && (
              <p role="alert" className="text-small text-error-text">
                {actionErrorMessage(send.error)}
              </p>
            )}
          </fieldset>
          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3 sm:px-6">
            <Button
              type="button"
              variant="ghost"
              size="sm"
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
            <Button type="submit" size="sm" disabled={!ready} loading={send.isPending}>
              {!send.isPending && <Send className="size-4" aria-hidden="true" />}
              Send email
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
