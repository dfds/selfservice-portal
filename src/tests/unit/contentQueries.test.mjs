import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Replace only runtime boundaries; exercise the real hook configuration and payloads.
const url = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const react = url(
  "export const useContext = () => ({ isCloudEngineerEnabled: false });",
);
const query = url(`export const useQuery = config => config;
export const useMutation = config => config;
export const useQueryClient = () => ({ invalidateQueries: config => config });`);
const transport = url("export const ssuRequest = async request => request;");
const context = url("export default {};");
const factory = url(
  "export const createSsuQuery = config => () => config; export const createSsuParamQuery = config => args => ({ ...config, urlSegments: config.urlSegments(args), queryKey: config.queryKey(args) });",
);
const dependencies = {
  react,
  "@tanstack/react-query": query,
  "@/preAppContext": context,
  "../query": transport,
  "../queryFactory": factory,
};
async function load(name) {
  let source = await readFile(
    new URL(`../../src/state/remote/queries/${name}.ts`, import.meta.url),
    "utf8",
  );
  source = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  source = source.replace(
    /from ["']([^"']+)["']/g,
    (_, path) => `from "${dependencies[path]}"`,
  );
  const moduleUrl = url(source);
  dependencies[`./${name}`] = moduleUrl;
  return import(moduleUrl);
}
await load("contentModel");
const content = await load("content");
const news = await load("news");
const events = await load("events");
const notes = await load("releaseNotes");

test("every content list and detail hook targets Content, signup API stays separate", () => {
  for (const config of [
    news.useNews(),
    news.useRelevantNews(),
    news.useNewsItem("id"),
    events.useEvents(),
    events.useEvent("id"),
    events.useFrontpageEvents(),
    notes.useReleaseNotes(),
    notes.useReleaseNotes({ includeDrafts: true }),
    notes.useReleaseNote("id"),
  ])
    assert.match(config.urlSegments[0], /^content/);
  assert.deepEqual(events.useEventSignups().urlSegments, ["events/signups"]);
  assert.deepEqual(notes.useReleaseNotes().urlSegments, [
    "content?type=ReleaseNote&status=Published",
  ]);
});
test("content list projections retain collection and per-item permission links", () => {
  const item = {
    id: "one",
    type: "News",
    status: "Published",
    date: "2026-06-15",
    attachments: [],
    _links: {
      self: { href: "https://api/content/one", allow: ["GET", "DELETE"] },
    },
  };
  const response = {
    items: [item],
    _links: {
      self: { href: "https://api/content?type=News", allow: ["GET", "POST"] },
    },
  };
  for (const query of [
    news.useNews(),
    events.useEvents(),
    notes.useReleaseNotes({ includeDrafts: true }),
  ]) {
    const selected = query.select(response);
    assert.deepEqual(selected._links, response._links);
    assert.deepEqual(selected.items[0]._links, item._links);
  }
});

test("create, edit, delete, highlight and publication use canonical routes, methods and fields", async () => {
  const created = await content.useCreateContent().mutationFn({
    payload: {
      type: "News",
      title: "News",
      content: "Body",
      date: "2026-06-15T00:00:00Z",
      status: "Draft",
    },
  });
  assert.equal(created.method, "POST");
  assert.deepEqual(created.urlSegments, ["content"]);
  assert.equal(created.payload.type, "News");
  const edited = await content.useUpdateContent().mutationFn({
    id: "id",
    payload: { title: "Event", content: "Body", status: "Draft" },
  });
  assert.equal(edited.method, "PATCH");
  assert.deepEqual(edited.urlSegments, ["content", "id"]);
  assert.deepEqual(edited.payload, {
    title: "Event",
    content: "Body",
    status: "Draft",
  });
  const removed = await notes.useDeleteReleaseNote().mutationFn({ id: "id" });
  assert.equal(removed.method, "DELETE");
  assert.deepEqual(removed.urlSegments, ["content", "id"]);
  const highlighted = await news
    .useHighlightNews()
    .mutationFn({ id: "id", isHighlighted: false });
  assert.equal(highlighted.method, "PATCH");
  assert.deepEqual(highlighted.payload, { isHighlighted: false });
  const published = await content
    .useUpdateContent()
    .mutationFn({ id: "id", payload: { status: "Published" } });
  assert.deepEqual(published.payload, { status: "Published" });
});
test("content mutations invalidate all affected feeds but not unrelated data", () => {
  const { predicate } = content.useCreateContent().onSuccess();
  for (const key of [
    "news",
    "events",
    "frontpage-events",
    "releasenotes",
    "content",
  ])
    assert.equal(predicate({ queryKey: [key] }), true);
  assert.equal(predicate({ queryKey: ["me"] }), false);
});
test("global highlight uses its own endpoint", async () => {
  const request = await content.useHighlightedContent().queryFn();
  assert.deepEqual(request.urlSegments, ["content", "highlighted"]);
});
