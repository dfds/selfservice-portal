import { test } from "node:test";
import assert from "node:assert/strict";
import { initialEditorState, editorPayload } from "../helpers/editorState.mjs";

for (const type of ["News", "Event", "ReleaseNote"]) {
  test(`${type} creates an unpublished draft with writable fields and an offset-bearing date`, () => {
    const state = initialEditorState(type);
    state.title = " Title ";
    const payload = editorPayload(type, state, true);
    assert.equal(payload.title, "Title");
    assert.equal(payload.status, "Draft");
    assert.match(payload.date, /Z$/);
    assert.equal(Number.isNaN(Date.parse(payload.date)), false);
    assert.equal("id" in payload, false);
    assert.equal("assetIds" in payload, false);
  });
  test(`${type} edits preserve publication and structured image references`, () => {
    const content = JSON.stringify({
      type: "doc",
      content: [{ type: "image", attrs: { assetId: "one", src: "cid:one" } }],
    });
    const state = initialEditorState(type, {
      title: "Title",
      date: "2030-01-02T09:00:00Z",
      status: "Published",
      content,
      attachments: [],
    });
    assert.equal(editorPayload(type, state).status, "Published");
    assert.equal(editorPayload(type, state).content, content);
    state.content = JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph" }],
    });
    assert.equal(editorPayload(type, state).content.includes("cid:one"), false);
    assert.equal("type" in editorPayload(type, state), false);
  });
}
