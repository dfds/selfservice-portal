import * as React from "react";
import type { Transaction } from "@tiptap/pm/state";
import { Image } from "@tiptap/extension-image";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useCurrentEditor,
} from "@tiptap/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  PrivateAssetOwnerType,
  useUploadPrivateAsset,
} from "@/state/remote/queries/privateAssets";
import { imageUploadError } from "./content";

export const ContentImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), assetId: { default: null } };
  },
  addNodeView() {
    return ReactNodeViewRenderer(({ node }) => (
      <NodeViewWrapper>
        {node.attrs.src ? (
          <img
            src={node.attrs.src}
            alt={node.attrs.alt ?? ""}
            title={node.attrs.title ?? undefined}
          />
        ) : (
          <span role="status">Image preview unavailable</span>
        )}
      </NodeViewWrapper>
    ));
  },
});

export function ContentImageUpload({
  ownerId,
  ownerType,
  onBusyChange,
}: {
  ownerId?: string;
  ownerType?: PrivateAssetOwnerType;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { editor } = useCurrentEditor();
  const upload = useUploadPrivateAsset();
  const client = useQueryClient();
  const input = React.useRef<HTMLInputElement>(null);
  const pending = React.useRef<AbortController | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(
    () => () => {
      pending.current?.abort();
      onBusyChange?.(false);
    },
    [ownerId, ownerType],
  );
  React.useEffect(() => {
    if (!editor) return;
    const drop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void addImage(Array.from(event.dataTransfer.files));
    };
    const dragover = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const element = editor.view.dom;
    element.addEventListener("drop", drop);
    element.addEventListener("dragover", dragover);
    return () => {
      element.removeEventListener("drop", drop);
      element.removeEventListener("dragover", dragover);
    };
  }, [editor, ownerId, ownerType, busy]);

  const addImage = async (files: File[]) => {
    if (pending.current || !editor) return;
    if (!ownerId || !ownerType) {
      setError("Save the content before adding images.");
      return;
    }
    if (files.length !== 1) {
      setError("Choose one image at a time.");
      return;
    }
    const file = files[0];
    const validation = imageUploadError(file);
    if (validation) {
      setError(validation);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setError("");
    setBusy(true);
    onBusyChange?.(true);
    // A bookmark follows edits without inserting at a stale numeric position.
    let bookmark = editor.state.selection.getBookmark();
    const mapSelection = ({ transaction }: { transaction: Transaction }) => {
      bookmark = bookmark.map(transaction.mapping);
    };
    editor.on("transaction", mapSelection);
    try {
      const asset = await upload.mutateAsync({
        file,
        ownerId,
        ownerType,
        isInline: true,
        signal: controller.signal,
      });
      if (controller.signal.aborted || editor.isDestroyed) return;
      const selection = bookmark.resolve(editor.state.doc);
      editor
        .chain()
        .focus()
        .insertContentAt(selection.from, {
          type: "image",
          attrs: {
            assetId: asset.assetId,
            src: asset.url ?? "",
            alt: file.name,
          },
        })
        .run();
      await client.invalidateQueries({
        queryKey: ["privateAssets", ownerType, ownerId],
      });
      if (!asset.url)
        setError(
          "Image saved, but its preview is unavailable. Reopen to retry.",
        );
    } catch {
      if (!controller.signal.aborted)
        setError("Image upload failed. Please try again.");
    } finally {
      editor.off("transaction", mapSelection);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  };
  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void addImage(Array.from(event.dataTransfer.files));
      }}
    >
      <button
        type="button"
        disabled={busy || !ownerId || !ownerType}
        onClick={() => input.current?.click()}
        title={!ownerId ? "Save the content before adding images" : "Add image"}
      >
        Add image
      </button>
      {!ownerId && <span>Save first to add images.</span>}
      {busy && (
        <button type="button" onClick={() => pending.current?.abort()}>
          Cancel upload
        </button>
      )}
      {error && <span role="alert">{error}</span>}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void addImage(files);
        }}
      />
    </div>
  );
}
