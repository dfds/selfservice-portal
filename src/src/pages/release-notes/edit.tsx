import React, { useState, useEffect } from "react";
import Page from "@/components/Page";
import Nope from "@/components/Nope";
import "./style.scss";

import { Editor, EditorMode } from "./editor/editor";
import { useReleaseNote } from "@/state/remote/queries/releaseNotes";
import { useParams } from "react-router-dom";
import { allowsContentAction } from "@/state/remote/queries/contentModel";

export function ReleaseNotesEdit() {
  const { id } = useParams();
  const { isFetched, data } = useReleaseNote(id);
  const [content, setContent] = useState({});
  const [doc, setDoc] = useState({});
  const [contentReady, setContentReady] = useState(false);

  useEffect(() => {
    if (data != null && allowsContentAction(data, "PATCH")) {
      const parsed = JSON.parse(data.content);
      setDoc(data);
      setContent(parsed);
      setContentReady(true);
    }
  }, [data]);

  if (!isFetched) return null;

  return (
    <>
      {allowsContentAction(data, "PATCH") ? (
        <Page title="">
          {contentReady && (
            <Editor defaultContent={content} mode={EditorMode.Edit} doc={doc} />
          )}
        </Page>
      ) : (
        <Nope />
      )}
    </>
  );
}

export default ReleaseNotesEdit;
