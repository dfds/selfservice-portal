import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("../../src/AppContext.jsx", import.meta.url),
  "utf8",
);
const ast = ts.createSourceFile(
  "AppContext.jsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.JSX,
);
function findFunction(name, node = ast) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === name)
    return node.getText(ast);
  return ts.forEachChild(node, (child) => findFunction(name, child));
}

for (const [name, field, stateName, setter] of [
  [
    "toggleShowOnlyMyCapabilities",
    "showOnlyMyCapabilities",
    "showOnlyMyCapabilities",
    "setShowOnlyMyCapabilities",
  ],
  [
    "toggleShowDeletedCapabilities",
    "showDeletedCapabilities",
    "showDeletedCapabilities",
    "setShowDeletedCapabilities",
  ],
]) {
  test(`${name} preserves event consent and does not toggle back after a canonical refetch`, () => {
    const settings = {
      signedUpForEvents: true,
      seenReleaseNoteIds: ["seen"],
      [field]: false,
    };
    let submitted;
    let state = false;
    const makeToggle = new Function(
      "myUserSettings",
      stateName,
      setter,
      "updateUserSettings",
      "queryClient",
      `${findFunction(name)}; return ${name};`,
    );
    const toggle = makeToggle(
      settings,
      state,
      (value) => {
        state = typeof value === "function" ? value(state) : value;
      },
      (payload, callbacks) => {
        submitted = { payload, callbacks };
      },
      { invalidateQueries() {} },
    );
    toggle();
    assert.deepEqual(submitted.payload, { ...settings, [field]: true });
    state = true; // Canonical query refresh updates the state before onSuccess.
    submitted.callbacks.onSuccess();
    assert.equal(state, true);
    assert.equal(settings[field], false);
    submitted = undefined;
    makeToggle(
      undefined,
      false,
      () => {},
      () => {
        submitted = true;
      },
      {},
    )();
    assert.equal(submitted, undefined);
  });
}
