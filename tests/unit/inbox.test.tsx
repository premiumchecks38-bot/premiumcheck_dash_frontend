import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ConversationPanel } from "@/components/dashboard/inbox/conversation-panel";
import { InboxView } from "@/components/dashboard/inbox/inbox-view";
import type { Conversation, ThreadSummary } from "@/lib/api/schemas";
import { admin } from "@/lib/client/api";

vi.mock(import("@/lib/client/api"), async (importOriginal) => ({
  ...(await importOriginal()),
  admin: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const thread: ThreadSummary = {
  id: "thread-1",
  contact_id: null,
  email: "oliver@example.com",
  full_name: "Oliver Bennett",
  subject: "Friday inspection",
  preview: "What time?",
  last_activity_at: "2026-12-21T10:00:00Z",
  last_incoming_id: "mail-1",
  trashed_at: null,
  is_read: false,
};
const conversation: Conversation = {
  thread,
  messages: [
    {
      id: "mail-1",
      body: "What time?",
      mailbox: "info@premiumchecks.co.uk",
      attachment_names: [],
      status: null,
      created_at: thread.last_activity_at,
    },
  ],
};

function mount(element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}

afterEach(() => vi.resetAllMocks());

it("toggles the full workspace without losing the current conversation or draft", async () => {
  vi.mocked(admin).mockImplementation(async (path) =>
    path === "/inbox"
      ? { threads: [thread], unread: 1, meta: { total_pages: 1 }, receiving_configured: true }
      : { ...conversation, thread: { ...thread, is_read: true } },
  );
  const { container } = mount(<InboxView />);
  const workspace = container.querySelector("[data-workspace]");
  fireEvent.click(screen.getByRole("button", { name: "Enter full screen" }));
  expect(workspace?.getAttribute("data-workspace")).toBe("fullscreen");
  fireEvent.click(await screen.findByRole("button", { name: /Oliver Bennett/ }));
  const draft = await screen.findByRole("textbox", { name: "Reply to oliver@example.com" });
  fireEvent.change(draft, { target: { value: "Friday morning works." } });
  fireEvent.keyDown(draft, { key: "Escape" });
  expect(workspace?.getAttribute("data-workspace")).toBe("inbox");
  expect(screen.getByDisplayValue("Friday morning works.")).toBe(draft);
});

it("keeps unopened email unread and acknowledges the displayed message on open", async () => {
  let current = thread;
  vi.mocked(admin).mockImplementation(async (path) => {
    if (path === "/inbox") {
      return {
        threads: [current],
        unread: current.is_read ? 0 : 1,
        meta: { total_pages: 1 },
        receiving_configured: true,
      };
    }
    if (path === "/inbox/thread-1/read") {
      current = { ...current, is_read: true };
      return current;
    }
    return { ...conversation, thread: current };
  });
  mount(<InboxView />);
  const row = await screen.findByRole("button", { name: /Oliver Bennett/ });
  expect(row.getAttribute("data-unread")).toBe("true");
  expect(screen.getByRole("img", { name: "Unread" })).toBeTruthy();
  expect(row.className).not.toMatch(/bg-(error|success)/);
  expect(admin).toHaveBeenCalledTimes(1);
  fireEvent.click(row);
  await waitFor(() => expect(row.getAttribute("data-unread")).toBe("false"));
  expect(screen.queryByRole("img", { name: "Unread" })).toBeNull();
  expect(admin).toHaveBeenCalledWith("/inbox/thread-1/read", {
    json: { last_incoming_id: "mail-1" },
  });
  expect(screen.getByRole("textbox", { name: "Reply to oliver@example.com" })).toBeTruthy();
});

it("prevents a view-only user from marking an enquiry read or sending", async () => {
  vi.mocked(admin).mockResolvedValue(conversation);
  mount(<ConversationPanel id="enquiry" canEdit={false} />);
  await screen.findByText("What time?");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(admin).toHaveBeenCalledTimes(1);
  expect(admin).toHaveBeenCalledWith("/leads/messages/enquiry/conversation", expect.anything());
});

it("keeps an unsent enquiry draft and reuses its request ID after a network error", async () => {
  const payloads: unknown[] = [];
  vi.mocked(admin).mockImplementation(async (path, options) => {
    if (path === "/leads/messages/enquiry/conversation/reply") {
      payloads.push(options?.json);
      if (payloads.length === 1) throw new Error("Network error");
      return { status: "queued" };
    }
    return { ...conversation, thread: { ...thread, is_read: true } };
  });
  mount(<ConversationPanel id="enquiry" canEdit />);
  const draft = await screen.findByRole("textbox");
  const send = screen.getByRole("button", { name: "Send reply" });
  fireEvent.change(draft, { target: { value: "  10 am  " } });
  fireEvent.click(send);
  await waitFor(() => expect(payloads).toHaveLength(1));
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false));
  expect((draft as HTMLTextAreaElement).value).toBe("  10 am  ");
  fireEvent.click(send);
  await waitFor(() => expect(payloads).toHaveLength(2));
  expect(payloads[0]).toEqual({ body: "10 am", request_id: expect.any(String) });
  expect(payloads[1]).toEqual(payloads[0]);
  await waitFor(() => expect((draft as HTMLTextAreaElement).value).toBe(""));
});

it("starts a read conversation from teams and retries only the same email after errors", async () => {
  const payloads: unknown[] = [];
  const sent = {
    ...thread,
    email: "new@example.com",
    full_name: "new@example.com",
    last_incoming_id: null,
    is_read: true,
  };
  vi.mocked(admin).mockImplementation(async (path, options) => {
    if (path === "/inbox/compose") {
      payloads.push(options?.json);
      if (payloads.length === 1) throw new Error("Connection lost");
      return sent;
    }
    if (path === "/inbox") {
      return {
        threads: payloads.length > 1 ? [sent] : [],
        unread: 0,
        meta: { total_pages: 1 },
        receiving_configured: true,
      };
    }
    return { thread: sent, messages: [] };
  });
  mount(<InboxView />);
  fireEvent.click(screen.getByRole("button", { name: "New email" }));
  expect(screen.getByRole("combobox", { name: "From" }).textContent).toContain(
    "teams@premiumchecks.co.uk",
  );
  const submit = screen.getByRole("button", { name: "Send email" });
  expect(submit.hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByLabelText("To"), { target: { value: "new@example.com" } });
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: " Friday inspection " } });
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "  Free on Friday?  " } });
  fireEvent.click(submit);
  await screen.findByRole("alert");
  expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe(
    "  Free on Friday?  ",
  );
  fireEvent.click(submit);
  await screen.findByRole("textbox", { name: "Reply to new@example.com" });
  expect(payloads).toHaveLength(2);
  expect(payloads[0]).toEqual({
    sender: "teams@premiumchecks.co.uk",
    to: "new@example.com",
    subject: "Friday inspection",
    body: "Free on Friday?",
    request_id: expect.any(String),
  });
  expect(payloads[1]).toEqual(payloads[0]);
  expect(admin).not.toHaveBeenCalledWith("/inbox/thread-1/read", expect.anything());
});

it("requires confirmation, moves unopened mail to Trash and restores it without marking it read", async () => {
  let current = thread;
  vi.mocked(admin).mockImplementation(async (path, options) => {
    if (path === "/inbox") {
      const visible = Boolean(options?.query?.trashed) === Boolean(current.trashed_at);
      return {
        threads: visible ? [current] : [],
        unread: visible ? 1 : 0,
        meta: { total_pages: 1 },
        receiving_configured: true,
      };
    }
    if (path.endsWith("/trash") || path.endsWith("/restore")) {
      current = {
        ...current,
        trashed_at: path.endsWith("/trash") ? thread.last_activity_at : null,
      };
      return current;
    }
    return { ...conversation, thread: current };
  });
  mount(<InboxView />);
  const remove = await screen.findByRole("button", { name: /Delete conversation Friday/ });
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(current.trashed_at).toBeNull();
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole("button", { name: "Move to Trash" }));
  await screen.findByText("No conversations yet");
  expect(admin).toHaveBeenCalledWith("/inbox/thread-1/trash", {
    json: { last_activity_at: thread.last_activity_at },
  });
  fireEvent.click(screen.getByRole("button", { name: "Trash" }));
  fireEvent.click(await screen.findByRole("button", { name: /Oliver Bennett/ }));
  await screen.findByText("Restore this conversation to reply.");
  expect(screen.queryByRole("textbox", { name: /Reply to/ })).toBeNull();
  expect(admin).not.toHaveBeenCalledWith("/inbox/thread-1/read", expect.anything());
  fireEvent.click(screen.getByRole("button", { name: "Restore" }));
  await screen.findByText("Trash is empty");
  expect(admin).toHaveBeenCalledWith("/inbox/thread-1/restore", { method: "POST" });
  fireEvent.click(screen.getByRole("button", { name: "All" }));
  expect(
    (await screen.findByRole("button", { name: /Oliver Bennett/ })).getAttribute("data-unread"),
  ).toBe("true");
});
