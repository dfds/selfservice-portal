import { createSsuQuery, createSsuParamQuery } from "../queryFactory";
import { createContentMutation } from "./content";
import { contentPayload, eventView, frontpageEvents } from "./contentModel";
import type { ContentItem, ContentList } from "./contentModel";

export const useEventSignups = createSsuQuery({
  queryKey: ["eventsignups"],
  urlSegments: ["events/signups"],
  select: (data: any) => data.items || [],
});
export const useEvents = createSsuQuery<
  ContentList,
  ContentList & { items: ReturnType<typeof eventView>[] }
>({
  queryKey: ["events"],
  urlSegments: ["content?type=Event"],
  select: (data) => ({ ...data, items: data.items.map(eventView) }),
});
export const useEvent = createSsuParamQuery<
  string,
  ContentItem,
  ReturnType<typeof eventView>
>({
  queryKey: (id) => ["events", "details", id],
  urlSegments: (id) => ["content", id],
  select: eventView,
});
export const useFrontpageEvents = createSsuQuery<
  ContentList,
  ReturnType<typeof frontpageEvents>
>({
  queryKey: ["frontpage-events"],
  urlSegments: ["content?type=Event&status=Published"],
  select: (data) => frontpageEvents(data.items),
});
export const useUpcomingEvents = useFrontpageEvents;
export const useRegisterEvent = createContentMutation<any>({
  method: "POST",
  payload: (data) => contentPayload("Event", data, true),
});
export const useDeleteEvent = createContentMutation<{ eventId: string }>({
  method: "DELETE",
  id: (data) => data.eventId,
});
export const useUpdateEvent = createContentMutation<any>({
  method: "PATCH",
  id: (data) => data.id,
  payload: (data) => contentPayload("Event", data),
});
