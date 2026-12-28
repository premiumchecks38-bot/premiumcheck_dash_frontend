"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Inbox,
  Mail,
  MailOpen,
  Maximize2,
  MessageSquareText,
  Minimize2,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { InboxPage, ThreadSummary } from "@/lib/api/schemas";
import { admin } from "@/lib/client/api";
import { actionErrorMessage, errorMessage } from "@/lib/client/errors";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatTime } from "@/lib/utils/format";

import { ComposeDialog } from "./compose-email";
import { ConversationPanel, inboxKey, TrashAction } from "./conversation-panel";
import styles from "./inbox.module.css";
import { replyText } from "./reply-text";
import { UnreadDot } from "./unread-dot";

const filters = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "email", label: "Email" },
  { id: "contact", label: "Enquiries" },
  { id: "trash", label: "Trash" },
] as const;
type Filter = (typeof filters)[number]["id"];

function ThreadRow({
  thread,
  selected,
  onOpen,
}: {
  thread: ThreadSummary;
  selected: boolean;
  onOpen: () => void;
}) {
  const unread = !thread.is_read;
  const date = thread.last_activity_at;
  const today = formatDate(new Date()) === formatDate(date);
  return (
    <Button
      variant="control"
      size="none"
      type="button"
      onClick={onOpen}
      aria-current={selected ? "true" : undefined}
      data-unread={unread}
      className={cn(
        "flex w-full items-start py-4 pr-12 pl-5 text-left transition-colors duration-normal ease-standard hover:bg-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring motion-reduce:transition-none",
        selected && "bg-surface-alt hover:bg-surface-alt",
      )}
    >
      <span className="block min-w-0 flex-1 space-y-1">
        <span className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-heading text-small font-semibold text-primary">
              {thread.full_name}
            </span>
            <UnreadDot unread={unread} />
          </span>
          <time
            className="shrink-0 text-caption text-text-muted tabular-nums"
            dateTime={date}
            title={formatDate(date) + " " + formatTime(date)}
          >
            {today ? formatTime(date) : formatDate(date, "short")}
          </time>
        </span>
        <span className="flex items-center gap-1.5 text-small text-text">
          {thread.contact_id ? (
            <MessageSquareText
              aria-label="Contact enquiry"
              className="size-3.5 shrink-0 text-text-subtle"
            />
          ) : (
            <Mail aria-label="Email" className="size-3.5 shrink-0 text-text-subtle" />
          )}
          <span className="truncate">{thread.subject}</span>
        </span>
        <span className="block truncate text-small text-text-muted">
          {thread.preview.startsWith("You: ") ? thread.preview : replyText(thread.preview)}
        </span>
      </span>
    </Button>
  );
}

export function InboxView() {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [term, setTerm] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState<ThreadSummary | null>(null);
  const [fullscreen, setFullscreen] = React.useState(false);
  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!fullscreen) return;
    function exit(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector('[role="dialog"]')
      )
        setFullscreen(false);
    }
    document.addEventListener("keydown", exit);
    return () => document.removeEventListener("keydown", exit);
  }, [fullscreen]);
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const query = useQuery({
    queryKey: [...inboxKey, filter, term, page],
    queryFn: ({ signal }) =>
      admin<InboxPage>("/inbox", {
        signal,
        query: {
          page,
          page_size: 30,
          search: term,
          unread: filter === "unread" || undefined,
          trashed: filter === "trash" || undefined,
          source: filter === "contact" || filter === "email" ? filter : undefined,
        },
      }),
    refetchInterval: 30000,
  });
  const data = query.data;
  const pages = data?.meta.total_pages ?? 0;
  const busy = query.isFetching;

  function changePage(next: number) {
    setPage(next);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  function openSent(thread: ThreadSummary) {
    setSearch("");
    setTerm("");
    setFilter("all");
    changePage(1);
    setSelected(thread.id);
    void queryClient.invalidateQueries({ queryKey: inboxKey });
  }

  const move = useMutation({
    mutationFn: (thread: ThreadSummary) =>
      thread.trashed_at
        ? admin<ThreadSummary>(`/inbox/${thread.id}/restore`, { method: "POST" })
        : admin<ThreadSummary>(`/inbox/${thread.id}/trash`, {
            json: { last_activity_at: thread.last_activity_at },
          }),
    onSuccess: (updated) => {
      setSelected((id) => (id === updated.id ? null : id));
      if (data?.threads.length === 1 && page > 1) changePage(page - 1);
      toast.success(updated.trashed_at ? "Moved to Trash" : "Conversation restored");
    },
    onError: (error) => toast.error(actionErrorMessage(error)),
    onSettled: async (_, __, thread) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: inboxKey }),
        queryClient.invalidateQueries({
          queryKey: ["admin", "conversation", "/inbox/" + thread.id],
        }),
      ]);
    },
  });

  function moveThread(thread: ThreadSummary) {
    if (move.isPending) return;
    if (thread.trashed_at) move.mutate(thread);
    else setDeleting(thread);
  }

  function refresh() {
    void query.refetch();
    if (selected)
      void queryClient.invalidateQueries({
        queryKey: ["admin", "conversation", "/inbox/" + selected],
      });
  }

  const screenLabel = fullscreen ? "Exit full screen" : "Enter full screen";
  const screenButton = (
    <Button
      type="button"
      variant="ghost"
      size="none"
      className="size-10 shrink-0 rounded-md text-text-muted hover:text-text"
      onClick={() => setFullscreen((value) => !value)}
      aria-label={screenLabel}
      title={fullscreen ? "Exit full screen (Esc)" : screenLabel}
    >
      {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
    </Button>
  );

  return (
    <div
      data-workspace={fullscreen ? "fullscreen" : "inbox"}
      className={cn(styles.workspace, "flex h-full min-h-0 flex-col overflow-hidden bg-background")}
    >
      {query.isRefetchError && (
        <Alert variant="error">Could not refresh the inbox. Try again.</Alert>
      )}
      {data && !data.receiving_configured && (
        <div
          role="status"
          className="shrink-0 border-b border-border bg-status-pending-bg px-4 py-2 text-small text-status-pending-text"
        >
          Incoming email is not connected yet. Website enquiries are available here.
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] md:grid-cols-[clamp(20rem,34%,28rem)_minmax(0,1fr)]">
        <section
          aria-label="Inbox"
          className={cn(
            styles.list,
            "min-h-0 min-w-0 flex-col border-border md:flex md:border-r",
            selected ? "hidden" : "flex",
          )}
        >
          <div className="min-h-20 shrink-0 px-3 py-3 pl-5">
            <div className="flex items-center gap-1">
              <h1 className="min-w-0 flex-1 font-heading text-h3 font-bold tracking-tight text-primary">
                {filter === "trash" ? "Trash" : "Email"}
              </h1>
              <ComposeDialog onSent={openSent} />
              <Button
                variant="ghost"
                size="none"
                className="size-10 shrink-0 rounded-md text-text-muted hover:text-text"
                onClick={refresh}
                disabled={busy}
                aria-label="Refresh inbox"
                title="Refresh inbox"
              >
                <RefreshCw className={cn("size-4", busy && "motion-safe:animate-spin")} />
              </Button>
              {screenButton}
            </div>
            <p className="truncate text-small text-text-muted">info@premiumchecks.co.uk</p>
          </div>
          <div className="shrink-0 border-b border-border">
            <div className="relative mx-4">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-subtle" />
              <Input
                aria-label="Search conversations"
                className="h-10 min-h-10 bg-surface pl-10 text-body shadow-none sm:text-small"
                placeholder="Search conversations"
                type="search"
                maxLength={200}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div
              className="mt-1.5 flex items-center justify-between gap-1 overflow-x-auto px-4"
              role="group"
              aria-label="Filter conversations"
            >
              {filters.map(({ id, label }) => (
                <Button
                  variant="control"
                  size="none"
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  aria-label={id === "trash" ? label : undefined}
                  title={id === "trash" ? label : undefined}
                  onClick={() => {
                    if ((filter === "trash") !== (id === "trash")) setSelected(null);
                    setFilter(id);
                    changePage(1);
                  }}
                  className={cn(
                    "relative inline-flex min-h-touch shrink-0 items-center px-1 text-small font-medium transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-center after:bg-accent after:transition-transform after:duration-normal after:ease-standard motion-reduce:transition-none",
                    filter === id
                      ? "text-accent-subtle-foreground after:scale-x-100"
                      : "text-text-muted after:scale-x-0 hover:text-text",
                  )}
                >
                  {id === "trash" ? <Trash2 className="size-4" aria-hidden="true" /> : label}
                  {id === "unread" &&
                    filter !== "trash" &&
                    data &&
                    data.unread > 0 &&
                    ` (${data.unread})`}
                </Button>
              ))}
            </div>
          </div>
          <div
            ref={listRef}
            className="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain"
          >
            {query.isLoading ? (
              <div className="space-y-4 p-4">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-20 w-full rounded-xl" />
                ))}
              </div>
            ) : query.isError && !data ? (
              <div className="p-4">
                <Alert variant="error">{errorMessage(query.error)}</Alert>
              </div>
            ) : data?.threads.length ? (
              data.threads.map((thread) => (
                <div key={thread.id} className="relative">
                  <ThreadRow
                    thread={thread}
                    selected={thread.id === selected}
                    onOpen={() => setSelected(thread.id)}
                  />
                  <TrashAction thread={thread} onMove={moveThread} compact />
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center gap-2 px-4 py-14 text-center text-small text-text-muted">
                <Inbox className="size-7 text-text-subtle" />
                <span>
                  {term
                    ? "No matching conversations"
                    : filter === "unread"
                      ? "No unread messages"
                      : filter === "trash"
                        ? "Trash is empty"
                        : "No conversations yet"}
                </span>
                {(term || filter !== "all") && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      if (filter === "trash") setSelected(null);
                      setFilter("all");
                      changePage(1);
                    }}
                  >
                    Show all
                  </Button>
                )}
              </div>
            )}
          </div>
          {data && (pages > 1 || page > 1) && (
            <div className="flex items-center justify-between border-t border-border px-3 py-2 text-caption text-text-muted">
              <Button
                size="xs"
                variant="ghost"
                className="px-2"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => changePage(page - 1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span>
                Page {page} of {Math.max(page, pages)}
              </span>
              <Button
                size="xs"
                variant="ghost"
                className="px-2"
                aria-label="Next page"
                disabled={page >= pages}
                onClick={() => changePage(page + 1)}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </section>
        <section
          aria-label="Email conversation"
          className={cn(
            "min-h-0 min-w-0 overflow-hidden bg-surface",
            !selected && "hidden md:block",
          )}
        >
          {selected ? (
            <ConversationPanel
              key={selected}
              id={selected}
              canEdit
              mobileAction={screenButton}
              onBack={() => setSelected(null)}
              onMove={moveThread}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center motion-safe:animate-fade-in">
              <MailOpen className="mb-2 size-9 text-text-subtle" strokeWidth={1.5} />
              <h2 className="font-heading text-h4 font-semibold text-primary">
                Select a conversation
              </h2>
              <p className="max-w-xs text-small leading-relaxed text-text-muted">
                {filter === "trash"
                  ? "Open a deleted conversation to read it or restore it to your inbox."
                  : "Open an email or website enquiry to read the full history and reply."}
              </p>
            </div>
          )}
        </section>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Move conversation to Trash?"
        description={
          <span className="[overflow-wrap:anywhere]">
            {deleting?.subject} will move to Trash for everyone. You can restore it later.
            {deleting?.contact_id
              ? " The original enquiry will stay in Leads."
              : " Gmail copies will stay in Gmail."}
          </span>
        }
        confirmLabel="Move to Trash"
        onConfirm={async () => {
          if (deleting) await move.mutateAsync(deleting).catch(() => undefined);
        }}
      />
    </div>
  );
}
