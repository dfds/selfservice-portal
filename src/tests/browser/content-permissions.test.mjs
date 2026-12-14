// Permission behavior through real overview/editor components, queries and HTTP.
// Privileged UI mode must not override permissions advertised by the API.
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
import News from '/src/pages/news/index.jsx';
import Events from '/src/pages/events/index.jsx';
import Releases from '/src/pages/release-notes/index.jsx';
queryClient.setDefaultOptions({queries:{retry:false}});
createRoot(document.getElementById('root')).render(<QueryClientProvider client={queryClient}><BrowserRouter><Routes>
{[['news','News',News],['events','Event',Events],['release-notes','ReleaseNote',Releases]].flatMap(([path,type,List])=>[
<Route key={path} path={'/'+path} element={<List/>}/>,
<Route key={path+'create'} path={'/'+path+'/create'} element={<ContentEditorPage type={type}/>}/>,
<Route key={path+'edit'} path={'/'+path+'/edit/:id'} element={<ContentEditorPage type={type}/>}/>,
])}</Routes></BrowserRouter></QueryClientProvider>);`;
const server = await createServer({
  configFile: false,
  root: process.cwd(),
  resolve: { alias: { "@": resolve("src") } },
  plugins: [
    react(),
    tailwindcss(),
    httpBoundary({ cloudEngineerMode: true }),
    {
      name: "permission-page-fixture",
      enforce: "pre",
      resolveId(id) {
        if (id === "/permissions-entry.jsx") return id;
        if (/\/AppContext(?:\.jsx)?$/.test(id)) return "\0permission-session";
        if (/\/hooks\/Tracking(?:\.js)?$/.test(id))
          return "\0permission-tracking";
      },
      load(id) {
        if (id === "/permissions-entry.jsx") return entry;
        if (id === "\0permission-session")
          return `import {createContext} from 'react'; export default createContext({myUserSettings:{signedUpForEvents:false}});`;
        if (id === "\0permission-tracking")
          return `export const useTracking = () => ({track:()=>{}});`;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!/^\/(news|events|release-notes)/.test(req.url)) return next();
          res.setHeader("content-type", "text/html");
          res.end(
            await server.transformIndexHtml(
              req.url,
              '<div id="root"></div><script type="module" src="/permissions-entry.jsx"></script>',
            ),
          );
        });
      },
    },
  ],
  server: { host: "127.0.0.1", port: 4181, strictPort: true },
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
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(error.message);
  });
  let collectionAllow = ["GET"];
  let itemAllow = ["GET"];
  let missingLinks = false;
  let writes = 0;
  const links = (id, allow) =>
    missingLinks
      ? {}
      : { self: { href: `/api/content${id ? "/" + id : ""}`, allow } };
  const item = (type, status = "Published") => ({
    id: status === "Published" ? type : `${type}-draft`,
    type,
    title: `${status} ${type}`,
    content: "Existing content",
    date: "2099-01-02T09:00:00Z",
    status,
    frontpageSummary: "Summary",
    isHighlighted: false,
    attachments: [],
    createdAt: "2030-01-01T00:00:00Z",
    _links: links(status === "Published" ? type : `${type}-draft`, itemAllow),
  });
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") {
      writes++;
      return route.fulfill({ status: 403, json: { title: "Not permitted" } });
    }
    if (url.pathname === "/api/private-assets")
      return route.fulfill({ json: [] });
    const id = url.pathname.split("/")[3];
    return route.fulfill({
      json: id
        ? item(id)
        : {
            items: [
              item(url.searchParams.get("type")),
              item(url.searchParams.get("type"), "Draft"),
            ],
            _links: links(null, collectionAllow),
          },
    });
  });
  for (const [path, type, label] of [
    ["news", "News", "News content"],
    ["events", "Event", "Event description"],
    ["release-notes", "ReleaseNote", "Release note content"],
  ]) {
    for (const allow of [
      ["GET"],
      ["GET", "PATCH"],
      ["GET", "DELETE"],
      ["GET", "PATCH", "DELETE"],
    ]) {
      itemAllow = allow;
      for (const canCreate of [false, true]) {
        collectionAllow = canCreate ? ["GET", "POST"] : ["GET"];
        await page.goto(`http://127.0.0.1:4181/${path}`);
        await expect(
          page.getByText(`Published ${type}`, { exact: true }),
        ).toBeVisible();
        await expect(page.getByRole("button", { name: /^New / })).toHaveCount(
          canCreate ? 1 : 0,
        );
        await expect(
          page.getByRole("button", {
            name: `Edit "Published ${type}"`,
            exact: true,
          }),
        ).toHaveCount(allow.includes("PATCH") ? 1 : 0);
        await expect(
          page.getByRole("button", {
            name: `Delete "Published ${type}"`,
            exact: true,
          }),
        ).toHaveCount(allow.includes("DELETE") ? 1 : 0);
        await expect(
          page.getByRole("button", {
            name: `Unpublish "Published ${type}"`,
            exact: true,
          }),
        ).toHaveCount(allow.includes("PATCH") ? 1 : 0);
        if (type === "News")
          await expect(
            page.getByRole("button", {
              name: `Highlight "Published ${type}"`,
              exact: true,
            }),
          ).toHaveCount(allow.includes("PATCH") ? 1 : 0);
        await expect(
          page.getByText(`Draft ${type}`, { exact: true }),
        ).toHaveCount(
          allow.includes("PATCH") || allow.includes("DELETE") ? 1 : 0,
        );
      }
    }
    for (const [route, allow, allowed] of [
      ["create", ["GET"], false],
      ["create", ["GET", "PATCH"], false],
      ["create", ["GET", "POST"], true],
      [`edit/${type}`, ["GET"], false],
      [`edit/${type}`, ["GET", "DELETE"], false],
      [`edit/${type}`, ["GET", "PATCH"], true],
    ]) {
      collectionAllow = allow;
      itemAllow = allow;
      await page.goto(`http://127.0.0.1:4181/${path}/${route}`);
      if (allowed) {
        await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
        await expect(
          page.getByRole("textbox", { name: label, exact: true }),
        ).toBeVisible();
      } else {
        await expect(
          page.getByText("Not for you", { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Save", exact: true }),
        ).toHaveCount(0);
        await expect(
          page.getByRole("textbox", { name: label, exact: true }),
        ).toHaveCount(0);
      }
    }
    missingLinks = true;
    for (const route of ["create", `edit/${type}`]) {
      await page.goto(`http://127.0.0.1:4181/${path}/${route}`);
      await expect(
        page.getByText("Not for you", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Save", exact: true }),
      ).toHaveCount(0);
    }
    missingLinks = false;
  }
  expect(writes).toBe(0);
  expect(errors).toEqual([]);
  console.log(
    "PASS: independent collection/item permissions, draft visibility and direct-route denial for News, Event and ReleaseNote, including missing permissions in privileged mode",
  );
} finally {
  await browser?.close();
  await server.close();
}
