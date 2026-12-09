// Real shared editor and Chromium; only application services are replaced.
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";

const services = `import {useQuery,useMutation} from '@tanstack/react-query';
const links = () => ({self:{href:'/content/one',allow:location.search.includes('denied')?[]:['POST','PATCH']}});
export const useEditorResource = ({type,id}) => useQuery({queryKey:['content','editor',type,id??'create'], staleTime:Infinity, queryFn:()=>null, initialData: id ? {id,type,title:'Existing title',content:'Existing body',date:'2030-01-02T09:00:00Z',status:location.search.includes('published')?'Published':'Draft',attachments:[],frontpageSummary:null,_links:links()} : {items:[],_links:links()}});
const mutation = method => useMutation({mutationFn:async input=>{
  await new Promise(resolve=>setTimeout(resolve,100));
  if(window.failNext) {window.failNext=false;throw new Error('Failed save');}
  // Match ContentCreateRequest/ContentUpdateRequest's strict JSON field allowlist.
  const allowed = ['title','content','date','status','isHighlighted','frontpageSummary','attachments',...(method==='POST'?['type']:[])];
  const unknown = Object.keys(input.payload).filter(key=>!allowed.includes(key));
  if(unknown.length) throw new Error('Unknown content fields: '+unknown.join(', '));
  if(!['Draft','Published'].includes(input.payload.status)) throw new Error('Expected explicit publication status');
  window.requests = [...(window.requests??[]),{method,...input}];
  return {id:input.id??'one',attachments:[],frontpageSummary:null,...input.payload,_links:links()};
}});
export const useCreateContent = () => mutation('POST');
export const useUpdateContent = () => mutation('PATCH');`;
const modules = {
  "state/remote/queries/content": services,
  "hooks/useMutationToast": `export const useMutationToast = (mutation, options) => payload => mutation.mutate(payload, {onSuccess:options.onSuccess});`,
  "components/Page": `import React from 'react'; export default function Page({title,children}) { return React.createElement('main', null, React.createElement('h1', null, title), children); }`,
  "components/Nope": `import React from 'react'; export default () => React.createElement('p', null, 'Access denied');`,
  "state/remote/queries/privateAssets": `export const PrivateAssetOwnerType = {News:'News',Event:'Event',ReleaseNote:'ReleaseNote'}; export const useOwnerAssets = () => ({data:[]}); export const useUploadPrivateAsset = () => ({isPending:false});`,
};
const entry = `import React from 'react';
import '/src/index.css';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,useParams} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import ContentEditorPage from '/src/components/ContentEditor/ContentEditorPage.tsx';
import PublicationButton from '/src/components/ContentEditor/ContentPublicationButton.tsx';
function PublicationExample() {
  const {status} = useParams();
  return <div onClick={()=>location.assign('/news')}><PublicationButton item={{id:'one',title:'Item',status,_links:{self:{href:'/content/one',allow:['PATCH']}}}}/></div>;
}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><BrowserRouter><Routes>
{[['news','News'],['events','Event'],['release-notes','ReleaseNote']].flatMap(([path,type])=>[
<Route key={path+'create'} path={'/'+path+'/create'} element={<ContentEditorPage type={type}/>}/>,
<Route key={path+'edit'} path={'/'+path+'/edit/:id'} element={<ContentEditorPage type={type}/>}/>,
<Route key={path+'list'} path={'/'+path} element={<h1>List</h1>}/>])}
<Route path='/release-notes/manage' element={<h1>List</h1>}/>
<Route path='/publication/:status' element={<PublicationExample/>}/>
</Routes></BrowserRouter></QueryClientProvider>);`;
const server = await createServer({
  configFile: false,
  root: process.cwd(),
  resolve: { alias: { "@": resolve("src") } },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "content-page-services",
      enforce: "pre",
      resolveId(id) {
        if (id === "/content-pages-entry.jsx") return id;
        const name = Object.keys(modules).find((key) => id.endsWith(key));
        if (name) return `\0page-service:${name}.jsx`;
      },
      load(id) {
        if (id.startsWith("\0page-service:")) return modules[id.slice(14, -4)];
        if (id === "/content-pages-entry.jsx") return entry;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (/^\/(news|events|release-notes|publication)/.test(req.url)) {
            res.setHeader("Content-Type", "text/html");
            res.end(
              await server.transformIndexHtml(
                req.url,
                '<div id="root"></div><script type="module" src="/content-pages-entry.jsx"></script>',
              ),
            );
          } else next();
        });
      },
    },
  ],
  server: { host: "127.0.0.1", port: 4179, strictPort: true },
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
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(error.message);
  });
  for (const [section, label] of [
    ["news", "News content"],
    ["events", "Event description"],
    ["release-notes", "Release note content"],
  ]) {
    const closePath =
      section === "release-notes" ? "/release-notes/manage" : `/${section}`;
    await page.goto(`http://127.0.0.1:4179/${section}/create`);
    const validationSave = page.getByRole("button", {
      name: "Save",
      exact: true,
    });
    const validationTitle = page.getByLabel("Title", { exact: true });
    const dateInput = page.locator("input[type=date]");
    const initialDate = await dateInput.inputValue();
    if (section === "news")
      await page.getByLabel("Front page summary").fill("Validation summary");
    await expect(validationSave).toBeDisabled();
    await expect(validationSave.locator("..")).toHaveAttribute(
      "title",
      "Enter a title before saving.",
    );
    await validationTitle.fill("   ");
    await expect(validationSave).toBeDisabled();
    await dateInput.fill("");
    await expect(validationSave.locator("..")).toHaveAttribute(
      "title",
      "Enter a title and a date before saving.",
    );
    await validationTitle.fill("Valid title");
    await expect(validationSave).toBeDisabled();
    await expect(validationSave.locator("..")).toHaveAttribute(
      "title",
      "Enter a date before saving.",
    );
    await dateInput.fill(initialDate);
    await expect(validationSave).toBeEnabled();
    if (section === "news") {
      const summary = page.getByLabel("Front page summary");
      await expect(summary).toHaveAttribute("required", "");
      for (const empty of ["", "   "]) {
        await summary.fill(empty);
        await expect(validationSave).toBeDisabled();
        await expect(validationSave.locator("..")).toHaveAttribute(
          "title",
          "Enter a front page summary before saving.",
        );
      }
      await summary.fill("Required summary");
      await expect(validationSave).toBeEnabled();
    }
    for (const mode of ["create", "edit/one"]) {
      await page.goto(`http://127.0.0.1:4179/${section}/${mode}?denied`);
      await expect(page.getByText("Access denied")).toBeVisible();
      await expect(page.locator("form")).toHaveCount(0);
      await page.goto(`http://127.0.0.1:4179/${section}/${mode}`);
      await expect(
        page.getByRole("button", { name: "Close", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByLabel("Status", { exact: true })).toHaveCount(0);
      const title = page.getByLabel("Title", { exact: true });
      if (mode.startsWith("edit"))
        await expect(title).toHaveValue("Existing title");
      await title.fill("Updated title");
      await page
        .getByRole("textbox", { name: label, exact: true })
        .fill("Updated content");
      await expect(
        page.getByRole("button", { name: "Discard", exact: true }),
      ).toBeVisible();
      if (section === "news")
        await page.getByLabel("Front page summary").fill("Summary");
      if (section === "events") {
        await page.getByRole("button", { name: "Add Attachment" }).click();
        await page
          .getByLabel("URL", { exact: true })
          .fill("https://example.com/recording");
      }
      await page.evaluate(() => {
        window.failNext = true;
      });
      const save = page.getByRole("button", { name: "Save", exact: true });
      await save.click();
      await expect(save).toBeEnabled();
      await expect(title).toHaveValue("Updated title");
      await expect(
        page.getByRole("button", { name: "Discard", exact: true }),
      ).toBeVisible();
      await save.click();
      await expect(page).toHaveURL(`http://127.0.0.1:4179/${section}/edit/one`);
      await expect(
        page.getByRole("button", { name: "Close", exact: true }),
      ).toBeVisible();
      let requests = await page.evaluate(() => window.requests);
      expect(requests).toHaveLength(1);
      expect(requests[0].method).toBe(mode === "create" ? "POST" : "PATCH");
      expect(requests[0].payload.status).toBe("Draft");
      if (mode !== "create")
        expect(requests[0].payload).not.toHaveProperty("type");
      expect(requests[0].payload).not.toHaveProperty("assetIds");
      expect(requests[0].payload.content).toContain("Updated content");
      if (section === "events")
        expect(requests[0].payload.attachments[0].attachmentType).toBe(
          "Recording",
        );
      await title.fill("Another saved edit");
      await save.click();
      await expect(
        page.getByRole("button", { name: "Close", exact: true }),
      ).toBeVisible();
      requests = await page.evaluate(() => window.requests);
      expect(requests).toHaveLength(2);
      expect(requests[1].method).toBe("PATCH");
      expect(requests[1].id).toBe("one");
      expect(requests[1].payload.status).toBe("Draft");
      expect(requests[1].payload).not.toHaveProperty("type");
      await title.fill("Unsaved edit");
      await page.getByRole("button", { name: "Discard", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(title).toHaveValue("Unsaved edit");
      await page.getByRole("button", { name: "Discard", exact: true }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Discard", exact: true })
        .click();
      await expect(page).toHaveURL(`http://127.0.0.1:4179${closePath}`);
    }
    await page.goto(`http://127.0.0.1:4179/${section}/edit/one?published`);
    await page
      .getByLabel("Title", {
        exact: true,
      })
      .fill("Published item edit");
    if (section === "news")
      await page.getByLabel("Front page summary").fill("Published summary");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Close", exact: true }),
    ).toBeVisible();
    expect((await page.evaluate(() => window.requests))[0].payload.status).toBe(
      "Published",
    );
    await page.goto(`http://127.0.0.1:4179/${section}/create`);
    await expect(
      page.getByRole("button", { name: "Close", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: `/tmp/selfservice-${section}-editor.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true);
    await page.screenshot({
      path: `/tmp/selfservice-${section}-editor-mobile.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page).toHaveURL(`http://127.0.0.1:4179${closePath}`);
  }
  for (const status of ["Draft", "Published"]) {
    await page.goto(`http://127.0.0.1:4179/publication/${status}`);
    const action = status === "Draft" ? "Publish" : "Unpublish";
    const button = page.getByRole("button", {
      name: `${action} "Item"`,
      exact: true,
    });
    await page.evaluate(() => {
      window.failNext = true;
    });
    await button.click();
    await expect.poll(() => page.evaluate(() => window.failNext)).toBe(false);
    await expect(button).toBeEnabled();
    expect(await page.evaluate(() => window.requests ?? [])).toEqual([]);
    await button.click();
    await expect(button).toBeEnabled();
    await expect
      .poll(() => page.evaluate(() => window.requests))
      .toEqual([
        {
          method: "PATCH",
          id: "one",
          payload: { status: status === "Draft" ? "Published" : "Draft" },
        },
      ]);
    await expect(page).toHaveURL(`http://127.0.0.1:4179/publication/${status}`);
  }
  expect(errors).toEqual([]);
  console.log(
    "PASS: all three editors save new drafts, have no publication controls, update without changing status, retain failed edits, and support Discard/Close",
  );
} finally {
  await browser?.close();
  await server.close();
}
