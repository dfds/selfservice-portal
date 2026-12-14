import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import "./imageUploadPlaceholders.scss";

const uploads = new PluginKey<DecorationSet>("contentImageUploads");

// Decorations follow document edits but never enter saved content or undo history.
export const ImageUploadPlaceholders = Extension.create({
  name: "imageUploadPlaceholders",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: uploads,
        state: {
          init: () => DecorationSet.empty,
          apply(transaction, previous) {
            // Keep pending uploads even if typing replaces their empty paragraph.
            // Only completion/cancellation removes them, not document edits or undo.
            const mapped = previous
              .find()
              .map(({ from, spec }) =>
                Decoration.widget(
                  transaction.mapping.map(from, 1),
                  spec.element,
                  spec,
                ),
              );
            let decorations = DecorationSet.create(transaction.doc, mapped);
            const action = transaction.getMeta(uploads);
            if (action?.add) {
              const { id, position, element } = action.add;
              decorations = decorations.add(transaction.doc, [
                Decoration.widget(position, element, {
                  id,
                  key: id,
                  side: 1,
                  element,
                }),
              ]);
            }
            if (action?.remove)
              decorations = decorations.remove(
                decorations.find(
                  undefined,
                  undefined,
                  (spec) => spec.id === action.remove,
                ),
              );
            return decorations;
          },
        },
        props: { decorations: (state) => uploads.getState(state) },
      }),
    ];
  },
});

export function showImageUpload(
  editor: Editor,
  id: string,
  fileName: string,
  cancel: () => void,
) {
  const element = document.createElement("span");
  element.className = "content-image-upload";
  element.contentEditable = "false";
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", `Image upload: ${fileName}`);
  const name = document.createElement("span");
  name.textContent = fileName;
  const progress = document.createElement("progress");
  progress.setAttribute("aria-label", `Uploading ${fileName}`);
  // Fetch provides no upload progress events. Omit value for an honest indeterminate bar.
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Cancel";
  button.setAttribute("aria-label", `Cancel upload of ${fileName}`);
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  });
  element.append(name, progress, button);
  editor.view.dispatch(
    editor.state.tr.setMeta(uploads, {
      add: { id, position: editor.state.selection.from, element },
    }),
  );
}

export function imageUploadPosition(editor: Editor, id: string) {
  return uploads
    .getState(editor.state)
    ?.find(undefined, undefined, (spec) => spec.id === id)[0]?.from;
}

export function removeImageUpload(editor: Editor, id: string) {
  if (!editor.isDestroyed)
    editor.view.dispatch(editor.state.tr.setMeta(uploads, { remove: id }));
}
