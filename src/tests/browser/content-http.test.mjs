// Real editor, queries, cache invalidation, save/upload hooks and HTTP transport.
// The only module stubs are authentication; backend responses are intercepted over HTTP.
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { httpBoundary } from "./http-boundary.mjs";

const entry = `import React from 'react';
import '/src/index.css';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route} from 'react-router-dom';
import {QueryClientProvider} from '@tanstack/react-query';
import {queryClient} from '/src/state/remote/client.ts';
import ContentEditorPage from '/src/components/ContentEditor/ContentEditorPage.tsx';
queryClient.setDefaultOptions({queries:{retry:false}});
createRoot(document.getElementById('root')).render(<QueryClientProvider client={queryClient}><BrowserRouter><Routes>
{[['news','News'],['events','Event'],['release-notes','ReleaseNote']].flatMap(([path,type])=>[
<Route key={path+'create'} path={'/'+path+'/create'} element={<ContentEditorPage type={type}/>}/>,
<Route key={path+'edit'} path={'/'+path+'/edit/:id'} element={<ContentEditorPage type={type}/>}/>,
<Route key={path+'list'} path={'/'+path} element={<h1>List</h1>}/>])}
</Routes></BrowserRouter></QueryClientProvider>);`;
const server = await createServer({
  configFile: false,
  root: process.cwd(),
  resolve: { alias: { "@": resolve("src") } },
  plugins: [
    react(),
    tailwindcss(),
    httpBoundary(),
    {
      name: "http-editor-entry",
      resolveId: (id) => (id === "/content-http-entry.jsx" ? id : undefined),
      load: (id) => (id === "/content-http-entry.jsx" ? entry : undefined),
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!/^\/(news|events|release-notes)/.test(req.url)) return next();
          res.setHeader("content-type", "text/html");
          res.end(
            await server.transformIndexHtml(
              req.url,
              '<div id="root"></div><script type="module" src="/content-http-entry.jsx"></script>',
            ),
          );
        });
      },
    },
  ],
  server: { host: "127.0.0.1", port: 4180, strictPort: true },
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {}),
  });
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.apiBaseUrl = `${location.origin}/api`;
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const items = new Map();
  const assets = [];
  const requests = [];
  let rejectNextSave = false;
  const links = (id) => ({
    self: {
      href: `/api/content${id ? "/" + id : ""}`,
      allow: ["GET", "POST", "PATCH", "DELETE"],
    },
  });
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  );
  await page.route("**/preview.png", (route) =>
    route.fulfill({ contentType: "image/png", body: png }),
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    expect(request.headers().authorization).toBe("Bearer test-access-token");
    expect(request.headers()["x-selfservice-permissions"]).toBe("1");
    if (url.pathname === "/api/private-assets/upload") {
      expect(method).toBe("POST");
      const form = await new Response(request.postDataBuffer(), {
        headers: { "content-type": request.headers()["content-type"] },
      }).formData();
      expect([...form.keys()].sort()).toEqual([
        "file",
        "isInline",
        "ownerId",
        "ownerType",
      ]);
      const owner = items.get(form.get("ownerId"));
      expect(owner).toBeTruthy();
      expect(form.get("ownerType")).toBe(owner.type);
      expect(form.get("isInline")).toBe("true");
      expect(form.get("file").type).toBe("image/png");
      const asset = {
        assetId: `asset-${assets.length + 1}`,
        ownerId: owner.id,
        ownerType: owner.type,
        url: "/preview.png",
      };
      assets.push(asset);
      return route.fulfill({ json: asset });
    }
    if (url.pathname === "/api/private-assets")
      return route.fulfill({
        json: assets.filter(
          (asset) =>
            asset.ownerId === url.searchParams.get("ownerId") &&
            asset.ownerType === url.searchParams.get("ownerType"),
        ),
      });
    if (
      url.pathname !== "/api/content" &&
      !url.pathname.startsWith("/api/content/")
    ) {
      return route.fulfill({
        status: 404,
        json: { title: "Unknown API route" },
      });
    }
    const id = url.pathname.split("/")[3];
    if (method === "GET")
      return route.fulfill({
        json: id
          ? items.get(id)
          : {
              items: [...items.values()].filter(
                (item) => item.type === url.searchParams.get("type"),
              ),
              _links: links(),
            },
      });
    const payload = request.postDataJSON();
    requests.push({ method, id, payload });
    const creating = method === "POST" && !id;
    if (!creating && method !== "PATCH")
      return route.fulfill({ status: 405, json: { title: "Wrong method" } });
    if (rejectNextSave) {
      rejectNextSave = false;
      return route.fulfill({ status: 422, json: { title: "Rejected save" } });
    }
    const allowed = [
      "title",
      "content",
      "date",
      "status",
      "attachments",
      "frontpageSummary",
      ...(creating ? ["type"] : []),
    ];
    expect(
      Object.keys(payload).filter((key) => !allowed.includes(key)),
    ).toEqual([]);
    expect(payload.title.trim()).not.toBe("");
    expect(payload.status).toMatch(/^(Draft|Published)$/);
    for (const attachment of payload.attachments ?? []) {
      expect(
        Object.keys(attachment).filter(
          (key) => !["id", "url", "type", "description"].includes(key),
        ),
      ).toEqual([]);
      expect(attachment.type).toMatch(/^(Document|Recording|Image|Other)$/);
    }
    const itemId = creating ? `item-${items.size + 1}` : id;
    const item = {
      attachments: [],
      frontpageSummary: null,
      ...items.get(itemId),
      ...payload,
      id: itemId,
      _links: links(itemId),
    };
    // Real responses add read-only metadata; later saves must not echo it back.
    item.attachments = item.attachments.map((attachment, index) => ({
      ...attachment,
      id: attachment.id ?? `attachment-${index + 1}`,
      createdAt: "2030-01-01T00:00:00Z",
    }));
    items.set(itemId, item);
    return route.fulfill({ status: creating ? 201 : 200, json: item });
  });

  for (const [path, type, label] of [
    ["news", "News", "News content"],
    ["events", "Event", "Event description"],
    ["release-notes", "ReleaseNote", "Release note content"],
  ]) {
    await page.goto(`http://127.0.0.1:4180/${path}/create`);
    const title = page.getByLabel("Title", { exact: true });
    const save = page.getByRole("button", { name: "Save", exact: true });
    await title.fill(`${type} initial`);
    await page
      .getByRole("textbox", { name: label, exact: true })
      .fill("Persisted content");
    if (type === "News")
      await page.getByLabel("Front page summary").fill("Summary");
    if (type === "Event") {
      await page
        .getByRole("button", { name: "Add Attachment", exact: true })
        .click();
      await page.getByLabel("Type", { exact: true }).selectOption("Document");
      await page
        .getByLabel("URL", { exact: true })
        .fill("https://example.com/slides");
    }
    const count = items.size;
    await save.click();
    await expect(page).toHaveURL(new RegExp(`/${path}/edit/item-\\d+$`));
    await expect(
      page.getByRole("button", { name: "Close", exact: true }),
    ).toBeVisible();
    expect(items.size).toBe(count + 1);
    const id = page.url().split("/").at(-1);
    expect(items.get(id).status).toBe("Draft");
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: "image.png", mimeType: "image/png", buffer: png });
    await expect(page.locator(".tiptap img")).toBeVisible();
    await expect(save).toBeEnabled();
    await title.fill(`${type} updated`);
    await save.click();
    await expect(
      page.getByRole("button", { name: "Close", exact: true }),
    ).toBeVisible();
    expect(requests.at(-1).method).toBe("PATCH");
    expect(items.get(id).title).toBe(`${type} updated`);
    expect(items.get(id).content).toContain("cid:asset-");
    await page.reload();
    await expect(title).toHaveValue(`${type} updated`);
    await expect(page.locator(".tiptap img")).toBeVisible();
    if (type === "Event")
      await expect(page.getByLabel("Type", { exact: true })).toHaveValue(
        "Document",
      );
    items.get(id).status = "Published";
    await page.reload();
    await title.fill(`${type} rejected`);
    rejectNextSave = true;
    await save.click();
    await expect.poll(() => rejectNextSave).toBe(false);
    await expect(save).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Discard", exact: true }),
    ).toBeVisible();
    expect(items.get(id).title).toBe(`${type} updated`);
    await save.click();
    await expect(
      page.getByRole("button", { name: "Close", exact: true }),
    ).toBeVisible();
    expect(items.get(id).status).toBe("Published");
    expect(items.get(id).title).toBe(`${type} rejected`);
  }
  expect(errors).toEqual([]);
  console.log(
    "PASS: real save/upload hooks and HTTP transport, multipart ownership, attachment contract, persistence across reloads, publication preservation and failed-save retry for all content types",
  );
} finally {
  await browser?.close();
  await server.close();
}
