import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import Page from "@/components/Page";
import Nope from "@/components/Nope";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DialogDescription } from "@/components/ui/dialog";
import { useMutationToast } from "@/hooks/useMutationToast";
import { allowsContentAction } from "@/state/remote/queries/contentModel";
import type {
  ContentItem,
  ContentType,
} from "@/state/remote/queries/contentModel";
import {
  useEditorResource,
  useCreateContent,
  useUpdateContent,
} from "@/state/remote/queries/content";
import { ContentEditor } from "./ContentEditor";
import { PrivateAssetOwnerType } from "@/state/remote/queries/privateAssets";
import { hasContent } from "./content";
import {
  initialEditorState,
  editorPayload,
  editorSnapshot,
} from "./editorState";
import "./style.scss";

const sections = {
  News: {
    path: "news",
    title: "News",
    date: "Relevant until",
    content: "News content",
    close: "/news",
  },
  Event: {
    path: "events",
    title: "Event",
    date: "Event date",
    content: "Event description",
    close: "/events",
  },
  ReleaseNote: {
    path: "release-notes",
    title: "Release Note",
    date: "Release date",
    content: "Release note content",
    close: "/release-notes",
  },
};

function ContentForm({
  type,
  item,
}: {
  type: ContentType;
  item?: ContentItem;
}) {
  const config = sections[type];
  const navigate = useNavigate();
  const client = useQueryClient();
  const [state, setState] = useState(() => initialEditorState(type, item));
  const [saved, setSaved] = useState(() => editorSnapshot(state));
  const [savedId, setSavedId] = useState(item?.id);
  const [imageUploading, setImageUploading] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const create = useCreateContent();
  const update = useUpdateContent();
  const mutation = savedId ? update : create;
  const dirty = editorSnapshot(state) !== saved;
  const busy = mutation.isPending || imageUploading;
  const change = (field: keyof typeof state, value: unknown) =>
    setState((current) => ({ ...current, [field]: value }));
  const submit = useMutationToast(mutation, {
    successMessage: "Content saved",
    errorMessage: "Could not save content",
    onSuccess: (response: any) => {
      setSaved(editorSnapshot(state));
      if (!savedId) {
        setSavedId(response.id);
        // Seed the edit route before replacing the create URL. Further saves update this item.
        client.setQueryData(["content", "editor", type, response.id], response);
        navigate(`/${config.path}/edit/${response.id}`, { replace: true });
      }
    },
  });
  const published = state.status === "Published";
  const missingFields = [
    ...(!state.title.trim() ? ["a title"] : []),
    ...(!state.date ? ["a date"] : []),
    ...(type === "News" && !state.frontpageSummary.trim()
      ? ["a front page summary"]
      : []),
    ...(type === "Event" && !state.time ? ["an event time"] : []),
  ];
  const saveDisabledReason = missingFields.length
    ? `Enter ${missingFields.join(" and ")} before saving.`
    : published && !hasContent(state.content)
    ? "Add content before saving a published item."
    : undefined;
  const valid = !saveDisabledReason;
  return (
    <form
      className="editor-primary space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || busy) return;
        submit({
          ...(savedId ? { id: savedId } : {}),
          payload: editorPayload(type, state, !savedId),
        });
      }}
    >
      <div className="flex flex-wrap justify-end items-center gap-2">
        <span
          title={saveDisabledReason}
          tabIndex={saveDisabledReason ? 0 : undefined}
          aria-describedby={
            saveDisabledReason ? "content-save-disabled-reason" : undefined
          }
        >
          <Button
            type="submit"
            disabled={busy || !valid}
            aria-describedby={
              saveDisabledReason ? "content-save-disabled-reason" : undefined
            }
          >
            {mutation.isPending ? "Saving…" : "Save"}
          </Button>
        </span>
        {saveDisabledReason && (
          <span id="content-save-disabled-reason" className="sr-only">
            {saveDisabledReason}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            dirty ? setConfirmDiscard(true) : navigate(config.close)
          }
        >
          {dirty ? "Discard" : "Close"}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard unsaved changes?"
        description={
          <DialogDescription>
            Only changes since your last save will be discarded. Saved content
            will not be deleted.
          </DialogDescription>
        }
        confirmLabel="Discard"
        onConfirm={() => navigate(config.close)}
      />
      <fieldset disabled={mutation.isPending} className="space-y-4 min-w-0">
        <div
          className={`grid grid-cols-1 ${
            type === "Event" ? "md:grid-cols-3" : "md:grid-cols-2"
          } gap-4`}
        >
          <div className="space-y-1">
            <Label htmlFor="content-title">Title</Label>
            <Input
              id="content-title"
              value={state.title}
              onChange={(e) => change("title", e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="content-date">{config.date}</Label>
            <Input
              id="content-date"
              type="date"
              value={state.date}
              onChange={(e) => change("date", e.target.value)}
              required
            />
          </div>
          {type === "Event" && (
            <div className="space-y-1">
              <Label htmlFor="content-time">Event time</Label>
              <Input
                id="content-time"
                type="time"
                required
                value={state.time}
                onChange={(e) => change("time", e.target.value)}
              />
            </div>
          )}
        </div>
        <ContentEditor
          readOnly={mutation.isPending}
          ownerId={savedId}
          ownerType={PrivateAssetOwnerType[type]}
          onBusyChange={setImageUploading}
          value={state.content}
          onChange={(value) => change("content", value)}
          label={config.content}
        />
        {type === "News" && (
          <div className="space-y-1">
            <Label htmlFor="content-summary">Front page summary</Label>
            <textarea
              id="content-summary"
              required
              rows={3}
              className="w-full rounded-md border border-card bg-surface px-3 py-2 text-sm"
              value={state.frontpageSummary}
              onChange={(e) => change("frontpageSummary", e.target.value)}
            />
          </div>
        )}
        {type === "Event" && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Attachments</h2>
            {state.attachments.map((attachment, index) => {
              const changeAttachment = (field: string, value: string) =>
                change(
                  "attachments",
                  state.attachments.map((a, i) =>
                    i === index ? { ...a, [field]: value } : a,
                  ),
                );
              return (
                <div
                  key={index}
                  className="grid grid-cols-1 md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 items-end"
                >
                  <div className="w-36 max-w-full">
                    <Label htmlFor={`attachment-type-${index}`}>Type</Label>
                    <select
                      id={`attachment-type-${index}`}
                      className="w-full h-9 rounded-md border border-card bg-surface px-3 text-sm"
                      value={attachment.type}
                      onChange={(e) => changeAttachment("type", e.target.value)}
                    >
                      {["Document", "Recording", "Image", "Other"].map(
                        (value) => (
                          <option key={value}>{value}</option>
                        ),
                      )}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor={`attachment-url-${index}`}>URL</Label>
                    <Input
                      id={`attachment-url-${index}`}
                      value={attachment.url}
                      onChange={(e) => changeAttachment("url", e.target.value)}
                      maxLength={500}
                    />
                  </div>
                  <div>
                    <Label htmlFor={`attachment-description-${index}`}>
                      Description (optional)
                    </Label>
                    <Input
                      id={`attachment-description-${index}`}
                      value={attachment.description ?? ""}
                      onChange={(e) =>
                        changeAttachment("description", e.target.value)
                      }
                      maxLength={200}
                    />
                  </div>
                  <button
                    type="button"
                    className="justify-self-end inline-flex h-9 w-9 items-center justify-center border-0 bg-transparent text-muted hover:text-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
                    aria-label={`Remove attachment ${index + 1}`}
                    title="Remove attachment"
                    onClick={() =>
                      change(
                        "attachments",
                        state.attachments.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                change("attachments", [
                  ...state.attachments,
                  { url: "", type: "Recording", description: "" },
                ])
              }
            >
              Add Attachment
            </Button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

export default function ContentEditorPage({ type }: { type: ContentType }) {
  const { id } = useParams();
  const { data, isPending, isError } = useEditorResource({ type, id });
  const title = `${id ? "Edit" : "Create"} ${sections[type].title}`;
  if (isPending) return <Page title={title}>Loading…</Page>;
  if (isError)
    return (
      <Page title={title}>
        <p role="alert">Could not load content. Please try again.</p>
      </Page>
    );
  if (
    !allowsContentAction(data, id ? "PATCH" : "POST") ||
    (id && (data as ContentItem)?.type !== type)
  )
    return <Nope />;
  return (
    <Page title={title}>
      <ContentForm
        key={`${type}:${id ?? "create"}`}
        type={type}
        item={id ? (data as ContentItem) : undefined}
      />
    </Page>
  );
}
