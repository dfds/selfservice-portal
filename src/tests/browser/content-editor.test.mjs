// Run from src/: node tests/browser/content-editor.test.mjs
// Real Chromium + Tiptap. Only the private-assets transport boundary is replaced.
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";

const boundary = `import { useQuery, useMutation } from '@tanstack/react-query';
export const PrivateAssetOwnerType = { News: 'News', Event: 'Event', ReleaseNote: 'ReleaseNote' };
export const useOwnerAssets = (id, type) => useQuery({ queryKey: ['privateAssets',type,id], enabled: !!id, queryFn: () => fetch('/api/assets').then(r => r.json()) });
export const useUploadPrivateAsset = () => useMutation({ mutationFn: async input => {
  const body = new FormData(); body.append('file',input.file); body.append('ownerId',input.ownerId); body.append('ownerType',input.ownerType);
  const response = await fetch('/api/upload', {method:'POST', body, signal: input.signal});
  if (!response.ok) throw new Error('Upload failed'); return response.json();
}});`;
const server = await createServer({
  configFile: false,
  root: process.cwd(),
  resolve: { alias: { "@": resolve("src") } },
  plugins: [
    react(),
    {
      name: "test-assets-transport",
      enforce: "pre",
      resolveId(id) {
        if (id.includes("state/remote/queries/privateAssets"))
          return "\0test-assets";
      },
      load(id) {
        if (id === "\0test-assets") return boundary;
      },
    },
  ],
  server: { host: "127.0.0.1", port: 4178, strictPort: true },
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
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let assets = [];
  let failure = false;
  let uploads = 0;
  await page.route("**/api/assets", (route) => route.fulfill({ json: assets }));
  await page.route("**/api/upload", async (route) => {
    uploads++;
    if (failure) return route.fulfill({ status: 500, body: "Upload failed" });
    assets = [{ assetId: "image-one", url: "/preview.png" }];
    return route.fulfill({ json: assets[0] });
  });
  await page.route("**/preview.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await page.goto(
    "http://127.0.0.1:4178/tests/browser/content-editor.html?unsaved=1",
  );
  await expect(page.getByRole("button", { name: "Add image" })).toBeDisabled();
  await page.goto("http://127.0.0.1:4178/tests/browser/content-editor.html");
  await expect(page.getByRole("textbox", { name: "Content" })).toContainText(
    "Legacy body",
  );
  const file = {
    name: "banner.png",
    mimeType: "image/png",
    buffer: Buffer.from([1, 2, 3, 4]),
  };
  await page.locator("input[type=file]").setInputFiles({
    name: "bad.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(page.getByRole("alert")).toContainText("PNG");
  await expect.poll(() => uploads).toBe(0);
  failure = true;
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(page.getByRole("alert")).toContainText("upload failed");
  failure = false;
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(page.locator(".tiptap img")).toHaveAttribute(
    "src",
    "/preview.png",
  );
  await expect(page.getByTestId("saved")).toContainText("cid:image-one");
  expect(await page.getByTestId("saved").textContent()).not.toContain(
    "/preview.png",
  );
  await page.getByRole("button", { name: "Toggle read-only" }).click();
  await expect(page.locator(".tiptap img")).toHaveAttribute(
    "src",
    "/preview.png",
  );
  await expect(page.getByRole("button", { name: "Add image" })).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "PASS: unsaved guard, legacy text, invalid image, upload failure/retry, stable references, read-only preview",
  );
} finally {
  await browser?.close();
  await server.close();
}
