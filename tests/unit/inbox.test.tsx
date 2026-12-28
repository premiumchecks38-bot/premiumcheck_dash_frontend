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
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const thread: ThreadSummary = {
  id: "thread-1",
  contact_id: null,
  email: "oliver@example.com",
  full_name: "Oliver Bennett",
  subject: "Friday inspection",
  preview: "What time?",
  last_activity_at: "2026-12-21T10:00:00Z",
  last_incoming_id: "mail-1",
  is_read: false,
};
const conversation: Conversation = {
  thread,
  messages: [
    {
      id: thread.last_incoming_id,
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
  fireEvent.click(await screen.findByRole("button", { name: /Friday inspection/ }));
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
  const row = await screen.findByRole("button", { name: /Friday inspection/ });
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
