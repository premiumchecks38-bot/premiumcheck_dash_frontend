"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock3,
  Paperclip,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { Conversation, InboxMessage, ThreadSummary } from "@/lib/api/schemas";
import { admin } from "@/lib/client/api";
import { actionErrorMessage, errorMessage } from "@/lib/client/errors";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatTime } from "@/lib/utils/format";

import styles from "./inbox.module.css";

export const inboxKey = ["admin", "inbox"] as const;
const leadsKey = ["admin", "leads"] as const;
const sender = "reply@premiumchecks.co.uk";

function MessageBody({ body }: { body: string }) {
  // Keep quoted mail available without repeating the entire conversation in each bubble.
  const quote = body.search(/\n(?:On [^\n]{1,500} wrote:|> ?|-----Original Message-----)/i);
  return (
    <div dir="auto" className="[overflow-wrap:anywhere] whitespace-pre-wrap">
      {quote > 0 ? body.slice(0, quote).trimEnd() : body}
      {quote > 0 && (
        <details className="mt-2 text-caption text-text-muted">
          <summary className="w-fit font-medium">Show quoted email</summary>
          {body.slice(quote).trim()}
        </details>
      )}
    </div>
  );
}

function Bubble({ message, name }: { message: InboxMessage; name: string }) {
  const { status, created_at: date } = message;
  const outgoing = status !== null;
  return (
    <li
      className={cn(styles.message, "flex flex-col items-start gap-1.5", outgoing && "items-end")}
    >
      <div className="flex max-w-full flex-wrap items-baseline gap-x-2 text-caption text-text-muted">
        <span className="max-w-full truncate font-semibold text-text">
          {outgoing ? (message.mailbox ?? "You") : name}
        </span>
        <time dateTime={date}>
          {formatDate(date, "short")} · {formatTime(date)}
        </time>
      </div>
      <div
        className={cn(
          "max-w-[95%] rounded-xl px-4 py-3 text-small leading-relaxed sm:max-w-[min(85%,44rem)]",
          outgoing
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : "rounded-bl-sm border border-border bg-white text-text",
        )}
      >
        {outgoing ? (
          <div dir="auto" className="[overflow-wrap:anywhere] whitespace-pre-wrap">
            {message.body}
          </div>
        ) : (
          <MessageBody body={message.body} />
        )}
        {message.attachment_names.length > 0 && (
          <div className="mt-3 border-t border-border pt-2 text-caption text-text-muted">
            {message.attachment_names.map((file, index) => (
              <div key={index} className="flex items-center gap-1.5">
                <Paperclip className="size-3.5 shrink-0" />
                <span className="[overflow-wrap:anywhere]">{file}</span>
              </div>
            ))}
            <p className="mt-1">Open attachments in Gmail.</p>
          </div>
        )}
      </div>
      {status && (
        <span
          className={cn(
            "inline-flex items-center gap-1 text-caption text-text-muted",
            status === "failed" && "text-error-text",
          )}
        >
          {status === "sent" ? (
            <Check className="size-3.5" />
          ) : status === "queued" ? (
            <Clock3 className="size-3.5" />
          ) : (
            <AlertCircle className="size-3.5" />
          )}
          {status === "sent" ? "Sent" : status === "queued" ? "Queued" : "Failed to send"}
        </span>
      )}
    </li>
  );
}

function ReplyBox({ path, email }: { path: string; email: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = React.useState("");
  const pendingKey = React.useRef<string | null>(null);
  const send = useMutation({
    mutationFn: (payload: { body: string; request_id: string }) =>
      admin<InboxMessage>(path + "/reply", { json: payload }),
    onSuccess: async () => {
      pendingKey.current = null;
      setDraft("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "conversation", path] }),
        queryClient.invalidateQueries({ queryKey: inboxKey }),
        queryClient.invalidateQueries({ queryKey: leadsKey }),
      ]);
    },
    onError: (error) => toast.error(actionErrorMessage(error)),
  });
  const body = draft.trim();
  return (
    <form
      className={cn(
        styles.composer,
        "shrink-0 border-t border-border bg-background px-4 py-3 sm:px-6 sm:py-4",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        if (send.isPending || !body) return;
        pendingKey.current ??= crypto.randomUUID();
        send.mutate({ body, request_id: pendingKey.current });
      }}
    >
      <Textarea
        aria-label={"Reply to " + email}
        placeholder={"Reply to " + email}
        value={draft}
        disabled={send.isPending}
        onChange={(event) => {
          pendingKey.current = null;
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        rows={2}
        maxLength={20000}
        className="[field-sizing:content] max-h-[min(24dvh,12rem)] min-h-16 resize-none text-body shadow-none sm:text-small"
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="min-w-0 text-caption [overflow-wrap:anywhere] text-text-muted">
          <span className="block sm:inline">From</span>{" "}
          <span className="font-medium text-text">{sender}</span>
        </span>
        <Button
          type="submit"
          size="sm"
          className="shrink-0 px-3 sm:px-4"
          disabled={!body}
          loading={send.isPending}
        >
          {!send.isPending && <Send className="hidden size-4 sm:block" />} Send reply
        </Button>
      </div>
    </form>
  );
}

export function TrashAction({
  thread,
  onMove,
  compact = false,
}: {
  thread: ThreadSummary;
  onMove: (thread: ThreadSummary) => void;
  compact?: boolean;
}) {
  const restore = Boolean(thread.trashed_at);
  const label = restore ? "Restore conversation" : "Delete conversation";
  const Icon = restore ? Undo2 : Trash2;
  return (
    <Button
      type="button"
      variant="ghost"
      size="none"
      className={cn(
        "size-10 shrink-0 rounded-md text-text-muted transition-colors motion-reduce:transition-none",
        restore ? "hover:text-primary" : "hover:text-error-text",
        compact && "absolute top-1/2 right-1.5 -translate-y-1/2 md:size-9",
      )}
      aria-label={compact ? label + " " + thread.subject : label}
      title={label}
      onClick={() => onMove(thread)}
    >
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
}

function ThreadHeader({
  thread,
  onBack,
  mobileAction,
  onMove,
}: {
  thread: ThreadSummary;
  onBack: () => void;
  mobileAction?: React.ReactNode;
  onMove?: (thread: ThreadSummary) => void;
}) {
  return (
    <div className="flex min-h-20 shrink-0 items-center gap-2 border-b border-border bg-background px-3 py-3 md:px-6">
      <Button
        variant="ghost"
        size="none"
        className="-ml-1 size-10 shrink-0 rounded-md md:hidden"
        onClick={onBack}
        aria-label="Back to inbox"
      >
        <ArrowLeft className="size-5" />
      </Button>
      <div className="min-w-0 flex-1">
        <h2
          className="line-clamp-2 font-heading text-body font-semibold [overflow-wrap:anywhere] text-primary md:text-h4"
          title={thread.subject}
        >
          {thread.subject}
        </h2>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-caption text-text-muted sm:text-small">
          {thread.full_name !== thread.email && (
            <span className="hidden max-w-full truncate font-medium sm:block">
              {thread.full_name}
            </span>
          )}
          <span className="truncate" title={thread.email}>
            {thread.email}
          </span>
        </div>
      </div>
      {thread.contact_id && (
        <Button variant="ghost" size="xs" className="shrink-0 rounded-md px-2" asChild>
          <Link href={`/leads/messages/${thread.contact_id}`} aria-label="View contact enquiry">
            <span className="hidden sm:inline">Enquiry</span>
            <ArrowUpRight className="size-4" />
          </Link>
        </Button>
      )}
      {onMove && <TrashAction thread={thread} onMove={onMove} />}
      {mobileAction && <div className="md:hidden">{mobileAction}</div>}
    </div>
  );
}

interface PanelProps {
  id: string;
  canEdit: boolean;
  // The inbox supplies a back action. Enquiry views use their own navigation and header.
  onBack?: () => void;
  onMove?: (thread: ThreadSummary) => void;
  mobileAction?: React.ReactNode;
}

export function ConversationPanel({ id, canEdit, onBack, mobileAction, onMove }: PanelProps) {
  const path = onBack ? `/inbox/${id}` : `/leads/messages/${id}/conversation`;
  const queryClient = useQueryClient();
  const history = React.useRef<HTMLOListElement>(null);
  const acknowledged = React.useRef<string | null>(null);
  const query = useQuery({
    queryKey: ["admin", "conversation", path],
    queryFn: ({ signal }) => admin<Conversation>(path, { signal }),
    refetchOnMount: "always",
    refetchInterval: ({ state }) =>
      state.data?.messages.some((message) => message.status === "queued") ? 2500 : 20000,
  });
  const thread = query.data?.thread;
  const latest = query.data?.messages.at(-1)?.id;
  const previousMessage = React.useRef<string | undefined>(undefined);
  React.useLayoutEffect(() => {
    const list = history.current;
    const animate = Boolean(previousMessage.current);
    previousMessage.current = latest;
    if (!list || list.childElementCount < 2) return;
    // Start long emails at the top. Keep shorter messages in view while the composer resizes.
    const latestPosition = () => {
      const height = list.lastElementChild?.getBoundingClientRect().height ?? 0;
      return Math.max(0, list.scrollHeight - Math.max(height + 32, list.clientHeight));
    };
    let top = latestPosition();
    if (animate && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      list.scrollTo({ top, behavior: "smooth" });
    } else {
      list.scrollTop = top;
    }
    const observer = new ResizeObserver(() => {
      const next = latestPosition();
      // Respect readers who scrolled back to an earlier part of the conversation.
      if (Math.abs(list.scrollTop - top) < 2 && next !== top) list.scrollTop = next;
      top = next;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [latest]);

  React.useEffect(() => {
    if (!thread || !canEdit || query.isFetching || (onBack && thread.trashed_at)) return;
    const { is_read: read, last_incoming_id: last } = thread;
    if (!last) return;
    function acknowledge() {
      if (document.hidden || acknowledged.current === last) return;
      acknowledged.current = last;
      if (read) return;
      void admin<ThreadSummary>(path + "/read", { json: { last_incoming_id: last } })
        .then((updated) => {
          queryClient.setQueryData<Conversation>(["admin", "conversation", path], (current) =>
            current?.thread.last_incoming_id === last && updated.last_incoming_id === last
              ? { ...current, thread: updated }
              : current,
          );
          if (updated.last_incoming_id !== last) {
            void queryClient.invalidateQueries({ queryKey: ["admin", "conversation", path] });
          }
          void queryClient.invalidateQueries({ queryKey: inboxKey });
          if (updated.contact_id) void queryClient.invalidateQueries({ queryKey: leadsKey });
        })
        .catch((error: unknown) => {
          acknowledged.current = null;
          toast.error(actionErrorMessage(error));
        });
    }
    acknowledge();
    document.addEventListener("visibilitychange", acknowledge);
    return () => document.removeEventListener("visibilitychange", acknowledge);
  }, [thread, canEdit, query.isFetching, queryClient, path, onBack]);

  if (!thread || !query.data) {
    return (
      <div className="space-y-3 p-4">
        {onBack && (
          <div className="flex items-center justify-between md:hidden">
            <Button variant="ghost" size="xs" onClick={onBack}>
              <ArrowLeft className="size-4" /> Back to inbox
            </Button>
            {mobileAction}
          </div>
        )}
        {query.isError ? (
          <Alert variant="error">
            {errorMessage(query.error)}{" "}
            <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </Alert>
        ) : (
          <>
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-4/5" />
          </>
        )}
      </div>
    );
  }

  return (
    <div className={cn(styles.conversation, "flex h-full min-h-0 min-w-0 flex-col bg-surface")}>
      {onBack && (
        <ThreadHeader
          thread={thread}
          onBack={onBack}
          mobileAction={mobileAction}
          onMove={canEdit ? onMove : undefined}
        />
      )}
      {query.isRefetchError && <Alert variant="error">Could not refresh this conversation.</Alert>}
      <ol
        ref={history}
        aria-label="Conversation history"
        aria-live="polite"
        className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-6"
      >
        {query.data.messages.map((message) => (
          <Bubble key={message.id} message={message} name={thread.full_name} />
        ))}
      </ol>
      {canEdit &&
        (onBack && thread.trashed_at ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-background px-5 py-4 text-small text-text-muted">
            <span>Restore this conversation to reply.</span>
            {onMove && (
              <Button size="sm" variant="outline" onClick={() => onMove(thread)}>
                <Undo2 className="size-4" /> Restore
              </Button>
            )}
          </div>
        ) : (
          <ReplyBox key={path} path={path} email={thread.email} />
        ))}
    </div>
  );
}
