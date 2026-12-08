import type { JSONContent } from "@tiptap/react";

// Only Tiptap documents are structured content. Legacy text is never interpreted as HTML.
export function parseContent(
  value: string | JSONContent | null | undefined,
): JSONContent {
  if (value && typeof value === "object" && value.type === "doc") return value;
  const text = typeof value === "string" ? value : "";
  try {
    const parsed = JSON.parse(text);
    if (parsed?.type === "doc" && Array.isArray(parsed.content)) return parsed;
  } catch {
    /* Legacy plain text. */
  }
  return {
    type: "doc",
    content: text.split("\n").map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  };
}

export function serializeContent(value: JSONContent): string {
  return JSON.stringify(value);
}

export function contentText(value: string): string {
  const text = (node: JSONContent): string => {
    if (node.type === "text") return node.text ?? "";
    if (node.type === "hardBreak") return "\n";
    return (node.content ?? [])
      .map(text)
      .join(
        ["doc", "bulletList", "orderedList", "taskList"].includes(
          node.type ?? "",
        )
          ? "\n"
          : "",
      );
  };
  return text(parseContent(value));
}

export function hasContent(value: string): boolean {
  const hasImage = (node: JSONContent): boolean =>
    node.type === "image" || (node.content ?? []).some(hasImage);
  return contentText(value).trim().length > 0 || hasImage(parseContent(value));
}
