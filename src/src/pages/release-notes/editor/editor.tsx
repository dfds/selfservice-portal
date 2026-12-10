import React from "react";
import { ContentEditor } from "@/components/ContentEditor/ContentEditor";
import { PrivateAssetOwnerType } from "@/state/remote/queries/privateAssets";

export function Editor({ defaultContent, doc }) {
  return (
    <div className="editor-primary">
      <ContentEditor
        ownerId={doc?.id}
        ownerType={PrivateAssetOwnerType.ReleaseNote}
        value={defaultContent}
        readOnly
      />
    </div>
  );
}
