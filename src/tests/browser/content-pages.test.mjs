// Real shared editor and Chromium; only application services are replaced.
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { chromium, expect } from "@playwright/test";
import { resolve } from "node:path";

const services = `import {useQuery,useMutation} from '@tanstack/react-query';
const links = () => ({self:{href:'/content/one',allow:location.search.includes('denied')?[]:['POST','PATCH']}});
export const useEditorResource = ({type,id}) => useQuery({queryKey:['content','editor',type,id??'create'], staleTime:Infinity, queryFn:()=>null, initialData: id ? {id,type,title:'Existing title',content:'Existing body',date:'2030-01-02T09:00:00Z',status:location.search.includes('published')?'Published':'Draft',attachments:type==='Event'&&location.search.includes('attachments')?[{id:'attachment-one',url:'https://example.com/existing',type:'Recording',description:'Existing recording',createdAt:'2030-01-01T00:00:00Z'}]:[],frontpageSummary:null,_links:links()} : {items:[],_links:links()}});
const mutation = method => useMutation({mutationFn:async input=>{
  await new Promise(resolve=>setTimeout(resolve,100));
  if(window.failNext) {window.failNext=false;throw new Error('Failed save');}
  // Match ContentCreateRequest/ContentUpdateRequest's strict JSON field allowlist.
  const allowed = ['title','content','date','status','isHighlighted','frontpageSummary','attachments',...(method==='POST'?['type']:[])];
  const unknown = Object.keys(input.payload).filter(key=>!allowed.includes(key));
  if(unknown.length) throw new Error('Unknown content fields: '+unknown.join(', '));
  for(const attachment of input.payload.attachments??[]) {
    if(Object.keys(attachment).some(key=>!['id','url','type','description'].includes(key))) throw new Error('Unknown attachment field');
    if(!['Document','Recording','Image','Other'].includes(attachment.type)) throw new Error('Attachment type required');
  }
  if(!['Draft','Published'].includes(input.payload.status)) throw new Error('Expected explicit publication status');
  window.requests = [...(window.requests??[]),{method,...input}];
  return {id:input.id??'one',attachments:[],frontpageSummary:null,...input.payload,_links:links()};
}});
export const useCreateContent = () => mutation('POST');
export const useUpdateContent = () => mutation('PATCH');`;
const modules = {
  "state/remote/queries/content": services,
  "state/remote/queries/releaseNotes": `import {useMutation} from '@tanstack/react-query';
    const resource = () => ({self:{href:'/content',allow:location.search.includes('readonly')?['GET']:['GET','POST','PATCH','DELETE']}});
    export const useReleaseNotes = () => ({isFetched:true,data:{_links:resource(),items:[
      {id:'public',title:'Published release',status:'Published',releaseDate:'2030-01-02T00:00:00Z',_links:resource()},
      {id:'draft',title:'Draft release',status:'Draft',releaseDate:'2030-01-03T00:00:00Z',_links:resource()},
    ]}});
    export const useDeleteReleaseNote = () => useMutation({mutationFn:async input=>{window.deletedRelease=input.id;return {};}});`,
  RybbitContext: `export const useRybbit = () => ({trackEvent:()=>{}});`,
  "components/Tracking": `import React from 'react'; import {Button} from '@/components/ui/button'; export const TrackedButton = ({children,onClick}) => React.createElement(Button,{onClick},children);`,
  "hooks/useMutationToast": `export const useMutationToast = (mutation, options) => payload => mutation.mutate(payload, {onSuccess:options.onSuccess});`,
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
import Releases from '/src/pages/release-notes/index.jsx';
import ManageRedirect from '/src/pages/release-notes/manage.tsx';
import {TopBarActionsProvider,useTopBarActions} from '/src/components/TopBar/TopBarActionsContext.tsx';
function Header() { return <header>{useTopBarActions().actions}</header>; }
function PublicationExample() {
  const {status} = useParams();
  return <div onClick={()=>location.assign('/news')}><PublicationButton item={{id:'one',title:'Item',status,_links:{self:{href:'/content/one',allow:['PATCH']}}}}/></div>;
}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><TopBarActionsProvider><Header/><BrowserRouter><Routes>
{[['news','News'],['events','Event'],['release-notes','ReleaseNote']].flatMap(([path,type])=>[
<Route key={path+'create'} path={'/'+path+'/create'} element={<ContentEditorPage type={type}/>}/>,
<Route key={path+'edit'} path={'/'+path+'/edit/:id'} element={<ContentEditorPage type={type}/>}/>,
<Route key={path+'list'} path={'/'+path} element={path==='release-notes'?<Releases/>:<h1>List</h1>}/>])}
<Route path='/release-notes/manage' element={<ManageRedirect/>}/>
<Route path='/publication/:status' element={<PublicationExample/>}/>
</Routes></BrowserRouter></TopBarActionsProvider></QueryClientProvider>);`;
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
    const closePath = `/${section}`;
    await page.goto(`http://127.0.0.1:4179/${section}/create`);
    const validationSave = page.getByRole("button", {
      name: "Save",
      exact: true,
    });
    const uploadIcon = page.getByRole("button", {
      name: "Add image",
      exact: true,
    });
    await expect(uploadIcon).toBeDisabled();
    await expect(uploadIcon.locator("svg")).toBeVisible();
    await expect(uploadIcon).toHaveText("");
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
        const addAttachment = page.getByRole("button", {
          name: "Add Attachment",
        });
        await addAttachment.click();
        await page
          .getByLabel("URL", { exact: true })
          .fill("https://example.com/recording");
        await addAttachment.click();
        await page
          .getByLabel("URL", { exact: true })
          .nth(1)
          .fill("https://example.com/second");
        expect(
          await addAttachment.evaluate((button) => {
            const lastAttachment = document.getElementById(
              "attachment-description-1",
            );
            return !!(
              lastAttachment.compareDocumentPosition(button) &
              Node.DOCUMENT_POSITION_FOLLOWING
            );
          }),
        ).toBe(true);
        const removeAttachment = page.getByRole("button", {
          name: "Remove attachment 2",
          exact: true,
        });
        await expect(removeAttachment).toHaveText("");
        await expect(removeAttachment.locator("svg")).toHaveCount(1);
        await expect(removeAttachment).toHaveCSS("border-top-width", "0px");
        await expect(removeAttachment).toHaveCSS(
          "background-color",
          "rgba(0, 0, 0, 0)",
        );
        expect(
          await page
            .getByLabel("Type", { exact: true })
            .first()
            .evaluate((select) => {
              const url = document.getElementById("attachment-url-0");
              return !!(
                select.compareDocumentPosition(url) &
                Node.DOCUMENT_POSITION_FOLLOWING
              );
            }),
        ).toBe(true);
        const typeBounds = await page
          .getByLabel("Type", { exact: true })
          .first()
          .boundingBox();
        const urlBounds = await page
          .getByLabel("URL", { exact: true })
          .first()
          .boundingBox();
        expect(typeBounds.width).toBeLessThan(urlBounds.width);
        await removeAttachment.click();
        await expect(page.getByLabel("URL", { exact: true })).toHaveCount(1);
        await expect(page.getByLabel("URL", { exact: true })).toHaveValue(
          "https://example.com/recording",
        );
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
      await expect(uploadIcon).toBeEnabled();
      await expect(uploadIcon.locator("svg")).toBeVisible();
      await expect(uploadIcon).toHaveText("");
      let requests = await page.evaluate(() => window.requests);
      expect(requests).toHaveLength(1);
      expect(requests[0].method).toBe(mode === "create" ? "POST" : "PATCH");
      expect(requests[0].payload.status).toBe("Draft");
      if (mode !== "create")
        expect(requests[0].payload).not.toHaveProperty("type");
      expect(requests[0].payload).not.toHaveProperty("assetIds");
      expect(requests[0].payload.content).toContain("Updated content");
      if (section === "events")
        expect(requests[0].payload.attachments[0].type).toBe("Recording");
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
    if (section === "events") {
      await page.goto("http://127.0.0.1:4179/events/edit/one?attachments");
      await expect(page.getByLabel("Type", { exact: true })).toHaveValue(
        "Recording",
      );
      await page.getByLabel("Type", { exact: true }).selectOption("Document");
      await page
        .getByLabel("URL", { exact: true })
        .fill("https://example.com/updated");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "Close", exact: true }),
      ).toBeVisible();
      expect(
        (await page.evaluate(() => window.requests))[0].payload.attachments,
      ).toEqual([
        {
          id: "attachment-one",
          url: "https://example.com/updated",
          type: "Document",
          description: "Existing recording",
        },
      ]);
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
  await page.goto("http://127.0.0.1:4179/release-notes");
  await expect(
    page.getByRole("button", { name: "Manage content", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Draft release" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: 'Publish "Draft release"', exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: 'Publish "Draft release"', exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => window.requests))
    .toEqual([
      { method: "PATCH", id: "draft", payload: { status: "Published" } },
    ]);
  await expect(page).toHaveURL("http://127.0.0.1:4179/release-notes");
  await page.screenshot({
    path: "/tmp/selfservice-release-notes-overview.png",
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
    path: "/tmp/selfservice-release-notes-overview-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page
    .getByRole("button", { name: 'Edit "Draft release"', exact: true })
    .click();
  await expect(page).toHaveURL(
    "http://127.0.0.1:4179/release-notes/edit/draft",
  );
  await page.goto("http://127.0.0.1:4179/release-notes");
  const createRelease = page.getByRole("button", {
    name: "New Release Note",
    exact: true,
  });
  await expect(page.locator("header").getByRole("button")).toHaveCount(0);
  await expect(
    page
      .getByRole("heading", { name: "Release Notes", exact: true })
      .locator("..")
      .getByRole("button", { name: "New Release Note", exact: true }),
  ).toBeVisible();
  const headingBounds = await page
    .getByRole("heading", { name: "Release Notes", exact: true })
    .boundingBox();
  const createBounds = await createRelease.boundingBox();
  expect(createBounds.x).toBeGreaterThan(headingBounds.x + headingBounds.width);
  expect(
    Math.abs(
      createBounds.y +
        createBounds.height / 2 -
        (headingBounds.y + headingBounds.height / 2),
    ),
  ).toBeLessThan(2);
  await createRelease.click();
  await expect(page).toHaveURL("http://127.0.0.1:4179/release-notes/create");
  await page.goto("http://127.0.0.1:4179/release-notes");
  await page
    .getByRole("button", { name: 'Delete "Draft release"', exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => window.deletedRelease))
    .toBe("draft");
  await page.goto("http://127.0.0.1:4179/release-notes/manage");
  await expect(page).toHaveURL("http://127.0.0.1:4179/release-notes");
  await page.goto("http://127.0.0.1:4179/release-notes?readonly");
  await expect(
    page.getByRole("link", { name: "Published release" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Draft release" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button")).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "PASS: shared editor save flows, required fields, attachment contracts and Release Notes inline management with permissions and legacy redirect",
  );
} finally {
  await browser?.close();
  await server.close();
}
