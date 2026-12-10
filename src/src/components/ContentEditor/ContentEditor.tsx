import * as React from "react";
import { EditorContent, EditorContext, useEditor } from "@tiptap/react";

// --- Tiptap Core Extensions ---
import { StarterKit } from "@tiptap/starter-kit";
import { ContentImage, ContentImageUpload } from "./ContentImages";
import { ImageUploadPlaceholders } from "./ImageUploadPlaceholders";
import {
  PrivateAssetOwnerType,
  useOwnerAssets,
} from "@/state/remote/queries/privateAssets";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { TextAlign } from "@tiptap/extension-text-align";
import { Typography } from "@tiptap/extension-typography";
import { Highlight } from "@tiptap/extension-highlight";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { Underline } from "@tiptap/extension-underline";

// --- Custom Extensions ---
import { Link } from "@/pages/release-notes/editor/tiptap/components/tiptap-extension/link-extension";
import { Selection } from "@/pages/release-notes/editor/tiptap/components/tiptap-extension/selection-extension";
import { TrailingNode } from "@/pages/release-notes/editor/tiptap/components/tiptap-extension/trailing-node-extension";

// --- UI Primitives ---
import { Button } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui-primitive/button";
import { Spacer } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui-primitive/spacer";
import {
  Toolbar,
  ToolbarGroup,
  ToolbarSeparator,
} from "@/pages/release-notes/editor/tiptap/components/tiptap-ui-primitive/toolbar";

// --- Tiptap Node ---
import "@/pages/release-notes/editor/tiptap/components/tiptap-node/code-block-node/code-block-node.scss";
import "@/pages/release-notes/editor/tiptap/components/tiptap-node/list-node/list-node.scss";
import "@/pages/release-notes/editor/tiptap/components/tiptap-node/image-node/image-node.scss";
import "@/pages/release-notes/editor/tiptap/components/tiptap-node/paragraph-node/paragraph-node.scss";

// --- Tiptap UI ---
import { HeadingDropdownMenu } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/heading-dropdown-menu";
import { SimpleTagDropdownMenu } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/simple-tag-dropdown-menu";
import { ListDropdownMenu } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/list-dropdown-menu";
import { BlockQuoteButton } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/blockquote-button";
import { CodeBlockButton } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/code-block-button";
import {
  ColorHighlightPopover,
  ColorHighlightPopoverContent,
  ColorHighlightPopoverButton,
} from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/color-highlight-popover";
import {
  LinkPopover,
  LinkContent,
  LinkButton,
} from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/link-popover";
import { MarkButton } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/mark-button";
import { TextAlignButton } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/text-align-button";
import { UndoRedoButton } from "@/pages/release-notes/editor/tiptap/components/tiptap-ui/undo-redo-button";

// --- Icons ---
import { ArrowLeftIcon } from "@/pages/release-notes/editor/tiptap/components/tiptap-icons/arrow-left-icon";
import { HighlighterIcon } from "@/pages/release-notes/editor/tiptap/components/tiptap-icons/highlighter-icon";
import { LinkIcon } from "@/pages/release-notes/editor/tiptap/components/tiptap-icons/link-icon";

// --- Hooks ---
import { useMobile } from "@/pages/release-notes/editor/tiptap/hooks/use-mobile";
import { useCursorVisibility } from "@/pages/release-notes/editor/tiptap/hooks/use-cursor-visibility";

// --- Components ---
import { ThemeToggle } from "@/pages/release-notes/editor/tiptap/components/tiptap-templates/simple/theme-toggle";

// --- Lib ---

// --- Styles ---
import "@/pages/release-notes/editor/tiptap/components/tiptap-templates/simple/simple-editor.scss";

// --- DFDS components ---
import { SimpleTag } from "@/pages/release-notes/editor/tiptap/components/simple-tag";

import {
  parseContent,
  serializeContent,
  resolveContentImages,
} from "./content";
import "./style.scss";

const MainToolbarContent = ({
  onHighlighterClick,
  onLinkClick,
  isMobile,
  imageUpload,
}: {
  imageUpload: React.ReactNode;
  onHighlighterClick: () => void;
  onLinkClick: () => void;
  isMobile: boolean;
}) => {
  return (
    <>
      <Spacer />

      <ToolbarGroup>
        <UndoRedoButton action="undo" />
        <UndoRedoButton action="redo" />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <HeadingDropdownMenu levels={[1, 2, 3, 4]} />
        <ListDropdownMenu types={["bulletList", "orderedList", "taskList"]} />
        <BlockQuoteButton />
        <CodeBlockButton />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <MarkButton type="bold" />
        <MarkButton type="italic" />
        <MarkButton type="strike" />
        <MarkButton type="code" />
        <MarkButton type="underline" />
        {!isMobile ? (
          <ColorHighlightPopover />
        ) : (
          <ColorHighlightPopoverButton onClick={onHighlighterClick} />
        )}
        {!isMobile ? <LinkPopover /> : <LinkButton onClick={onLinkClick} />}
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <MarkButton type="superscript" />
        <MarkButton type="subscript" />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        <TextAlignButton align="left" />
        <TextAlignButton align="center" />
        <TextAlignButton align="right" />
        <TextAlignButton align="justify" />
      </ToolbarGroup>

      <ToolbarSeparator />

      <ToolbarGroup>
        {imageUpload}
        <SimpleTagDropdownMenu />
      </ToolbarGroup>

      <Spacer />

      {isMobile && <ToolbarSeparator />}

      <ToolbarGroup>
        <ThemeToggle />
      </ToolbarGroup>
    </>
  );
};

const MobileToolbarContent = ({
  type,
  onBack,
}: {
  type: "highlighter" | "link";
  onBack: () => void;
}) => (
  <>
    <ToolbarGroup>
      <Button data-style="ghost" onClick={onBack}>
        <ArrowLeftIcon className="tiptap-button-icon" />
        {type === "highlighter" ? (
          <HighlighterIcon className="tiptap-button-icon" />
        ) : (
          <LinkIcon className="tiptap-button-icon" />
        )}
      </Button>
    </ToolbarGroup>

    <ToolbarSeparator />

    {type === "highlighter" ? (
      <ColorHighlightPopoverContent />
    ) : (
      <LinkContent />
    )}
  </>
);

export interface ContentEditorProps {
  value?: string | import("@tiptap/react").JSONContent;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  label?: string;
  id?: string;
  ownerId?: string;
  ownerType?: PrivateAssetOwnerType;
  onBusyChange?: (busy: boolean) => void;
}

export function ContentEditor({
  value,
  onChange,
  readOnly = false,
  label = "Content",
  id,
  ownerId,
  ownerType,
  onBusyChange,
}: ContentEditorProps) {
  const isMobile = useMobile();
  const [mobileView, setMobileView] = React.useState<
    "main" | "highlighter" | "link"
  >("main");
  const toolbarRef = React.useRef<HTMLDivElement>(null);

  const { data: assets } = useOwnerAssets(
    ownerId,
    ownerType ?? PrivateAssetOwnerType.News,
  );
  const urls = React.useMemo(
    () =>
      new Map(
        (assets ?? []).flatMap((asset) =>
          asset.url ? [[asset.assetId, asset.url] as [string, string]] : [],
        ),
      ),
    [assets],
  );
  const editorContent = resolveContentImages(value, urls);
  const editable = !readOnly;

  const editor = useEditor({
    immediatelyRender: false,
    editable: editable,
    editorProps: {
      handleDrop: (_view, event) => {
        if (!event.dataTransfer?.files.length) return false;
        event.preventDefault();
        return true;
      },
      attributes: {
        autocomplete: "off",
        autocorrect: "off",
        autocapitalize: "off",
        "aria-label": label,
        role: "textbox",
        "aria-multiline": "true",
        ...(id ? { id } : {}),
      },
    },
    extensions: [
      StarterKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Underline,
      TaskList,
      TaskItem.configure({ nested: true }),
      Highlight.configure({ multicolor: true }),
      ContentImage,
      ImageUploadPlaceholders,
      Typography,
      Superscript,
      Subscript,

      Selection,
      TrailingNode,
      Link.configure({ openOnClick: readOnly }),
      SimpleTag,
    ],
    content: editorContent,
    onUpdate: ({ editor }) => onChange?.(serializeContent(editor.getJSON())),
  });

  useCursorVisibility({
    editor,
    overlayHeight: toolbarRef.current?.getBoundingClientRect().height ?? 0,
  });

  React.useEffect(() => {
    if (!isMobile && mobileView !== "main") {
      setMobileView("main");
    }
  }, [isMobile, mobileView]);

  React.useEffect(() => {
    if (
      editor &&
      serializeContent(editor.getJSON()) !== JSON.stringify(parseContent(value))
    ) {
      editor.commands.setContent(resolveContentImages(value, urls), false);
    }
  }, [editor, value]);

  React.useEffect(() => {
    if (!editor) return;
    const transaction = editor.state.tr;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "image" || !node.attrs.assetId) return;
      const src = urls.get(node.attrs.assetId) ?? "";
      if (node.attrs.src !== src)
        transaction.setNodeMarkup(pos, undefined, { ...node.attrs, src });
    });
    if (transaction.docChanged)
      editor.view.dispatch(transaction.setMeta("addToHistory", false));
  }, [editor, urls]);

  React.useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  return (
    <div
      className={`shared-content-editor ${
        readOnly ? "is-readonly" : "is-editable"
      }`}
    >
      <EditorContext.Provider value={{ editor }}>
        {!readOnly && (
          <Toolbar ref={toolbarRef}>
            {mobileView === "main" ? (
              <MainToolbarContent
                onHighlighterClick={() => setMobileView("highlighter")}
                onLinkClick={() => setMobileView("link")}
                isMobile={isMobile}
                imageUpload={
                  <ContentImageUpload
                    ownerId={ownerId}
                    ownerType={ownerType}
                    onBusyChange={onBusyChange}
                  />
                }
              />
            ) : (
              <MobileToolbarContent
                type={mobileView === "highlighter" ? "highlighter" : "link"}
                onBack={() => setMobileView("main")}
              />
            )}
          </Toolbar>
        )}
        <EditorContent editor={editor} className="simple-editor-content" />
      </EditorContext.Provider>
    </div>
  );
}
