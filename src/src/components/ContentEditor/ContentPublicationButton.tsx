import React from "react";
import { Button } from "@/components/ui/button";
import { useUpdateContent } from "@/state/remote/queries/content";
import { allowsContentAction } from "@/state/remote/queries/contentModel";
import type { ContentItem } from "@/state/remote/queries/contentModel";
import { useMutationToast } from "@/hooks/useMutationToast";

export default function ContentPublicationButton({
  item,
}: {
  item: ContentItem;
}) {
  const mutation = useUpdateContent();
  const published = item.status === "Published";
  const action = published ? "Unpublish" : "Publish";
  const submit = useMutationToast(mutation, {
    successMessage: published ? "Content unpublished" : "Content published",
    errorMessage: "Could not update publication status",
  });

  if (!allowsContentAction(item, "PATCH")) return null;

  return (
    <Button
      type="button"
      size="sm"
      variant={published ? "outline" : "default"}
      aria-label={`${action} "${item.title}"`}
      disabled={mutation.isPending}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        submit({
          id: item.id,
          payload: { status: published ? "Draft" : "Published" },
        });
      }}
    >
      {action}
    </Button>
  );
}
