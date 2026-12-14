import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContentEditor } from "@/components/ContentEditor/ContentEditor";
import { PrivateAssetOwnerType } from "@/state/remote/queries/privateAssets";

function Fixture() {
  const [value, setValue] = useState(() =>
    new URLSearchParams(location.search).has("tags")
      ? JSON.stringify({
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: ["blue", "green", "orange", "red", "yellow"].map(
                (colour) => ({
                  type: "text",
                  text: colour,
                  marks: [{ type: "simpleTag", attrs: { bgColour: colour } }],
                }),
              ),
            },
          ],
        })
      : "Legacy body",
  );
  const [busy, setBusy] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const ownerId = new URLSearchParams(location.search).get("unsaved")
    ? undefined
    : "owner-id";
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => setReadOnly(!readOnly)}
      >
        Toggle read-only
      </button>
      <ContentEditor
        ownerId={ownerId}
        ownerType={PrivateAssetOwnerType.News}
        value={value}
        onChange={setValue}
        onBusyChange={setBusy}
        readOnly={readOnly}
      />
      <output data-testid="saved">{value}</output>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    <Fixture />
  </QueryClientProvider>,
);
