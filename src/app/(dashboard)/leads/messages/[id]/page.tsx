"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Mail, MailOpen, Phone, Trash2, User } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { PageHeader } from "@/components/dashboard/page-header";
import { usePermission } from "@/components/dashboard/session-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContactMessage } from "@/lib/api/schemas";
import { admin } from "@/lib/client/api";
import { actionErrorMessage, errorMessage } from "@/lib/client/errors";
import { ConversationPanel, inboxKey } from "@/components/dashboard/inbox/conversation-panel";
import { formatDate, formatTime } from "@/lib/utils/format";

export default function MessageDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { canEdit } = usePermission("leads");

  const id = typeof params.id === "string" ? params.id : "";
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const query = useQuery({
    queryKey: ["admin", "leads", "messages", id],
    queryFn: () => admin<ContactMessage>(`/leads/messages/${id}`),
    enabled: Boolean(id),
  });

  const message = query.data;

  async function handleToggleRead() {
    if (!message) return;
    try {
      const endpoint = message.is_read
        ? `/leads/messages/${message.id}/unread`
        : `/leads/messages/${message.id}/read`;
      await admin<ContactMessage>(endpoint, { method: "POST" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
      void queryClient.invalidateQueries({ queryKey: inboxKey });
      toast.success(message.is_read ? "Marked as unread" : "Marked as read");
    } catch (err) {
      toast.error(actionErrorMessage(err));
    }
  }

  async function handleDelete() {
    if (!message) return;
    try {
      await admin(`/leads/messages/${message.id}`, { method: "DELETE" });
      toast.success("Message deleted");
      void queryClient.invalidateQueries({ queryKey: ["admin", "leads"] });
      void queryClient.invalidateQueries({ queryKey: inboxKey });
      router.push("/leads");
    } catch (err) {
      toast.error(actionErrorMessage(err));
    }
  }

  if (query.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-60 w-full rounded-xl" />
      </div>
    );
  }

  if (query.isError || !message) {
    return (
      <div className="max-w-2xl space-y-6">
        <Alert variant="error">
          <AlertCircle className="h-4 w-4" />
          <span>{query.error ? errorMessage(query.error) : "Message could not be found."}</span>
        </Alert>

        <Button asChild variant="outline">
          <Link href="/leads">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to contact enquiries
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-text-muted hover:text-text">
          <Link href="/leads">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to all enquiries
          </Link>
        </Button>
      </div>

      <PageHeader
        className="[overflow-wrap:anywhere]"
        title={message.subject ?? "Contact form enquiry"}
        description={`Submitted on ${formatDate(message.created_at, "long")} at ${formatTime(message.created_at)}`}
        actions={
          canEdit && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void handleToggleRead()}>
                {message.is_read ? (
                  <>
                    <Mail className="mr-1.5 h-3.5 w-3.5" /> Mark unread
                  </>
                ) : (
                  <>
                    <MailOpen className="mr-1.5 h-3.5 w-3.5" /> Mark read
                  </>
                )}
              </Button>

              <Button
                variant="ghost"
                size="sm"
                className="text-error-text hover:bg-error-bg"
                aria-label="Delete enquiry"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          )
        }
      />

      <div className="space-y-6">
        {/* Contact Information Card */}
        <div className="space-y-3 rounded-xl border border-border bg-white p-5 text-small">
          <h3 className="text-caption font-semibold tracking-wider text-text uppercase">
            Sender details
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <span className="flex items-center gap-1 text-caption text-text-muted">
                <User className="h-3 w-3" /> Name
              </span>
              <p className="font-medium [overflow-wrap:anywhere] text-text">{message.full_name}</p>
            </div>

            <div className="space-y-1">
              <span className="flex items-center gap-1 text-caption text-text-muted">
                <Mail className="h-3 w-3" /> Email
              </span>
              <span className="block break-all text-primary">{message.email}</span>
            </div>

            <div className="space-y-1">
              <span className="flex items-center gap-1 text-caption text-text-muted">
                <Phone className="h-3 w-3" /> Phone
              </span>
              {message.phone ? (
                <a
                  href={`tel:${message.phone}`}
                  className="block truncate font-mono text-text hover:underline"
                >
                  {message.phone}
                </a>
              ) : (
                <p className="text-caption text-text-muted italic">Not provided</p>
              )}
            </div>
          </div>
        </div>

        <div className="h-[calc(100dvh-26rem)] min-h-[28rem] overflow-hidden rounded-xl border border-border">
          <ConversationPanel key={message.id} id={message.id} canEdit={canEdit} />
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete enquiry"
        description="Delete this enquiry and its conversation history? This cannot be undone."
        confirmLabel="Delete message"
        destructive
        onConfirm={handleDelete}
      />
    </>
  );
}
