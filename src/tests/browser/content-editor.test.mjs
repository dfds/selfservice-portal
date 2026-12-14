// Run from src/: node tests/browser/content-editor.test.mjs
// Real Chromium + Tiptap. Production upload hooks and transport; only authentication is stubbed.
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";
import { httpBoundary } from "./http-boundary.mjs";

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  resolve: { alias: { "@": resolve("src") } },
  plugins: [react(), httpBoundary()],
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
  await page.addInitScript(() => {
    window.apiBaseUrl = `${location.origin}/api`;
  });
  const editor = page.getByRole("textbox", { name: "Content", exact: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let assets = [];
  let failure = false;
  let uploads = 0;
  let cancelledUploads = 0;
  page.on("requestfailed", (request) => {
    if (
      request.url().endsWith("/api/private-assets/upload") &&
      request.failure()?.errorText.includes("ABORTED")
    )
      cancelledUploads++;
  });
  let holdUploads = false;
  const releaseUploads = [];
  await page.route("**/api/private-assets?**", (route) =>
    route.fulfill({ json: assets }),
  );
  await page.route("**/api/private-assets/upload", async (route) => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    expect(request.headers().authorization).toBe("Bearer test-access-token");
    expect(request.headers()["x-selfservice-permissions"]).toBe("1");
    const form = await new Response(request.postDataBuffer(), {
      headers: { "content-type": request.headers()["content-type"] },
    }).formData();
    expect([...form.keys()].sort()).toEqual([
      "file",
      "isInline",
      "ownerId",
      "ownerType",
    ]);
    expect(form.get("ownerId")).toBe("owner-id");
    expect(form.get("ownerType")).toBe("News");
    expect(form.get("isInline")).toBe("true");
    expect(form.get("file").type).toBe("image/png");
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
  await page.goto("http://127.0.0.1:4178/tests/browser/content-editor.html");
  await expect(page.getByRole("textbox", { name: "Content" })).toContainText(
    "Legacy body",
  );
  await expect(imageButton).toBeEnabled();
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
  await expect(editor.getByRole("progressbar")).toHaveCount(0);
  failure = false;
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(editor.getByRole("img")).toHaveAttribute("src", "/preview.png");
  await expect(page.getByTestId("saved")).toContainText("cid:image-one");
  expect(await page.getByTestId("saved").textContent()).not.toContain(
    "/preview.png",
  );
  holdUploads = true;
  await page
    .locator("input[type=file]")
    .setInputFiles({ ...file, name: "cancel.png" });
  await expect(
    editor.getByRole("progressbar", { name: "Uploading cancel.png" }),
  ).toBeVisible();
  await expect(imageButton).toBeEnabled();
  await page
    .locator("input[type=file]")
    .setInputFiles({ ...file, name: "keep.png" });
  await expect(editor.getByRole("progressbar")).toHaveCount(2);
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
  await expect(editor.getByRole("progressbar")).toHaveCount(2);
  await editor
    .getByRole("button", { name: "Cancel upload of cancel.png", exact: true })
    .click();
  await expect(editor.getByRole("progressbar")).toHaveCount(1);
  await expect.poll(() => cancelledUploads).toBe(1);
  await expect(
    page.getByRole("button", { name: "Toggle read-only" }),
  ).toBeDisabled();
  await expect.poll(() => releaseUploads.length).toBe(2);
  releaseUploads[0]();
  await expect(editor.getByRole("img")).toHaveCount(1);
  releaseUploads[1]();
  await expect(editor.getByRole("progressbar")).toHaveCount(0);
  await expect(editor.getByRole("img")).toHaveCount(2);
  await expect(
    editor.getByRole("img", { name: "cancel.png", exact: true }),
  ).toHaveCount(0);
  await expect(
    editor.getByRole("img", { name: "keep.png", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("saved")).toContainText("Before images");
  await expect(
    page.getByRole("button", { name: "Toggle read-only" }),
  ).toBeEnabled();
  await expect(
    editor.getByRole("button", { name: /^Remove image/ }),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "Toggle read-only" }).click();
  await expect(
    editor.getByRole("button", { name: /^Remove image/ }),
  ).toHaveCount(0);
  await expect(editor.getByRole("img").first()).toHaveAttribute(
    "src",
    "/preview.png",
  );
  await expect(page.getByRole("button", { name: "Add image" })).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle read-only" }).click();
  await editor.getByRole("img", { name: "keep.png", exact: true }).hover();
  await page
    .getByRole("button", { name: 'Remove image "keep.png"', exact: true })
    .click();
  await expect(editor.getByRole("img")).toHaveCount(1);
  await expect(page.getByTestId("saved")).not.toContainText("keep.png");
  await expect(page.getByTestId("saved")).toContainText("Before images");
  await page
    .getByRole("textbox", { name: "Content", exact: true })
    .press("Control+z");
  await expect(
    editor.getByRole("img", { name: "keep.png", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Content", exact: true })
    .press("Control+Shift+z");
  await expect(editor.getByRole("img")).toHaveCount(1);
  const removeBanner = page.getByRole("button", {
    name: 'Remove image "banner.png"',
    exact: true,
  });
  await removeBanner.focus();
  await removeBanner.press("Enter");
  await expect(editor.getByRole("img")).toHaveCount(0);
  await expect(page.getByTestId("saved")).not.toContainText("cid:image-one");
  await expect(page.getByTestId("saved")).toContainText("Before images");
  // Persisted simple tags retain the original palette in both editor modes.
  await page.goto(
    "http://127.0.0.1:4178/tests/browser/content-editor.html?tags=1",
  );
  const tagColours = {
    blue: "rgb(62, 105, 234)",
    green: "rgb(158, 229, 91)",
    orange: "rgb(237, 136, 0)",
    red: "rgb(221, 104, 104)",
    yellow: "rgb(237, 216, 83)",
  };
  for (const readOnly of [false, true]) {
    if (readOnly)
      await page.getByRole("button", { name: "Toggle read-only" }).click();
    for (const [colour, rgb] of Object.entries(tagColours)) {
      const tag = editor.locator(`.simple-tag.${colour}`);
      await expect(tag).toHaveText(colour);
      await expect(tag).toHaveCSS("background-color", rgb);
      await expect(tag).toHaveCSS("border-top-color", rgb);
    }
  }
  await page.getByRole("button", { name: "Toggle read-only" }).click();
  await page.getByRole("button", { name: "Format text as simple tag" }).click();
  for (const [colour, rgb] of Object.entries(tagColours)) {
    await expect(
      page
        .getByRole("menuitem", { name: `Colour ${colour}`, exact: true })
        .locator(".simple-tag"),
    ).toHaveCSS("background-color", rgb);
  }
  // Choosing the active colour again ends tag formatting at the cursor.
  await page.keyboard.press("Escape");
  await editor.click();
  await editor.press("Control+End");
  await page.getByRole("button", { name: "Format text as simple tag" }).click();
  const yellowOption = page.getByRole("menuitem", {
    name: "Colour yellow",
    exact: true,
  });
  await expect(yellowOption).toHaveAttribute("aria-pressed", "true");
  await yellowOption.click();
  await editor.pressSequentially(" normal text");
  await expect(editor).toContainText("yellow normal text");
  await expect(editor.locator(".simple-tag.yellow")).toHaveText("yellow");
  const savedContent = JSON.parse(
    await page.getByTestId("saved").textContent(),
  );
  const lastText = savedContent.content[0].content.at(-1);
  expect(lastText.text).toBe(" normal text");
  expect(lastText.marks ?? []).toEqual([]);
  await page.getByRole("button", { name: "Format text as simple tag" }).click();
  await expect(yellowOption).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
  console.log(
    "PASS: upload icon, loading bars, cancellation, mapped insertion, image removal with undo/redo, stable references, read-only guards and simple-tag colours",
  );
} finally {
  await browser?.close();
  await server.close();
}
