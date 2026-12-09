import { createSsuQuery, createSsuParamQuery } from "../queryFactory";
import { createContentMutation } from "./content";
import { newsView, relevantNews } from "./contentModel";
import type { ContentItem, ContentList } from "./contentModel";

export type NewsItem = ReturnType<typeof newsView>;
export const useRelevantNews = createSsuQuery<
  ContentList,
  { newsItems: NewsItem[] }
>({
  queryKey: ["news", "relevant"],
  urlSegments: ["content?type=News&status=Published"],
  select: (data) => ({ newsItems: relevantNews(data.items) }),
  staleTime: 60000,
});
export const useNews = createSsuQuery<
  ContentList,
  ContentList & { items: NewsItem[] }
>({
  queryKey: ["news", "list"],
  urlSegments: ["content?type=News"],
  select: (data) => ({
    ...data,
    items: data.items.map((item) => newsView(item)),
  }),
});
export const useNewsItem = createSsuParamQuery<string, ContentItem, NewsItem>({
  queryKey: (id) => ["news", "details", id],
  urlSegments: (id) => ["content", id],
  select: (item) => newsView(item),
});
export const useDeleteNews = createContentMutation<{ id: string }>({
  method: "DELETE",
  id: (data) => data.id,
});
export const useHighlightNews = createContentMutation<{
  id: string;
  isHighlighted: boolean;
}>({
  method: "PATCH",
  id: (data) => data.id,
  payload: (data) => ({ isHighlighted: data.isHighlighted }),
});
