import { cn } from "@/lib/utils/cn";

/** Reserve the space so opening a conversation never moves the sender's name. */
export function UnreadDot({ unread }: { unread: boolean }) {
  return (
    <span
      role="img"
      aria-label="Unread"
      aria-hidden={!unread}
      className={cn(
        "inline-block size-2 shrink-0 rounded-full bg-error-text transition-[opacity,scale] duration-normal ease-standard motion-reduce:transition-none",
        unread ? "scale-100 opacity-100" : "scale-0 opacity-0",
      )}
    />
  );
}
