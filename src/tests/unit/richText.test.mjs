import { test } from "node:test";
import assert from "node:assert/strict";
import { contentPayload } from "../../src/state/remote/queries/contentModel.ts";
import {
  parseContent,
  contentText,
  hasContent,
} from "../../src/components/ContentEditor/content.ts";

test("legacy text remains literal, including markup and line breaks", () => {
  const doc = parseContent("<script>alert(1)</script>\nHello");
  assert.equal(doc.content[0].content[0].text, "<script>alert(1)</script>");
  assert.equal(
    contentText(JSON.stringify(doc)),
    "<script>alert(1)</script>\nHello",
  );
});
test("rich text round trips without losing formatting", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Hello", marks: [{ type: "bold" }] }],
      },
    ],
  };
  assert.deepEqual(parseContent(JSON.stringify(doc)), doc);
  assert.equal(contentText(JSON.stringify(doc)), "Hello");
});
test("empty documents are invalid but image-only documents are valid", () => {
  assert.equal(hasContent(""), false);
  assert.equal(
    hasContent('{"type":"doc","content":[{"type":"paragraph"}]}'),
    false,
  );
  assert.equal(hasContent("   "), false);
  assert.equal(
    hasContent(
      '{"type":"doc","content":[{"type":"image","attrs":{"src":"/image"}}]}',
    ),
    true,
  );
});
test("all content types send structured content as a string through the existing API adapters", () => {
  const serialized = JSON.stringify(parseContent("First line\nSecond line"));
  for (const [type, field] of [
    ["News", "body"],
    ["Event", "description"],
    ["ReleaseNote", "content"],
  ]) {
    const payload = contentPayload(type, { [field]: serialized });
    assert.equal(typeof payload.content, "string");
    assert.deepEqual(parseContent(payload.content), parseContent(serialized));
  }
});

test("non-document JSON and malformed JSON remain plain text", () => {
  for (const value of ["123", '{"title":"hello"}', "{broken"]) {
    assert.equal(contentText(value), value);
  }
});
