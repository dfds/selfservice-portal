import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { SkeletonReleaseNoteRow } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DialogDescription } from "@/components/ui/dialog";
import Page from "@/components/Page";
import DateFlag from "@/components/DateFlag/DateFlag";
import ContentPublicationButton from "@/components/ContentEditor/ContentPublicationButton";
import { TrackedButton } from "@/components/Tracking";
import {
  useReleaseNotes,
  useDeleteReleaseNote,
} from "@/state/remote/queries/releaseNotes";
import { allowsContentAction } from "@/state/remote/queries/contentModel";
import { useMutationToast } from "@/hooks/useMutationToast";
import { useRybbit } from "@/RybbitContext";

export function ReleaseNoteRow({ note, onDelete }) {
  const navigate = useNavigate();
  const { trackEvent } = useRybbit();
  const openNote = (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    trackEvent("release-note:view:opened", { note_id: note.id });
    navigate(`/release-notes/v/${note.id}`);
  };
  return (
    <div className="group flex flex-wrap sm:flex-nowrap items-center gap-4 px-5 py-4 border-b border-divider last:border-0 hover:bg-surface-muted transition-colors">
      <a
        href={`/release-notes/v/${note.id}`}
        onClick={openNote}
        className="flex items-center gap-4 w-full sm:w-auto sm:flex-1 min-w-0 no-underline"
      >
        <DateFlag date={note.releaseDate} />
        <div className="flex items-center gap-2 min-w-0">
          <div className="font-mono text-[0.875rem] font-semibold text-primary break-words">
            {note.title}
          </div>
          {note.status === "Published" && (
            <Badge variant="soft-success" className="shrink-0 text-[0.625rem]">
              Published
            </Badge>
          )}
        </div>
      </a>
      <div className="flex items-center gap-2 shrink-0">
        {allowsContentAction(note, "PATCH") && (
          <ContentPublicationButton item={note} />
        )}
        {allowsContentAction(note, "PATCH") && (
          <button
            type="button"
            aria-label={`Edit "${note.title}"`}
            className="p-1.5 rounded-[5px] text-muted hover:text-action transition-colors"
            onClick={() => {
              trackEvent("release-note:edit:opened", { note_id: note.id });
              navigate(`/release-notes/edit/${note.id}`);
            }}
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
        )}
        {allowsContentAction(note, "DELETE") && (
          <button
            type="button"
            aria-label={`Delete "${note.title}"`}
            className="p-1.5 rounded-[5px] text-muted hover:text-red-500 transition-colors"
            onClick={() => onDelete(note)}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export default function ReleaseNotes() {
  const { data, isFetched } = useReleaseNotes({ includeDrafts: true });
  const navigate = useNavigate();
  const { trackEvent } = useRybbit();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const deletion = useDeleteReleaseNote();
  const remove = useMutationToast(deletion, {
    invalidateKeys: [["releasenotes", "list"]],
    successMessage: "Release note deleted",
    errorMessage: "Could not delete release note",
    onSuccess: () => {
      trackEvent("release-note:deleted", { note_id: deleteTarget?.id });
      setDeleteTarget(null);
    },
  });
  const canCreate = allowsContentAction(data, "POST");
  const notes = (data?.items ?? []).filter(
    (note) =>
      note.status === "Published" ||
      allowsContentAction(note, "PATCH") ||
      allowsContentAction(note, "DELETE"),
  );

  return (
    <Page
      title="Release Notes"
      actions={
        canCreate && (
          <TrackedButton
            size="sm"
            trackName="ReleaseNote-CreateButtonClicked"
            rybbitEvent={{ name: "release-note:create:opened" }}
            onClick={() => navigate("/release-notes/create")}
          >
            <Plus size={14} className="mr-1" />
            New Release Note
          </TrackedButton>
        )
      }
    >
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Release Note"
        description={
          <DialogDescription>
            This action will delete the release note and all its content. This
            cannot be undone.
          </DialogDescription>
        }
        confirmLabel="Delete"
        isPending={deletion.isPending}
        onConfirm={() => {
          if (deleteTarget) remove({ id: deleteTarget.id });
        }}
      />
      <div className="bg-surface border border-card rounded-[8px] overflow-hidden animate-fade-up">
        {!isFetched ? (
          <div className="divide-y divide-divider">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="px-5 py-4">
                <SkeletonReleaseNoteRow />
              </div>
            ))}
          </div>
        ) : notes.length === 0 ? (
          <div className="px-5 py-8 text-center text-muted text-sm font-mono">
            No release notes found
          </div>
        ) : (
          notes.map((note) => (
            <ReleaseNoteRow
              key={note.id}
              note={note}
              onDelete={setDeleteTarget}
            />
          ))
        )}
      </div>
    </Page>
  );
}
