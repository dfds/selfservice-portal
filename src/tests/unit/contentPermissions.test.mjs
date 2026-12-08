import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import * as model from "../../src/state/remote/queries/contentModel.ts";
import * as richText from "../../src/components/ContentEditor/content.ts";

let data;
let ceMode = false;
const noop = () => {};
const react = {
  createElement: (type, props, ...children) => ({
    type,
    props: props ?? {},
    children,
  }),
  Fragment: "fragment",
  useState: (initial) => [
    typeof initial === "function" ? initial() : initial,
    noop,
  ],
  useEffect: noop,
  useContext: () => ({ isCloudEngineerEnabled: ceMode }),
  useRef: () => ({ current: null }),
};
react.default = react;
const stubs = new Proxy(
  {},
  {
    get: (_, name) => {
      if (
        ["useNews", "useEvents", "useReleaseNotes", "useReleaseNote"].includes(
          name,
        )
      )
        return () => ({ data, isFetched: true, isPending: false });
      if (name === "intlFormatDistance" || name === "formatEventDateTime")
        return () => "date";
      if (name === "useRybbit") return () => ({ trackEvent: noop });
      if (name === "useTopBarActions") return () => ({ setActions: noop });
      if (name === "useNavigate" || name === "useMutationToast")
        return () => noop;
      if (name === "useParams") return () => ({ id: "one" });
      if (String(name).startsWith("use")) return () => ({});
      return String(name);
    },
  },
);
async function load(path, extra = "") {
  const source = await readFile(
    new URL(`../../src/pages/${path}`, import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source + extra, {
    fileName: path,
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  new Function("exports", "require", compiled)(exports, (name) =>
    name === "react"
      ? react
      : name.endsWith("contentModel")
      ? model
      : name.endsWith("ContentEditor/content")
      ? richText
      : name.endsWith("/Nope")
      ? { default: "Nope" }
      : name.endsWith("/Page")
      ? { default: "Page" }
      : stubs,
  );
  return exports;
}
const { NewsRow } = await load("news/index.jsx", "\nexport { NewsRow };\n");
const { default: EventRecord } = await load("events/eventRecord.jsx");
const { default: Manage } = await load("release-notes/manage.tsx");
const { default: Create } = await load("release-notes/create.tsx");
const { default: Edit } = await load("release-notes/edit.tsx");
const { default: Releases } = await load("release-notes/index.jsx");
const resource = (allow) => ({
  _links: { self: { href: "https://api/content/one", allow } },
});
const item = (allow) => ({
  ...resource(allow),
  id: "one",
  title: "Title",
  content: "{}",
  releaseDate: "2026-06-15",
  eventDate: "2026-06-15",
  attachments: [],
});
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.children)];
}
const labels = (tree) =>
  nodes(tree)
    .map((node) => node.props["aria-label"] ?? node.props.trackName)
    .filter(Boolean);

for (const allow of [
  ["GET"],
  ["GET", "PATCH"],
  ["GET", "DELETE"],
  ["GET", "PATCH", "DELETE"],
]) {
  test(`content row buttons respect independent API permissions: ${allow}`, () => {
    const news = labels(NewsRow({ item: item(allow) }));
    const events = labels(EventRecord({ event: item(allow) }));
    for (const row of [news, events]) {
      assert.equal(
        row.some((label) => label.startsWith("Edit")),
        allow.includes("PATCH"),
      );
      assert.equal(
        row.some((label) => label.startsWith("Delete")),
        allow.includes("DELETE"),
      );
    }
    assert.equal(
      news.some((label) => label.startsWith("Highlight")),
      allow.includes("PATCH"),
    );
    data = { ...resource(["GET"]), items: [item(allow)] };
    const management = labels(Manage());
    assert.equal(
      management.includes("ReleaseNote-ToggleActiveButtonClicked"),
      allow.includes("PATCH"),
    );
    assert.equal(
      management.includes("ReleaseNote-EditButtonClicked"),
      allow.includes("PATCH"),
    );
    assert.equal(
      management.includes("ReleaseNote-DeleteButtonClicked"),
      allow.includes("DELETE"),
    );
    assert.equal(management.includes("ReleaseNote-CreateButtonClicked"), false);
  });
}
test("missing links deny content actions even in CE mode", () => {
  ceMode = true;
  const noLinks = { ...item([]), _links: undefined };
  assert.deepEqual(labels(NewsRow({ item: noLinks })), []);
  assert.deepEqual(labels(EventRecord({ event: noLinks })), []);
  data = { items: [noLinks] };
  assert.deepEqual(labels(Manage()), []);
  assert.equal(
    nodes(Create()).some((node) => node.type === "Editor"),
    false,
  );
  ceMode = false;
});

test("release-note creation and direct edit routes use collection/item permissions, not CE mode", () => {
  for (const allow of [["GET"], ["GET", "POST"]]) {
    data = { ...resource(allow), items: [] };
    assert.equal(
      labels(Manage()).includes("ReleaseNote-CreateButtonClicked"),
      allow.includes("POST"),
    );
    assert.equal(
      nodes(Releases()).some((node) => node.type?.name === "ManageButton"),
      allow.includes("POST"),
    );
    assert.equal(
      nodes(Create()).some((node) => node.type === "Editor"),
      allow.includes("POST"),
    );
  }
  for (const allow of [["GET"], ["GET", "PATCH"], ["GET", "DELETE"]]) {
    data = item(allow);
    assert.equal(
      nodes(Edit()).some((node) => node.type === "Page"),
      allow.includes("PATCH"),
    );
    assert.equal(
      nodes(Edit()).some((node) => node.type === "Nope"),
      !allow.includes("PATCH"),
    );
  }
});
