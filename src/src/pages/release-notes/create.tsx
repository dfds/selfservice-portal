import React from "react";
import Page from "@/components/Page";
import Nope from "@/components/Nope";
import "./style.scss";

import { Editor, EditorMode } from "./editor/editor";
import { useReleaseNotes } from "@/state/remote/queries/releaseNotes";
import { allowsContentAction } from "@/state/remote/queries/contentModel";

export default function ReleaseNotesCreate() {
  const { data, isPending } = useReleaseNotes({ includeDrafts: true });
  if (isPending) return null;

  return (
    <>
      {allowsContentAction(data, "POST") ? (
        <Page title="">
          <Editor mode={EditorMode.Create} />
        </Page>
      ) : (
        <Nope />
      )}
    </>
  );
}
