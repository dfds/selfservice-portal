import { createSsuParamQuery } from "../queryFactory";
import { createContentMutation } from "./content";
import { contentPayload, releaseNoteView } from "./contentModel";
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
export const useCreateReleaseNote = createContentMutation<{ payload: any }>({
  method: "POST",
  payload: (data) => contentPayload("ReleaseNote", data.payload, true),
});
const useUpdateReleaseNoteMutation = createContentMutation<{
  id: string;
  payload: any;
}>({
  method: "PATCH",
  id: (data) => data.id,
  payload: (data) => contentPayload("ReleaseNote", data.payload),
});
export function useUpdateReleaseNote(id: string) {
  const mutation = useUpdateReleaseNoteMutation();
  return {
    ...mutation,
    mutate: (
      data: { payload: any },
      options?: Parameters<typeof mutation.mutate>[1],
    ) => mutation.mutate({ ...data, id }, options),
    mutateAsync: (
      data: { payload: any },
      options?: Parameters<typeof mutation.mutateAsync>[1],
    ) => mutation.mutateAsync({ ...data, id }, options),
  };
}
export const useToggleReleaseNoteActive = createContentMutation<{
  id: string;
  isActive: boolean;
}>({
  method: "PATCH",
  id: (data) => data.id,
  payload: (data) => ({ status: data.isActive ? "Published" : "Draft" }),
});
export const useToggleNoteActivity = useToggleReleaseNoteActive;
export const useDeleteReleaseNote = createContentMutation<{ id: string }>({
  method: "DELETE",
  id: (data) => data.id,
});
