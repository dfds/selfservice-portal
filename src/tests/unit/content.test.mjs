import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contentPayload,
  newsView,
  eventView,
  releaseNoteView,
  relevantNews,
  frontpageEvents,
  contentRoute,
  allowsContentAction,
} from "../../src/state/remote/queries/contentModel.ts";

const item = (overrides = {}) => ({
  id: "one",
  type: "News",
  title: "Title",
  content: "Body",
  date: "2026-06-15T14:00:00Z",
  status: "Published",
  attachments: [],
  ...overrides,
});

test("content action permissions come only from the self link and remain independent", () => {
  for (const allow of [
    ["GET"],
    ["GET", "POST"],
    ["GET", "PATCH"],
    ["GET", "DELETE"],
  ]) {
    const resource = {
      _links: { self: { href: "https://api/content/id", allow } },
    };
    for (const method of ["POST", "PATCH", "DELETE"]) {
      assert.equal(
        allowsContentAction(resource, method),
        allow.includes(method),
      );
    }
  }
  assert.equal(allowsContentAction(undefined, "POST"), false);
  assert.equal(allowsContentAction({}, "PATCH"), false);
  assert.equal(
    allowsContentAction({ _links: { self: { allow: ["DELETE"] } } }, "DELETE"),
    false,
  );
});

test("view models preserve API permission links", () => {
  const resource = item({
    _links: {
      self: { href: "https://api/content/one", allow: ["GET", "DELETE"] },
    },
  });
  for (const view of [newsView, eventView, releaseNoteView]) {
    assert.deepEqual(view(resource)._links, resource._links);
  }
});

test("creates published news using only writable Content fields and an offset-bearing date", () => {
  assert.deepEqual(
    contentPayload(
      "News",
      { title: "Title", body: "Body", dueDate: "2026-06-15", id: "ignored" },
      true,
    ),
    {
      type: "News",
      title: "Title",
      content: "Body",
      date: "2026-06-15T00:00:00.000Z",
      status: "Published",
    },
  );
});
test("release note edits preserve publication and omitted relationships", () => {
  assert.deepEqual(
    contentPayload("ReleaseNote", {
      title: "Title",
      content: "Body",
      releaseDate: "2026-06-15",
      isActive: false,
    }),
    { title: "Title", content: "Body", date: "2026-06-15T00:00:00.000Z" },
  );
  assert.equal(
    contentPayload(
      "ReleaseNote",
      { title: "Title", content: "Body", releaseDate: "2026-06-15" },
      true,
    ).status,
    "Draft",
  );
});
test("event attachments exclude server metadata and category", () => {
  const payload = contentPayload("Event", {
    description: "Body",
    eventDate: "2026-06-15T14:00:00Z",
    type: "Demo",
    attachments: [
      {
        id: "a",
        url: "https://example.com",
        type: "Recording",
        description: "Video",
        createdAt: "ignored",
      },
    ],
  });
  assert.equal(payload.content, "Body");
  assert.equal(payload.type, undefined);
  assert.deepEqual(payload.attachments, [
    {
      id: "a",
      url: "https://example.com",
      attachmentType: "Recording",
      description: "Video",
    },
  ]);
});
test("projects current views without depending on removed API links", () => {
  assert.equal(newsView(item()).body, "Body");
  assert.equal(
    eventView(
      item({ type: "Event", attachments: [{ attachmentType: "Recording" }] }),
    ).attachments[0].type,
    "Recording",
  );
  assert.equal(releaseNoteView(item({ status: "Draft" })).isActive, false);
});
test("news relevance uses UTC calendar date and excludes drafts", () => {
  assert.deepEqual(
    relevantNews(
      [
        item({ id: "today", date: "2026-06-15T00:00:00Z" }),
        item({ id: "expired", date: "2026-06-14T23:00:00Z" }),
        item({ status: "Draft" }),
      ],
      new Date("2026-06-15T23:00:00Z"),
    ).map((n) => n.id),
    ["today"],
  );
});
test("event feed sorts and limits upcoming events and selects latest held published event", () => {
  const items = Array.from({ length: 7 }, (_, i) =>
    item({ id: String(i), type: "Event", date: `2026-06-${16 + i}T14:00:00Z` }),
  ).reverse();
  items.push(
    item({ id: "held", type: "Event", date: "2026-06-14T14:00:00Z" }),
    item({ id: "draft", type: "Event", status: "Draft" }),
  );
  const feed = frontpageEvents(items, new Date("2026-06-15T14:00:00Z"));
  assert.deepEqual(
    feed.upcomingEvents.map((e) => e.id),
    ["0", "1", "2", "3", "4"],
  );
  assert.equal(feed.latestHeldEvent.id, "held");
});
test("highlights route to the appropriate existing view for every content type", () => {
  for (const [type, path] of [
    ["News", "news"],
    ["Event", "events"],
    ["ReleaseNote", "release-notes"],
  ])
    assert.equal(contentRoute(item({ type })), `/${path}/v/one`);
});
