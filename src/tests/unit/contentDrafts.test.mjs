import { test } from "node:test";
import assert from "node:assert/strict";
import { contentPayload } from "../../src/state/remote/queries/contentModel.ts";

test("News and Events can be created as drafts or published explicitly", () => {
  for (const type of ["News", "Event"]) {
    assert.equal(
      contentPayload(type, { status: "Draft" }, true).status,
      "Draft",
    );
    assert.equal(
      contentPayload(type, { status: "Published" }, true).status,
      "Published",
    );
  }
});
test("asset claims include an empty list so removing all images is persisted", () => {
  for (const type of ["News", "Event", "ReleaseNote"]) {
    assert.deepEqual(contentPayload(type, { assetIds: ["image"] }).assetIds, [
      "image",
    ]);
    assert.deepEqual(contentPayload(type, { assetIds: [] }).assetIds, []);
    assert.equal("assetIds" in contentPayload(type, {}), false);
  }
});
