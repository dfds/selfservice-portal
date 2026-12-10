import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import * as model from "../../src/state/remote/queries/contentModel.ts";
import * as richText from "../../src/components/ContentEditor/content.ts";

let data;
let ceMode = false;
let routeId = "one";
let submitted;
let topBarActions;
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
  useEffect: (effect) => {
    effect();
  },
  useContext: () => ({ isCloudEngineerEnabled: ceMode }),
  useRef: () => ({ current: null }),
};
react.default = react;
const stubs = new Proxy(
  {},
  {
    get: (_, name) => {
      if (
        [
          "useNews",
          "useEvents",
          "useReleaseNotes",
          "useReleaseNote",
          "useEditorResource",
        ].includes(name)
      )
        return () => ({ data, isFetched: true, isPending: false });
      if (name === "intlFormatDistance" || name === "formatEventDateTime")
        return () => "date";
      if (name === "useRybbit") return () => ({ trackEvent: noop });
      if (name === "useTopBarActions")
        return () => ({
          setActions: (actions) => {
            topBarActions = actions;
          },
        });
      if (name === "useNavigate") return () => noop;
      if (name === "useMutationToast")
        return () => (payload) => {
          submitted = payload;
        };
      if (name === "useParams") return () => ({ id: routeId });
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
      : name.endsWith("/ContentPublicationButton")
      ? { default: "PublicationButton" }
      : name.endsWith("/Nope")
      ? { default: "Nope" }
      : name.endsWith("/Page")
      ? { default: "Page" }
      : stubs,
  );
  return exports;
}
const { default: NewsPage, NewsRow } = await load(
  "news/index.jsx",
  "\nexport { NewsRow };\n",
);
const { default: EventsPage } = await load("events/index.jsx");
const { default: EventRecord, getAttachmentIcon } = await load(
  "events/eventRecord.jsx",
);
const { default: SharedEditor } = await load(
  "../components/ContentEditor/ContentEditorPage.tsx",
);
const Create = () => {
  routeId = undefined;
  return SharedEditor({ type: "ReleaseNote" });
};
const Edit = () => {
  routeId = "one";
  return SharedEditor({ type: "ReleaseNote" });
};
const { default: Releases, ReleaseNoteRow } = await load(
  "release-notes/index.jsx",
);
const { default: PublicationButton } = await load(
  "../components/ContentEditor/ContentPublicationButton.tsx",
);
const resource = (allow) => ({
  _links: { self: { href: "https://api/content/one", allow } },
});
const item = (allow) => ({
  ...resource(allow),
  id: "one",
  type: "ReleaseNote",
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

test("publication controls require PATCH and send only the new status", () => {
  for (const status of ["Draft", "Published"]) {
    assert.equal(
      PublicationButton({ item: { ...item(["GET"]), status } }),
      null,
    );
    assert.equal(
      PublicationButton({ item: { ...item(["GET", "DELETE"]), status } }),
      null,
    );
    submitted = undefined;
    const button = PublicationButton({
      item: { ...item(["GET", "PATCH"]), status },
    });
    const action = status === "Draft" ? "Publish" : "Unpublish";
    assert.equal(button.props["aria-label"], `${action} "Title"`);
    let prevented = false;
    let stopped = false;
    button.props.onClick({
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      },
    });
    assert.ok(prevented && stopped);
    assert.deepEqual(submitted, {
      id: "one",
      payload: { status: status === "Draft" ? "Published" : "Draft" },
    });
  }
});

test("event attachments render icons matching API attachment types", () => {
  const expected = {
    Recording: "Play",
    Document: "FileText",
    Image: "Image",
    Other: "Link",
  };
  const attachments = Object.keys(expected).map((type) => ({
    type,
    url: `https://example.com/${type}`,
  }));
  const tree = EventRecord({ event: { ...item(["GET"]), attachments } });
  for (const attachment of attachments) {
    const link = nodes(tree).find((node) => node.props.href === attachment.url);
    assert.equal(link.children[0].type, expected[attachment.type]);
    assert.equal(
      getAttachmentIcon(attachment.type.toLowerCase()).type,
      expected[attachment.type],
    );
  }
  assert.equal(getAttachmentIcon(undefined).type, "Link");
  assert.equal(getAttachmentIcon("Unknown").type, "Link");
});

for (const allow of [
  ["GET"],
  ["GET", "PATCH"],
  ["GET", "DELETE"],
  ["GET", "PATCH", "DELETE"],
]) {
  test(`content row buttons respect independent API permissions: ${allow}`, () => {
    const newsTree = NewsRow({ item: item(allow) });
    const eventTree = EventRecord({ event: item(allow) });
    const news = labels(newsTree);
    const events = labels(eventTree);
    for (const tree of [newsTree, eventTree]) {
      assert.equal(
        nodes(tree).some((node) =>
          /(?:^|\s)opacity-0(?:\s|$)/.test(node.props.className ?? ""),
        ),
        false,
        "row actions are visible without hovering",
      );
    }
    assert.equal(
      events.some((label) => /highlight/i.test(label)),
      false,
      "Events do not have a highlight action",
    );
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
    const releaseTree = ReleaseNoteRow({ note: item(allow), onDelete: noop });
    const management = labels(releaseTree);
    assert.equal(
      management.some((label) => /highlight/i.test(label)),
      false,
      "Release Notes do not have a highlight action",
    );
    assert.equal(
      nodes(releaseTree).some((node) => node.type === "PublicationButton"),
      allow.includes("PATCH"),
    );
    assert.equal(management.includes('Edit "Title"'), allow.includes("PATCH"));
    assert.equal(
      management.includes('Delete "Title"'),
      allow.includes("DELETE"),
    );
    assert.equal(management.includes("ReleaseNote-CreateButtonClicked"), false);
  });
}
test("content lists show only a Published tag to the right of the title", () => {
  for (const status of ["Draft", "Published"]) {
    const record = { ...item(["GET", "PATCH"]), status, isHighlighted: true };
    const news = NewsRow({ item: record });
    for (const tree of [
      news,
      EventRecord({ event: record }),
      ReleaseNoteRow({ note: record, onDelete: noop }),
    ]) {
      const badges = nodes(tree).filter((node) => node.type === "Badge");
      assert.equal(badges.length, status === "Published" ? 1 : 0);
      if (badges.length) {
        assert.deepEqual(badges[0].children, ["Published"]);
        const parent = nodes(tree).find((node) =>
          node.children?.includes(badges[0]),
        );
        assert.match(parent.props.className, /\bflex\b/);
        assert.match(parent.props.className, /\bitems-center\b/);
        const previous =
          parent.children[parent.children.indexOf(badges[0]) - 1];
        assert.ok(
          nodes(previous).some((node) => node.children?.includes("Title")),
          "Published immediately follows the title in the same row",
        );
      }
      assert.equal(
        nodes(tree).some((node) => node.children?.includes("highlighted")),
        false,
      );
    }
    assert.ok(
      labels(news).includes('Remove highlight from "Title"'),
      "the highlighted star remains available",
    );
  }
});

test("missing links deny content actions even in CE mode", () => {
  ceMode = true;
  const noLinks = { ...item([]), _links: undefined };
  assert.deepEqual(labels(NewsRow({ item: noLinks })), []);
  assert.deepEqual(labels(EventRecord({ event: noLinks })), []);
  data = { items: [noLinks] };
  assert.deepEqual(
    labels(ReleaseNoteRow({ note: noLinks, onDelete: noop })),
    [],
  );
  assert.equal(
    nodes(Create()).some((node) => node.type?.name === "ContentForm"),
    false,
  );
  ceMode = false;
});

test("release notes main list includes manageable drafts and public notes without a management step", () => {
  data = {
    ...resource(["GET"]),
    items: [
      { ...item(["GET"]), id: "published", status: "Published" },
      { ...item(["GET"]), id: "hidden-draft", status: "Draft" },
      { ...item(["GET", "PATCH"]), id: "editable-draft", status: "Draft" },
      { ...item(["GET", "DELETE"]), id: "deletable-draft", status: "Draft" },
    ],
  };
  const page = Releases();
  assert.deepEqual(
    nodes(page)
      .filter((node) => node.type === ReleaseNoteRow)
      .map((node) => node.props.note.id),
    ["published", "editable-draft", "deletable-draft"],
  );
  assert.equal(
    nodes(page).some((node) => node.props.href === "/release-notes/manage"),
    false,
  );
});

test("content create buttons are named by type and provided alongside the page title", () => {
  for (const [component, title, label] of [
    [NewsPage, "News", "New News item"],
    [EventsPage, "Cloud Engineering Events", "New Event"],
    [Releases, "Release Notes", "New Release Note"],
  ]) {
    for (const canCreate of [true, false]) {
      data = { ...resource(canCreate ? ["GET", "POST"] : ["GET"]), items: [] };
      topBarActions = undefined;
      const page = nodes(component()).find((node) => node.type === "Page");
      assert.equal(page.props.title, title);
      assert.equal(!!page.props.actions, canCreate);
      if (canCreate)
        assert.equal(
          page.props.actions.children
            .flat(Infinity)
            .filter((child) => typeof child === "string")
            .join("")
            .trim(),
          label,
        );
      assert.equal(
        topBarActions,
        undefined,
        "content create actions no longer use the global top bar",
      );
    }
  }
});

test("release-note creation and direct edit routes use collection/item permissions, not CE mode", () => {
  for (const allow of [["GET"], ["GET", "POST"]]) {
    data = { ...resource(allow), items: [] };
    const page = Releases();
    assert.equal(
      labels(page.props.actions).includes("ReleaseNote-CreateButtonClicked"),
      allow.includes("POST"),
    );
    assert.equal(
      nodes(page).some((node) => node.type?.name === "ManageButton"),
      false,
    );
    assert.equal(
      nodes(Create()).some((node) => node.type?.name === "ContentForm"),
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
