import type { Message, TimelineEntry } from "./types";

/** Retain the newest receipt. Tied live events have stream order only within the live stream. */
export function mergeMessageReceipt(current: Message | undefined, incoming: Message, live: boolean, currentHydrated = false): Message {
  if (!current) return incoming;
  const before = current.receipt_at ?? current.created_at;
  const after = incoming.receipt_at ?? incoming.created_at;
  if (after !== before) return after > before ? incoming : current;
  if (live && !currentHydrated) return incoming;
  const rank = (message: Message) => {
    if (message.receipt === "read") return 3;
    if (message.receipt === "submitted") return 2;
    if (message.receipt === "accepted") return 1;
    return 0;
  };
  const order = rank(incoming) - rank(current);
  if (order !== 0) return order > 0 ? incoming : current;
  return live ? incoming : current;
}

/** Delivery means the process accepted/submitted it, not that the agent read it. */
export function ownerDeliveryLabel(message: Message, time: (at: number) => string): string {
  if (message.receipt === "stalled") return "not delivered, retry";
  if (message.receipt === "unconfirmed") return "delivery uncertain";
  if (message.receipt === "menu_wait") return "waiting for menu to close";
  if (message.receipt === "dispatching") return "sending";
  if (message.state === "queued") return "queued";
  if (message.state === "failed") return "failed";
  if (message.receipt === "submitted") return `delivered ${time(message.receipt_at ?? message.delivered_at ?? message.created_at)}`;
  if (message.receipt === "read") return "read";
  if (message.receipt === "accepted") return "accepted";
  return "sending";
}

/** Pending mail belongs in the conversation, deduplicated against its durable entry. */
export function withPendingOwnerMessages(entries: TimelineEntry[], messages: Message[], agentId: string): TimelineEntry[] {
  const shown = new Set(entries.map((e) => e.meta?.message_id));
  const pending: TimelineEntry[] = messages.filter((m) => m.from === "owner" && m.to === agentId && !shown.has(m.id) &&
    (m.state === "queued" || m.state === "sending" || m.state === "failed" || ["dispatching", "menu_wait", "stalled", "unconfirmed"].includes(m.receipt ?? "")))
    .map((m, i) => ({ seq: -i - 1, agent_id: agentId, at: m.created_at, kind: "user", text: m.body, meta: { from: "owner", message_id: m.id }, thread_id: m.thread_id }));
  return pending.length ? [...entries, ...pending].sort((a, b) => a.at - b.at) : entries;
}
