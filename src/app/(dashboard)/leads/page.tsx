"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpRight,
  Download,
  Mail,
  MailOpen,
  MessageSquare,
  Phone,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { LeadsTabs } from "@/components/dashboard/leads/leads-tabs";
import { PageHeader } from "@/components/dashboard/page-header";
import { usePermission } from "@/components/dashboard/session-context";
import { ConversationPanel, inboxKey } from "@/components/dashboard/inbox/conversation-panel";
import { UnreadDot } from "@/components/dashboard/inbox/unread-dot";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContactMessage } from "@/lib/api/schemas";
import { admin, adminPage } from "@/lib/client/api";
import { actionErrorMessage, errorMessage } from "@/lib/client/errors";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatTime } from "@/lib/utils/format";

type FilterTab = "all" | "unread" | "read";

export default function LeadsMessagesPage() {
  const queryClient = useQueryClient();
  const { canEdit } = usePermission("leads");

  const [search, setSearch] = React.useState("");
  const [filterTab, setFilterTab] = React.useState<FilterTab>("all");
  const [selectedMessage, setSelectedMessage] = React.useState<ContactMessage | null>(null);
  const [deleteMessageId, setDeleteMessageId] = React.useState<string | null>(null);

  const messagesQuery = useQuery({
    queryKey: ["admin", "leads", "messages", filterTab, search],
    queryFn: () =>
      adminPage<ContactMessage[]>("/leads/messages", {
        query: {
          search: search.trim(),
          is_read: filterTab === "unread" ? false : filterTab === "read" ? true : undefined,
          page_size: 100,
        },
      }),
  });

  const messages = messagesQuery.data?.data ?? [];
  const unreadCount = messages.filter((message) => !message.is_read).length;

  async function handleToggleRead(msg: ContactMessage) {
    try {
      const endpoint = msg.is_read
        ? `/leads/messages/${msg.id}/unread`
        : `/leads/messages/${msg.id}/read`;
      const updated = await admin<ContactMessage>(endpoint, { method: "POST" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
      void queryClient.invalidateQueries({ queryKey: inboxKey });
      if (selectedMessage?.id === msg.id) {
        setSelectedMessage(updated);
      }
      toast.success(msg.is_read ? "Marked as unread" : "Marked as read");
    } catch (err) {
      toast.error(actionErrorMessage(err));
    }
  }

  async function handleDeleteMessage(id: string) {
    try {
      await admin(`/leads/messages/${id}`, { method: "DELETE" });
      toast.success("Message deleted");
      void queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
      void queryClient.invalidateQueries({ queryKey: inboxKey });
      if (selectedMessage?.id === id) {
        setSelectedMessage(null);
      }
      setDeleteMessageId(null);
    } catch (err) {
      toast.error(actionErrorMessage(err));
    }
  }

  return (
    <>
      <PageHeader
        title="Contact queries & messages"
        description="Prospective client queries, contact form submissions, and general enquiries from the website."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href="/api/admin/leads/messages/export.csv" download>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </a>
          </Button>
        }
      />

      <LeadsTabs />

      <div className="space-y-6">
        {/* Search and Filters */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-sm">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <Input
              aria-label="Search enquiries"
              placeholder="Search sender, email or subject"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-small"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-small">
            {(["all", "unread", "read"] as const).map((tab) => (
              <Button
                key={tab}
                variant="control"
                size="none"
                type="button"
                aria-pressed={filterTab === tab}
                onClick={() => setFilterTab(tab)}
                className={cn(
                  "min-h-touch border-b-2 px-1 font-medium transition-colors",
                  filterTab === tab
                    ? "border-accent text-accent-subtle-foreground"
                    : "border-transparent text-text-muted hover:text-text",
                )}
              >
                {tab === "all" ? "All queries" : tab === "read" ? "Read" : "Unread"}
                {tab === "unread" && unreadCount > 0 && ` (${unreadCount})`}
              </Button>
            ))}
          </div>
        </div>

        {/* Message List */}
        {messagesQuery.isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-lg" />
            ))}
          </div>
        ) : messagesQuery.isError ? (
          <Alert variant="error">
            <AlertCircle className="h-4 w-4" />
            <span>{errorMessage(messagesQuery.error)}</span>
          </Alert>
        ) : messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-12 text-center">
            <MessageSquare className="mx-auto mb-2 h-8 w-8 text-text-muted" />
            <p className="text-small font-medium text-text">No contact form messages found</p>
            <p className="mt-1 text-caption text-text-muted">
              New website enquiries submitted through the contact form will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-white">
            {messages.map((m) => (
              <div
                key={m.id}
                className="flex flex-col gap-3 p-4 transition-colors hover:bg-surface motion-reduce:transition-none sm:flex-row sm:items-center sm:justify-between"
              >
                <Button
                  variant="control"
                  size="none"
                  type="button"
                  className="min-w-0 flex-1 cursor-pointer space-y-1 text-left [overflow-wrap:anywhere]"
                  onClick={() => setSelectedMessage(m)}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2 text-small font-semibold text-text">
                      {m.full_name}
                      <UnreadDot unread={!m.is_read} />
                    </span>
                    <span className="font-mono text-caption text-text-muted">{m.email}</span>
                    {m.phone && (
                      <span className="flex items-center gap-1 text-caption text-text-muted">
                        <Phone className="h-3 w-3" /> {m.phone}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-caption font-medium text-text">
                    {m.subject ?? "General Enquiry"}
                  </span>
                  <span className="line-clamp-2 text-caption leading-relaxed text-text-muted">
                    {m.message}
                  </span>
                </Button>

                <div className="flex shrink-0 items-center justify-between gap-3 text-caption sm:justify-end">
                  <div className="text-right font-mono text-[11px] text-text-muted">
                    <div>{formatDate(m.created_at, "short")}</div>
                    <div className="opacity-80">{formatTime(m.created_at)}</div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canEdit && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleToggleRead(m)}
                        title={m.is_read ? "Mark unread" : "Mark read"}
                      >
                        {m.is_read ? (
                          <Mail className="h-4 w-4" />
                        ) : (
                          <MailOpen className="h-4 w-4" />
                        )}
                      </Button>
                    )}

                    <Button variant="ghost" size="sm" asChild title="View full query">
                      <Link href={`/leads/messages/${m.id}`}>
                        <Search className="h-4 w-4" />
                      </Link>
                    </Button>

                    {canEdit && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-error-text hover:bg-error-bg"
                        onClick={() => setDeleteMessageId(m.id)}
                        title="Delete query"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Message Detail Sheet */}
      {selectedMessage && (
        <MessageDetailSheet
          message={selectedMessage}
          canEdit={canEdit}
          open={Boolean(selectedMessage)}
          onClose={() => setSelectedMessage(null)}
          onToggleRead={(message) => void handleToggleRead(message)}
          onDelete={() => setDeleteMessageId(selectedMessage.id)}
        />
      )}

      {/* Confirm Delete Message */}
      <ConfirmDialog
        open={Boolean(deleteMessageId)}
        onOpenChange={(open) => !open && setDeleteMessageId(null)}
        title="Delete message"
        description="Delete this enquiry and its conversation history? This cannot be undone."
        confirmLabel="Delete message"
        destructive
        onConfirm={async () => {
          if (deleteMessageId) await handleDeleteMessage(deleteMessageId);
        }}
      />
    </>
  );
}

function MessageDetailSheet({
  message: initial,
  canEdit,
  open,
  onClose,
  onToggleRead,
  onDelete,
}: {
  message: ContactMessage;
  canEdit: boolean;
  open: boolean;
  onClose: () => void;
  onToggleRead: (message: ContactMessage) => void;
  onDelete: () => void;
}) {
  const { data: message } = useQuery({
    queryKey: ["admin", "leads", "messages", initial.id],
    queryFn: () => admin<ContactMessage>(`/leads/messages/${initial.id}`),
    initialData: initial,
  });
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full max-w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        <SheetHeader className="shrink-0 border-b border-border p-5 pr-16">
          <SheetTitle className="[overflow-wrap:anywhere]">
            {message.subject ?? "Contact form enquiry"}
          </SheetTitle>
          <SheetDescription className="text-small [overflow-wrap:anywhere]">
            {message.full_name} · {message.email}
            {message.phone && (
              <>
                {" "}
                ·{" "}
                <a href={`tel:${message.phone}`} className="underline">
                  {message.phone}
                </a>
              </>
            )}
          </SheetDescription>
          <div className="flex flex-wrap items-center gap-2">
            <time className="mr-auto text-caption text-text-muted" dateTime={message.created_at}>
              {formatDate(message.created_at, "short")} · {formatTime(message.created_at)}
            </time>
            <Button variant="ghost" size="xs" asChild>
              <Link href={`/leads/messages/${message.id}`}>
                Full view <ArrowUpRight className="size-4" />
              </Link>
            </Button>
            {canEdit && (
              <>
                <Button variant="outline" size="xs" onClick={() => onToggleRead(message)}>
                  {message.is_read ? "Mark unread" : "Mark read"}
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  className="text-error-text"
                  aria-label="Delete enquiry"
                  onClick={onDelete}
                >
                  <Trash2 className="size-4" />
                </Button>
              </>
            )}
          </div>
        </SheetHeader>
        <div className="min-h-96 flex-1">
          <ConversationPanel key={message.id} id={message.id} canEdit={canEdit} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
