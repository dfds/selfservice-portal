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
  let cancelledUploads = 0;
  page.on("requestfailed", (request) => {
    if (
      request.url().endsWith("/api/upload") &&
      request.failure()?.errorText.includes("ABORTED")
    )
      cancelledUploads++;
  });
  let holdUploads = false;
  const releaseUploads = [];
  await page.route("**/api/assets", (route) => route.fulfill({ json: assets }));
  await page.route("**/api/upload", async (route) => {
    uploads++;
    if (holdUploads)
      await new Promise((resolve) => releaseUploads.push(resolve));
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
  const imageButton = page.getByRole("button", {
    name: "Add image",
    exact: true,
  });
  await expect(imageButton).toBeDisabled();
  await expect(imageButton.locator("svg")).toBeVisible();
  await expect(imageButton).toHaveText("");
  await expect(
    page.getByText("Save first to add images.", { exact: true }),
  ).toHaveCount(0);
  await imageButton.locator("..").hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "Save the content before adding images",
  );
  await page.goto("http://127.0.0.1:4178/tests/browser/content-editor.html");
  await expect(page.getByRole("textbox", { name: "Content" })).toContainText(
    "Legacy body",
  );
  await expect(imageButton).toBeEnabled();
  await expect(imageButton.locator("svg")).toBeVisible();
  await expect(imageButton).toHaveText("");
  await imageButton.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Add image");
  const file = {
    name: "banner.png",
    mimeType: "image/png",
    buffer: Buffer.from([1, 2, 3, 4]),
  };
  const chooserOpened = page.waitForEvent("filechooser");
  await imageButton.click();
  const chooser = await chooserOpened;
  await chooser.setFiles({
    name: "bad.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(page.getByRole("alert")).toContainText("PNG");
  await expect.poll(() => uploads).toBe(0);
  failure = true;
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(page.getByRole("alert")).toContainText("upload failed");
  await expect(page.locator(".tiptap").getByRole("progressbar")).toHaveCount(0);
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
  holdUploads = true;
  await page
    .locator("input[type=file]")
    .setInputFiles({ ...file, name: "cancel.png" });
  await expect(
    page
      .locator(".tiptap")
      .getByRole("progressbar", { name: "Uploading cancel.png" }),
  ).toBeVisible();
  await expect(imageButton).toBeEnabled();
  await page
    .locator("input[type=file]")
    .setInputFiles({ ...file, name: "keep.png" });
  await expect(page.locator(".tiptap").getByRole("progressbar")).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "Toggle read-only" }),
  ).toBeDisabled();
  await expect(page.getByTestId("saved")).not.toContainText("cancel.png");
  await expect(page.getByTestId("saved")).not.toContainText("keep.png");
  await page
    .getByRole("textbox", { name: "Content", exact: true })
    .press("ArrowRight");
  await page
    .getByRole("textbox", { name: "Content", exact: true })
    .pressSequentially("Before images ");
  await expect(page.locator(".tiptap").getByRole("progressbar")).toHaveCount(2);
  await page.screenshot({
    path: "/tmp/selfservice-image-upload-progress.png",
    fullPage: true,
  });
  await page
    .locator(".tiptap")
    .getByRole("button", { name: "Cancel upload of cancel.png", exact: true })
    .click();
  await expect(page.locator(".tiptap").getByRole("progressbar")).toHaveCount(1);
  await expect.poll(() => cancelledUploads).toBe(1);
  await expect(
    page.getByRole("button", { name: "Toggle read-only" }),
  ).toBeDisabled();
  await expect.poll(() => releaseUploads.length).toBe(2);
  releaseUploads[0]();
  await expect(page.locator(".tiptap img")).toHaveCount(1);
  releaseUploads[1]();
  await expect(page.locator(".tiptap").getByRole("progressbar")).toHaveCount(0);
  await expect(page.locator(".tiptap img")).toHaveCount(2);
  await expect(page.locator('.tiptap img[alt="cancel.png"]')).toHaveCount(0);
  await expect(page.locator('.tiptap img[alt="keep.png"]')).toBeVisible();
  await expect(page.getByTestId("saved")).toContainText("Before images");
  await expect(
    page.getByRole("button", { name: "Toggle read-only" }),
  ).toBeEnabled();
  await expect(
    page.locator(".tiptap").getByRole("button", { name: /^Remove image/ }),
  ).toHaveCount(2);
  const removeKeep = page.getByRole("button", {
    name: 'Remove image "keep.png"',
    exact: true,
  });
  await page.mouse.move(0, 0);
  await expect(removeKeep).toHaveText("");
  await expect(removeKeep.locator("svg")).toHaveCount(1);
  await expect(removeKeep).toHaveCSS("position", "absolute");
  await expect(removeKeep).toHaveCSS("opacity", "0");
  await removeKeep.focus();
  await expect(removeKeep).toHaveCSS("opacity", "1");
  await removeKeep.press("Tab");
  await expect(removeKeep).toHaveCSS("opacity", "0");
  await page.locator('.tiptap img[alt="keep.png"]').locator("..").hover();
  await expect(removeKeep).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Toggle read-only" }).click();
  await expect(
    page.locator(".tiptap").getByRole("button", { name: /^Remove image/ }),
  ).toHaveCount(0);
  await expect(page.locator(".tiptap img").first()).toHaveAttribute(
    "src",
    "/preview.png",
  );
  await expect(page.getByRole("button", { name: "Add image" })).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle read-only" }).click();
  await page.locator('.tiptap img[alt="keep.png"]').locator("..").hover();
  await page
    .getByRole("button", { name: 'Remove image "keep.png"', exact: true })
    .click();
  await expect(page.locator(".tiptap img")).toHaveCount(1);
  await expect(page.getByTestId("saved")).not.toContainText("keep.png");
  await expect(page.getByTestId("saved")).toContainText("Before images");
  await page
    .getByRole("textbox", { name: "Content", exact: true })
    .press("Control+z");
  await expect(page.locator('.tiptap img[alt="keep.png"]')).toBeVisible();
  await page
    .getByRole("textbox", { name: "Content", exact: true })
    .press("Control+Shift+z");
  await expect(page.locator(".tiptap img")).toHaveCount(1);
  const removeBanner = page.getByRole("button", {
    name: 'Remove image "banner.png"',
    exact: true,
  });
  await removeBanner.focus();
  await expect(removeBanner).toHaveCSS("opacity", "1");
  await removeBanner.press("Enter");
  await expect(page.locator(".tiptap img")).toHaveCount(0);
  await expect(page.getByTestId("saved")).not.toContainText("cid:image-one");
  await expect(page.getByTestId("saved")).toContainText("Before images");
  expect(errors).toEqual([]);
  console.log(
    "PASS: upload icon, loading bars, cancellation, mapped insertion, image removal with undo/redo, stable references and read-only guards",
  );
} finally {
  await browser?.close();
  await server.close();
}
