import { createSsuParamQuery } from "../queryFactory";
import { createContentMutation } from "./content";
import { releaseNoteView } from "./contentModel";
import type { ContentItem, ContentList } from "./contentModel";

export interface useReleaseNotesProps {
  includeDrafts?: boolean;
}
const useReleaseNotesQuery = createSsuParamQuery<
  boolean,
  ContentList,
  ContentList & { items: ReturnType<typeof releaseNoteView>[] }
>({
  queryKey: (drafts) => [
    "releasenotes",
    "list",
    drafts ? "drafts" : "published",
  ],
  urlSegments: (drafts) => [
    drafts
      ? "content?type=ReleaseNote"
      : "content?type=ReleaseNote&status=Published",
  ],
  select: (data) => ({
    ...data,
    items: data.items
      .map(releaseNoteView)
      .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)),
  }),
});
export function useReleaseNotes({ includeDrafts }: useReleaseNotesProps = {}) {
  return useReleaseNotesQuery(includeDrafts === true);
}
export const useReleaseNote = createSsuParamQuery<
  string,
  ContentItem,
  ReturnType<typeof releaseNoteView>
>({
  queryKey: (id) => ["releasenotes", "details", id],
  urlSegments: (id) => ["content", id],
  select: releaseNoteView,
});
export const useDeleteReleaseNote = createContentMutation<{ id: string }>({
  method: "DELETE",
  id: (data) => data.id,
});
