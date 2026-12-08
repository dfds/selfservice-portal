import React, { useState, useEffect } from "react";
import Page from "@/components/Page";
import { TrackedButton } from "@/components/Tracking";
import Nope from "@/components/Nope";

import {
  useReleaseNotes,
  useToggleReleaseNoteActive,
  useDeleteReleaseNote,
} from "@/state/remote/queries/releaseNotes";
import { useNavigate } from "react-router-dom";
import { allowsContentAction } from "@/state/remote/queries/contentModel";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { useMutationToast } from "@/hooks/useMutationToast";
import { useRybbit } from "@/RybbitContext";

function formatDate(iso: string) {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function ReleaseNotesManage() {
  const { data } = useReleaseNotes({ includeDrafts: true });
  const toggleReleaseNoteActive = useToggleReleaseNoteActive();
  const deleteReleaseNote = useDeleteReleaseNote();
  const canCreate = allowsContentAction(data, "POST");
  const canManage =
    canCreate ||
    (data?.items ?? []).some(
      (item) =>
        allowsContentAction(item, "PATCH") ||
        allowsContentAction(item, "DELETE"),
    );

  const [notes, setNotes] = useState(data?.items || []);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const { trackEvent } = useRybbit();

  useEffect(() => {
    if (data?.items) {
      setNotes(data.items);
    }
  }, [data]);

  const navigate = useNavigate();

  const fireToggleActive = useMutationToast(toggleReleaseNoteActive, {
    invalidateKeys: [["releasenotes", "list"]],
    successMessage: "Release note status updated",
    errorMessage: "Could not update release note status",
    onSuccess: () => {
      if (togglingIdRef.current) {
        const note = notes.find((n: any) => n.id === togglingIdRef.current);
        trackEvent("release-note:active-toggled", {
          note_id: togglingIdRef.current,
          active: note ? !note.isActive : undefined,
        });
        togglingIdRef.current = null;
      }
    },
  });

  const deletingIdRef = React.useRef<string | null>(null);
  const togglingIdRef = React.useRef<string | null>(null);
  const fireDelete = useMutationToast(deleteReleaseNote, {
    invalidateKeys: [["releasenotes", "list"]],
    successMessage: "Release note deleted",
    errorMessage: "Could not delete release note",
    onSuccess: () => {
      trackEvent("release-note:deleted", { note_id: deletingIdRef.current });
      deletingIdRef.current = null;
      setDeleteTarget(null);
    },
  });

  return (
    <>
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Release Note"
        description={
          <p>
            This action will delete the release note and all its content. This
            action cannot be undone.
          </p>
        }
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleteTarget) {
            deletingIdRef.current = deleteTarget.id;
            fireDelete({ id: deleteTarget.id });
          }
        }}
      />

      {canManage ? (
        <Page title="Release Notes archive">
          {canCreate && (
            <div className="flex items-center justify-end mb-4">
              <TrackedButton
                onClick={() => navigate("/release-notes/create")}
                variation="action"
                trackName="ReleaseNote-CreateButtonClicked"
                rybbitEvent={{ name: "release-note:create:opened" }}
                trackingEvent={{
                  category: "ReleaseNotes",
                  action: "CreateNew",
                  label: "Create Release Note",
                }}
              >
                Create Release Note
              </TrackedButton>
            </div>
          )}

          <div className="bg-surface border border-card rounded-[8px] overflow-hidden animate-fade-up">
            {notes.length === 0 ? (
              <div className="px-5 py-8 text-center text-muted text-sm font-mono">
                No release notes found
              </div>
            ) : (
              notes.map((elem, index) => (
                <div
                  key={elem.id}
                  className={`flex flex-col sm:flex-row sm:items-start gap-3 px-5 py-4 ${
                    index !== notes.length - 1 ? "border-b border-divider" : ""
                  }`}
                >
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="font-mono text-[0.875rem] font-semibold text-primary">
                        {elem.title}
                      </span>
                      <Badge
                        variant={elem.isActive ? "soft-success" : "outline"}
                        className="text-[0.625rem] shrink-0"
                      >
                        {elem.isActive ? "Published" : "Draft"}
                      </Badge>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-mono text-[0.6875rem] text-muted">
                        Release: {formatDate(elem.releaseDate)}
                      </span>
                      <span className="font-mono text-[0.6875rem] text-muted">
                        Created: {formatDate(elem.createdAt)} by{" "}
                        {elem.createdBy ?? "-"}
                      </span>
                      <span className="font-mono text-[0.6875rem] text-muted">
                        Modified: {formatDate(elem.modifiedAt)}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-row flex-wrap gap-2 shrink-0">
                    {allowsContentAction(elem, "PATCH") && (
                      <TrackedButton
                        trackName="ReleaseNote-ToggleActiveButtonClicked"
                        onClick={() => {
                          togglingIdRef.current = elem.id;
                          fireToggleActive({
                            id: elem.id,
                            isActive: !elem.isActive,
                          });
                        }}
                        variation={elem.isActive ? "outline" : "action"}
                        size="small"
                        trackingEvent={{
                          category: "ReleaseNotes",
                          action: "ToggleActive",
                          label: elem.isActive ? "Unpublish" : "Publish",
                        }}
                      >
                        {elem.isActive ? "Unpublish" : "Publish"}
                      </TrackedButton>
                    )}
                    {allowsContentAction(elem, "PATCH") && (
                      <TrackedButton
                        trackName="ReleaseNote-EditButtonClicked"
                        rybbitEvent={{
                          name: "release-note:edit:opened",
                          properties: { note_id: elem.id },
                        }}
                        onClick={() =>
                          navigate(`/release-notes/edit/${elem.id}`)
                        }
                        variation="outline"
                        size="small"
                        trackingEvent={{
                          category: "ReleaseNotes",
                          action: "View",
                          label: `Edit Release Note: ${elem.id}`,
                        }}
                      >
                        Edit
                      </TrackedButton>
                    )}
                    {allowsContentAction(elem, "DELETE") && (
                      <TrackedButton
                        trackName="ReleaseNote-DeleteButtonClicked"
                        onClick={() => setDeleteTarget(elem)}
                        variation="danger"
                        size="small"
                        trackingEvent={{
                          category: "ReleaseNotes",
                          action: "Delete",
                          label: "Delete Release Note",
                        }}
                      >
                        Delete
                      </TrackedButton>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Page>
      ) : (
        <Nope />
      )}
    </>
  );
}

export default ReleaseNotesManage;
