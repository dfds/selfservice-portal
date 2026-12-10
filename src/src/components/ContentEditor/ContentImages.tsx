import * as React from "react";
import { Image } from "@tiptap/extension-image";
import { closeHistory } from "@tiptap/pm/history";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useCurrentEditor,
  type NodeViewProps,
} from "@tiptap/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  PrivateAssetOwnerType,
  useUploadPrivateAsset,
} from "@/state/remote/queries/privateAssets";
import { imageUploadError } from "./content";
import { X } from "lucide-react";
import "./contentImages.scss";
import {
  showImageUpload,
  imageUploadPosition,
  removeImageUpload,
} from "./ImageUploadPlaceholders";
import { Button as ToolbarButton } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui-primitive/button";
import { ImagePlusIcon } from "@/pages/release-notes/editor/tiptap/components/tiptap-icons/image-plus-icon";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/pages/release-notes/editor/tiptap/components/tiptap-ui-primitive/tooltip";

function ContentImageView({ node, editor, deleteNode }: NodeViewProps) {
  const [editable, setEditable] = React.useState(editor.isEditable);
  React.useEffect(() => {
    const update = () => setEditable(editor.isEditable);
    update();
    editor.on("update", update);
    return () => {
      editor.off("update", update);
    };
  }, [editor]);

  return (
    <NodeViewWrapper className="content-image-view" contentEditable={false}>
      {node.attrs.src ? (
        <img
          src={node.attrs.src}
          alt={node.attrs.alt ?? ""}
          title={node.attrs.title ?? undefined}
        />
      ) : (
        <span role="status">Image preview unavailable</span>
      )}
      {editable && (
        <button
          type="button"
          className="content-image-remove"
          title="Remove image"
          aria-label={
            node.attrs.alt ? `Remove image "${node.attrs.alt}"` : "Remove image"
          }
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!editor.isEditable) return;
            // Removing an image is its own undo step, separate from a recent upload.
            editor.view.dispatch(closeHistory(editor.state.tr));
            deleteNode();
            editor.commands.focus();
          }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </NodeViewWrapper>
  );
}

export const ContentImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), assetId: { default: null } };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ContentImageView);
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
  const pending = React.useRef(new Map<string, AbortController>());
  const [error, setError] = React.useState("");
  React.useEffect(
    () => () => {
      for (const [id, controller] of pending.current) {
        controller.abort();
        if (editor) removeImageUpload(editor, id);
      }
      pending.current.clear();
      onBusyChange?.(false);
    },
    [editor, ownerId, ownerType],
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
  }, [editor, ownerId, ownerType]);

  const addImage = async (files: File[]) => {
    if (!editor || editor.isDestroyed) return;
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
    const id = crypto.randomUUID();
    const controller = new AbortController();
    pending.current.set(id, controller);
    setError("");
    onBusyChange?.(true);
    showImageUpload(editor, id, file.name, () => {
      controller.abort();
      pending.current.delete(id);
      removeImageUpload(editor, id);
      onBusyChange?.(pending.current.size > 0);
    });
    try {
      const asset = await upload.mutateAsync({
        file,
        ownerId,
        ownerType,
        isInline: true,
        signal: controller.signal,
      });
      if (controller.signal.aborted || editor.isDestroyed) return;
      const position = imageUploadPosition(editor, id);
      if (position === undefined) return;
      editor
        .chain()
        .focus()
        .insertContentAt(position, {
          type: "image",
          attrs: {
            assetId: asset.assetId,
            src: asset.url ?? "",
            alt: file.name,
          },
        })
        .run();
      removeImageUpload(editor, id);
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
      if (pending.current.delete(id)) {
        removeImageUpload(editor, id);
        onBusyChange?.(pending.current.size > 0);
      }
    }
  };
  const disabled = !ownerId || !ownerType;
  const tooltip = disabled
    ? "Save the content before adding images"
    : "Add image";
  return (
    <div
      className="inline-flex items-center gap-1"
      onDragOver={(event) => {
        event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void addImage(Array.from(event.dataTransfer.files));
      }}
    >
      <Tooltip delay={200}>
        <TooltipTrigger asChild>
          <span className="inline-flex" tabIndex={disabled ? 0 : undefined}>
            <ToolbarButton
              type="button"
              data-style="ghost"
              disabled={disabled}
              aria-label="Add image"
              onClick={() => input.current?.click()}
            >
              <ImagePlusIcon
                className="tiptap-button-icon"
                aria-hidden="true"
              />
            </ToolbarButton>
          </span>
        </TooltipTrigger>
        <TooltipContent>{tooltip}</TooltipContent>
      </Tooltip>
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
