import type {
  ContentItem,
  ContentType,
} from "@/state/remote/queries/contentModel";
import { parseContent } from "./content";

export function initialEditorState(type: ContentType, item?: ContentItem) {
  const date = item?.date
    ? new Date(item.date)
    : new Date(Date.now() + (type === "News" ? 14 * 86400000 : 0));
  // Event inputs display local time, while news/release dates are calendar dates.
  const day =
    type === "Event"
      ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
          2,
          "0",
        )}-${String(date.getDate()).padStart(2, "0")}`
      : date.toISOString().slice(0, 10);
  return {
    title: item?.title ?? "",
    content: JSON.stringify(parseContent(item?.content)),
    date: day,
    time: item
      ? `${String(date.getHours()).padStart(2, "0")}:${String(
          date.getMinutes(),
        ).padStart(2, "0")}`
      : "09:00",
    status: item?.status ?? "Draft",
    frontpageSummary: item?.frontpageSummary ?? "",
    attachments: item?.attachments ?? [],
  };
}
export type EditorState = ReturnType<typeof initialEditorState>;

// Tiptap adds default/null attributes on mount; those are not user edits.
export function editorSnapshot(state: EditorState) {
  const normalize = (value: any): any => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .flatMap((key) => {
            const normalized = normalize(value[key]);
            if (
              normalized == null ||
              (key === "attrs" && Object.keys(normalized).length === 0)
            )
              return [];
            return [[key, normalized]];
          }),
      );
    }
    return value;
  };
  return JSON.stringify(
    normalize({ ...state, content: parseContent(state.content) }),
  );
}

export function editorPayload(
  type: ContentType,
  state: EditorState,
  creating = false,
) {
  return {
    ...(creating ? { type } : {}),
    title: state.title.trim(),
    content: state.content,
    date:
      type === "Event"
        ? new Date(`${state.date}T${state.time}:00`).toISOString()
        : new Date(state.date).toISOString(),
    // Only list actions change publication; editor saves preserve the loaded status.
    status: creating ? "Draft" : state.status ?? "Draft",
    ...(type === "News"
      ? { frontpageSummary: state.frontpageSummary.trim() || null }
      : {}),
    ...(type === "Event"
      ? {
          attachments: state.attachments
            .filter((a) => a.url.trim())
            .map((a) => ({
              ...(a.id ? { id: a.id } : {}),
              url: a.url,
              type: a.type,
              ...(a.description !== undefined
                ? { description: a.description }
                : {}),
            })),
        }
      : {}),
  };
}
