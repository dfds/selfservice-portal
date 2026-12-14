import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialEditorState,
  editorPayload,
  editorSnapshot,
} from "../helpers/editorState.mjs";

test("Event saves serialize attachment request fields and preserve loaded types", () => {
  const existing = {
    id: "attachment-id",
    url: "https://example.com/recording",
    type: "Recording",
    description: "Recording",
    createdAt: "2030-01-01T00:00:00Z",
  };
  const state = initialEditorState("Event", {
    title: "Event",
    date: "2030-01-02T09:00:00Z",
    status: "Draft",
    content: "Body",
    attachments: [existing],
  });
  assert.equal(state.attachments[0].type, "Recording");
  state.attachments.push({
    url: "https://example.com/document",
    type: "Document",
    description: "Slides",
  });
  state.attachments.push({ url: "  ", type: "Other" });
  for (const creating of [true, false]) {
    assert.deepEqual(editorPayload("Event", state, creating).attachments, [
      {
        id: "attachment-id",
        url: "https://example.com/recording",
        type: "Recording",
        description: "Recording",
      },
      {
        url: "https://example.com/document",
        type: "Document",
        description: "Slides",
      },
    ]);
  }
  assert.equal(
    state.attachments[0].createdAt,
    existing.createdAt,
    "saving does not mutate loaded resources",
  );
});

for (const type of ["News", "Event", "ReleaseNote"]) {
  test(`${type} defaults to Draft and preserves status and content when saving`, () => {
    const state = initialEditorState(type);
    assert.equal(state.status, "Draft");
    assert.equal(editorPayload(type, state, true).status, "Draft");
    const item = {
      title: "Existing",
      content: "Legacy body",
      date: "2030-01-02T09:30:00Z",
      status: "Published",
      attachments: [],
    };
    const loaded = initialEditorState(type, item);
    assert.equal(editorPayload(type, loaded).status, "Published");
    assert.equal(editorPayload(type, state).status, "Draft");
    assert.equal("type" in editorPayload(type, loaded), false);
    assert.equal(editorPayload(type, state, true).type, type);
    assert.equal(
      loaded.status,
      "Published",
      "editing does not change publication status",
    );
    assert.match(editorPayload(type, loaded).content, /Legacy body/);
    for (const creating of [true, false]) {
      const payload = editorPayload(type, loaded, creating);
      const allowedFields = [
        "title",
        "content",
        "date",
        "status",
        "frontpageSummary",
        "attachments",
        ...(creating ? ["type"] : []),
      ];
      assert.deepEqual(
        Object.keys(payload).filter((key) => !allowedFields.includes(key)),
        [],
        "save payload contains only fields accepted by the content API",
      );
      assert.equal(payload.status, creating ? "Draft" : "Published");
    }
    const snapshot = editorSnapshot(loaded);
    loaded.title = "Changed";
    assert.notEqual(editorSnapshot(loaded), snapshot);
    loaded.title = "Existing";
    assert.equal(editorSnapshot(loaded), snapshot);
    const document = JSON.parse(loaded.content);
    document.content[0].attrs = { textAlign: null };
    loaded.content = JSON.stringify(document);
    assert.equal(
      editorSnapshot(loaded),
      snapshot,
      "default editor attributes are not unsaved changes",
    );
    document.content[0].attrs.textAlign = "center";
    loaded.content = JSON.stringify(document);
    assert.notEqual(
      editorSnapshot(loaded),
      snapshot,
      "formatting changes are unsaved changes",
    );
  });
}
