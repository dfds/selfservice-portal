export type ContentType = "News" | "Event" | "ReleaseNote";
export interface ContentAttachment {
  id?: string;
  url: string;
  attachmentType: "Document" | "Recording" | "Image" | "Other";
  description?: string | null;
}
export interface ContentResource {
  _links?: {
    self?: { href: string; allow: string[] };
  };
}

export function allowsContentAction(
  resource: ContentResource | null | undefined,
  method: "POST" | "PATCH" | "DELETE",
): boolean {
  const self = resource?._links?.self;
  return !!self?.href && self.allow?.includes(method) === true;
}

export interface ContentItem extends ContentResource {
  id: string;
  type: ContentType;
  title: string;
  content: string;
  date: string;
  status: "Draft" | "Published";
  frontpageSummary: string | null;
  isHighlighted: boolean;
  attachments: ContentAttachment[];
  createdAt: string;
  createdBy: string;
  modifiedAt: string;
  modifiedBy: string;
}
export interface ContentList extends ContentResource {
  items: ContentItem[];
}

// Keep existing view models at the UI boundary; the API receives canonical fields only.
export function contentPayload(type: ContentType, input: any, create = false) {
  const payload: Record<string, unknown> = {};
  if (create) {
    payload.type = type;
    payload.status =
      type === "ReleaseNote"
        ? input.isActive
          ? "Published"
          : "Draft"
        : "Published";
  }
  for (const field of [
    "title",
    "frontpageSummary",
    "isHighlighted",
    "status",
    "assetIds",
  ]) {
    if (input[field] !== undefined) payload[field] = input[field];
  }
  const content =
    type === "News"
      ? input.body
      : type === "Event"
      ? input.description
      : input.content;
  const date =
    type === "News"
      ? input.dueDate
      : type === "Event"
      ? input.eventDate
      : input.releaseDate;
  if (content !== undefined) payload.content = content;
  if (date !== undefined) payload.date = new Date(date).toISOString();
  if (input.attachments !== undefined) {
    payload.attachments = input.attachments.map((a: any) => ({
      ...(a.id ? { id: a.id } : {}),
      url: a.url,
      attachmentType: a.attachmentType ?? a.type,
      ...(a.description !== undefined ? { description: a.description } : {}),
    }));
  }
  return payload;
}

export function newsView(item: ContentItem, now = new Date()) {
  return {
    ...item,
    body: item.content,
    dueDate: item.date,
    isRelevant:
      item.status === "Published" &&
      item.date.slice(0, 10) >= now.toISOString().slice(0, 10),
  };
}
export function eventView(item: ContentItem) {
  return {
    ...item,
    description: item.content,
    eventDate: item.date,
    attachments: item.attachments.map((a) => ({
      ...a,
      type: a.attachmentType,
    })),
  };
}
export function releaseNoteView(item: ContentItem) {
  return {
    ...item,
    releaseDate: item.date,
    isActive: item.status === "Published",
  };
}
export function relevantNews(items: ContentItem[], now = new Date()) {
  return items
    .map((item) => newsView(item, now))
    .filter((item) => item.isRelevant)
    .sort((a, b) => a.date.localeCompare(b.date));
}
export function frontpageEvents(items: ContentItem[], now = new Date()) {
  const published = items
    .filter((item) => item.status === "Published")
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    upcomingEvents: published
      .filter((item) => new Date(item.date) >= now)
      .slice(0, 5)
      .map(eventView),
    latestHeldEvent:
      published
        .filter((item) => new Date(item.date) < now)
        .map(eventView)
        .at(-1) ?? null,
  };
}
export function contentRoute(item: ContentItem) {
  const paths = { News: "news", Event: "events", ReleaseNote: "release-notes" };
  return `/${paths[item.type]}/v/${item.id}`;
}
