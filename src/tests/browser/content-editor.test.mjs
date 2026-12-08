// Run from src/: node tests/browser/content-editor.test.mjs
// Real Chromium and Tiptap; no authenticated backend required.
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  resolve: { alias: { "@": resolve("src") } },
  plugins: [react()],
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
  await page.goto("http://127.0.0.1:4178/tests/browser/content-editor.html");
  const editor = page.getByRole("textbox", { name: "Content" });
  await expect(editor).toContainText("Legacy body");
  await editor.fill("Edited body");
  await expect(page.getByTestId("saved")).toContainText('"type":"doc"');
  await expect(page.getByTestId("saved")).toContainText("Edited body");
  await page.getByRole("button", { name: "Toggle read-only" }).click();
  await expect(editor).toContainText("Edited body");
  await expect(editor).toHaveAttribute("contenteditable", "false");
  expect(errors).toEqual([]);
  console.log("PASS: legacy text, structured editing and read-only rendering");
} finally {
  await browser?.close();
  await server.close();
}
