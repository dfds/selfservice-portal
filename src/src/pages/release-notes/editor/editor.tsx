import { useNavigate } from "react-router-dom";
import { ContentEditor } from "@/components/ContentEditor/ContentEditor";
import { PrivateAssetOwnerType } from "@/state/remote/queries/privateAssets";
import {
  parseContent,
  contentAssetIds,
} from "@/components/ContentEditor/content";
import React, { useState } from "react";
import { Input } from "./input";
import {
  useCreateReleaseNote,
  useUpdateReleaseNote,
} from "@/state/remote/queries/releaseNotes";
import { queryClient } from "@/state/remote/client";
import { DatePicker } from "./datepicker";
import { TrackedButton } from "@/components/Tracking";
import { useRybbit } from "@/RybbitContext";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button as UiButton } from "@/components/ui/button";
import { Text } from "@/components/ui/Text";

export enum EditorMode {
  Create,
  Edit,
  View,
}

export interface EditorProps {
  defaultContent?: any;
  mode?: EditorMode;
  doc?: any;
}

function WarningDialog({ onCloseRequested, onAccept }) {
  return (
    <Dialog open={true} onOpenChange={(o) => !o && onCloseRequested()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel edits</DialogTitle>
        </DialogHeader>
        <div>
          <Text styledAs={"smallHeadline"}>Are you certain?</Text>{" "}
          <span>All changes will be discarded and cannot be restored.</span>
        </div>
        <DialogFooter>
          <UiButton variant="outline" onClick={onCloseRequested}>
            Cancel
          </UiButton>
          <UiButton onClick={onAccept}>Accept</UiButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Editor({ defaultContent, mode, doc }: EditorProps) {
  const navigate = useNavigate();
  const [imageUploading, setImageUploading] = useState(false);
  const [showDiscardWarning, setShowDiscardWarning] = useState(false);
  const [editorContent, setEditorContent] = useState(() =>
    JSON.stringify(parseContent(defaultContent)),
  );
  // release notes
  const [title, setTitle] = useState(doc != null ? doc.title : "");
  const [releaseDate, setReleaseDate] = useState(
    doc != null ? new Date(doc.releaseDate).toISOString().split("T")[0] : "",
  );

  const createReleaseNote = useCreateReleaseNote();
  const updateReleaseNote = useUpdateReleaseNote(doc != null ? doc.id : "0");
  const { trackEvent } = useRybbit();

  const handleOnSaveDraft = () => {
    createReleaseNote.mutate(
      {
        payload: {
          title: title,
          content: editorContent,
          releaseDate: new Date().toJSON(),
          isActive: false,
        },
      },
      {
        onSuccess: (data: any) => {
          queryClient.invalidateQueries({ queryKey: ["releasenotes", "list"] });
          trackEvent("release-note:create:saved", { note_id: data?.id });
          navigate("/release-notes/manage");
        },
      },
    );
  };

  const handleDiscard = () => {
    trackEvent("release-note:create:discarded", { mode: mode });
    navigate("/release-notes/manage");
  };

  const handleOnSave = () => {
    if (imageUploading) return;
    updateReleaseNote.mutate(
      {
        payload: {
          assetIds: contentAssetIds(editorContent),
          title: title,
          content: editorContent,
          releaseDate: new Date(releaseDate).toJSON(),
          isActive: false,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["releasenotes", "list"] });
          queryClient.invalidateQueries({
            queryKey: ["releasenotes", "details", doc.id],
          });
          trackEvent("release-note:update:saved", { note_id: doc?.id });
          navigate("/release-notes/manage");
        },
      },
    );
  };

  const handleTitleUpdate = (evt) => {
    setTitle(evt.target.value);
  };

  const handleReleaseDateUpdate = (evt) => {
    setReleaseDate(evt.target.value);
  };

  return (
    <>
      {showDiscardWarning && (
        <WarningDialog
          onCloseRequested={() => {
            setShowDiscardWarning(false);
          }}
          onAccept={() => {
            handleDiscard();
            setShowDiscardWarning(false);
          }}
        />
      )}
      <div className="editor-primary">
        {mode !== EditorMode.View && (
          <div className="flex flex-row justify-end gap-2 mb-2.5">
            <TrackedButton
              trackName="ReleaseNotes-Save"
              disabled={
                imageUploading ||
                createReleaseNote.isPending ||
                updateReleaseNote.isPending
              }
              onClick={
                mode === EditorMode.Create ? handleOnSaveDraft : handleOnSave
              }
              trackingEvent={{
                category: "ReleaseNotes",
                action: "Save New",
                label: "Save New Release Note",
              }}
            >
              Save
            </TrackedButton>
            <TrackedButton
              trackName="ReleaseNotes-Discard"
              variation="danger"
              onClick={() => setShowDiscardWarning(true)}
              trackingEvent={{
                category: "ReleaseNotes",
                action: "Discard",
                label: "Discard Release Note",
              }}
            >
              Discard
            </TrackedButton>
          </div>
        )}

        {mode !== EditorMode.View && (
          <div>
            <div className="editor-metadata">
              <Input
                label="Title"
                placeholder="2025.06 - The big summer release"
                onChange={handleTitleUpdate}
                inputOverride={title}
              />
              <DatePicker
                label="Release date"
                placeholder="nah"
                onChange={handleReleaseDateUpdate}
                inputOverride={releaseDate}
              />
            </div>
          </div>
        )}

        <ContentEditor
          ownerId={doc?.id}
          ownerType={PrivateAssetOwnerType.ReleaseNote}
          onBusyChange={setImageUploading}
          value={editorContent}
          onChange={setEditorContent}
          readOnly={mode === EditorMode.View}
        />
      </div>
    </>
  );
}
