import { test } from "node:test";
import assert from "node:assert/strict";
import * as images from "../../src/components/ContentEditor/content.ts";

test("upload validation rejects empty, oversized, and unsupported files", () => {
  assert.equal(images.imageUploadError({ size: 4, type: "image/png" }), null);
  assert.match(
    images.imageUploadError({ size: 0, type: "image/png" }),
    /empty/,
  );
  assert.match(
    images.imageUploadError({ size: 11 * 1024 * 1024, type: "image/png" }),
    /10MB/,
  );
  assert.match(
    images.imageUploadError({ size: 4, type: "image/svg+xml" }),
    /PNG/,
  );
});

test("saved images keep stable IDs without preview URLs", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "image",
        attrs: {
          assetId: "one",
          src: "https://preview/expiring",
          alt: "Banner",
        },
      },
    ],
  };
  const saved = images.serializeContent(doc);
  assert.equal(JSON.parse(saved).content[0].attrs.src, "cid:one");
  assert.deepEqual(images.contentAssetIds(saved), ["one"]);
  assert.equal(doc.content[0].attrs.src, "https://preview/expiring");
  assert.deepEqual(images.contentAssetIds("Plain text"), []);
});
test("preview refresh resolves stable references without changing saved content", () => {
  const saved = JSON.stringify({
    type: "doc",
    content: [{ type: "image", attrs: { assetId: "one", src: "cid:one" } }],
  });
  assert.equal(
    images.resolveContentImages(saved, new Map([["one", "https://fresh"]]))
      .content[0].attrs.src,
    "https://fresh",
  );
  assert.equal(
    images.resolveContentImages(saved, new Map()).content[0].attrs.src,
    "",
  );
  assert.equal(JSON.parse(saved).content[0].attrs.src, "cid:one");
});
