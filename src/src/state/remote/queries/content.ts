import { useContext } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import PreAppContext from "@/preAppContext";
import { ssuRequest } from "../query";
import type { ContentItem } from "./contentModel";

export function useHighlightedContent() {
  const { isCloudEngineerEnabled } = useContext(PreAppContext);
  return useQuery<ContentItem | null>({
    queryKey: ["content", "highlighted"],
    queryFn: async () =>
      (await ssuRequest({
        method: "GET",
        urlSegments: ["content", "highlighted"],
        payload: null,
        isCloudEngineerEnabled,
      })) ?? null,
  });
}

export function createContentMutation<T>(config: {
  method: "POST" | "PATCH" | "DELETE";
  id?: (input: T) => string;
  payload?: (input: T) => unknown;
}) {
  return function useContentMutation() {
    const { isCloudEngineerEnabled } = useContext(PreAppContext);
    const client = useQueryClient();
    return useMutation({
      mutationFn: (input: T) =>
        ssuRequest({
          method: config.method,
          urlSegments: config.id ? ["content", config.id(input)] : ["content"],
          payload: config.payload?.(input) ?? null,
          isCloudEngineerEnabled,
        }),
      // Publication, deletion and highlighting can affect every content feed.
      onSuccess: () =>
        client.invalidateQueries({
          predicate: (query) =>
            [
              "content",
              "news",
              "events",
              "frontpage-events",
              "releasenotes",
            ].includes(String(query.queryKey[0])),
        }),
    });
  };
}
