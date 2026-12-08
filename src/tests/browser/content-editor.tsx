import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContentEditor } from "@/components/ContentEditor/ContentEditor";

function Fixture() {
  const [value, setValue] = useState("Legacy body");
  const [readOnly, setReadOnly] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setReadOnly(!readOnly)}>
        Toggle read-only
      </button>
      <ContentEditor value={value} onChange={setValue} readOnly={readOnly} />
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
