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

export function imageUploadError(file: {
  size: number;
  type: string;
}): string | null {
  if (!file.size) return "The image is empty.";
  if (file.size > 10 * 1024 * 1024) return "Images must be at most 10MB.";
  if (
    !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(file.type)
  )
    return "Choose a PNG, JPEG, GIF, or WebP image.";
  return null;
}

function mapImages(
  value: string | JSONContent | undefined,
  transform: (attrs: Record<string, any>) => Record<string, any>,
): JSONContent {
  const visit = (node: JSONContent): JSONContent => ({
    ...node,
    ...(node.type === "image" ? { attrs: transform(node.attrs ?? {}) } : {}),
    ...(node.content ? { content: node.content.map(visit) } : {}),
  });
  return visit(parseContent(value));
}

export function serializeContent(value: JSONContent): string {
  return JSON.stringify(
    mapImages(value, (attrs) =>
      attrs.assetId ? { ...attrs, src: `cid:${attrs.assetId}` } : attrs,
    ),
  );
}

export function contentAssetIds(value: string): string[] {
  const ids = new Set<string>();
  mapImages(value, (attrs) => {
    if (typeof attrs.assetId === "string" && attrs.assetId)
      ids.add(attrs.assetId);
    return attrs;
  });
  return [...ids];
}

export function resolveContentImages(
  value: string | JSONContent | undefined,
  urls: Map<string, string>,
): JSONContent {
  return mapImages(value, (attrs) =>
    attrs.assetId ? { ...attrs, src: urls.get(attrs.assetId) ?? "" } : attrs,
  );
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
