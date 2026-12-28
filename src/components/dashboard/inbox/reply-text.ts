// Gmail and Apple Mail can wrap the sender and "wrote:" across several lines.
// Stop at blank lines or a second "On" so the customer's own paragraph stays intact.
const attribution = /^[ \t]*On\b[^\n]*(?:\n(?![ \t]*(?:On\b|>))[^\n]+){0,4}?\bwrote:[ \t]*$/im;
const originalMessage =
  /^[ \t]*(?:-{2,}\s*Original Message\s*-{2,}|(?:_{5,}\n)?From:[^\n]+\n[ \t]*Sent:)/im;

/** Strip mail-client history for display only. Keep answers between quoted lines. */
export function replyText(body: string) {
  let text = body.replace(/\r\n?/g, "\n");
  const original = text.search(originalMessage);
  if (original >= 0) text = text.slice(0, original);

  const header = attribution.exec(text);
  if (header) {
    const rest = text.slice(header.index + header[0].length).trimStart();
    // HTML-only messages can include a copy of the original without quote markers.
    text = text.slice(0, header.index) + (rest.startsWith(">") ? rest : "");
  }
  return text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith(">"))
    .join("\n")
    .trim();
}
