import React from "react";
import { useParams } from "react-router-dom";
import Page from "@/components/Page";
import { ContentEditor } from "@/components/ContentEditor/ContentEditor";
import { PrivateAssetOwnerType } from "@/state/remote/queries/privateAssets";
import { useReleaseNote } from "@/state/remote/queries/releaseNotes";

export default function ReleaseNotesView() {
  const { id } = useParams();
  const { data } = useReleaseNote(id);
  return (
    <Page title="">
      {data && (
        <ContentEditor
          ownerId={data.id}
          ownerType={PrivateAssetOwnerType.ReleaseNote}
          value={data.content}
          readOnly
        />
      )}
    </Page>
  );
}
