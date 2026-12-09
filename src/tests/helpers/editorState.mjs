// Load the real TypeScript helpers without introducing a second implementation.
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compiled = ts
  .transpileModule(
    await readFile(
      new URL(
        "../../src/components/ContentEditor/editorState.ts",
        import.meta.url,
      ),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    },
  )
  .outputText.replace(
    '"./content"',
    JSON.stringify(
      new URL("../../src/components/ContentEditor/content.ts", import.meta.url)
        .href,
    ),
  );
export const { initialEditorState, editorPayload, editorSnapshot } =
  await import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
  );
