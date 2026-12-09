import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const moduleUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
let token = "test-access-token";
let calls = [];
let response;
globalThis.__privateAssetTransport = {
  token: () => token,
  send: (...args) => {
    calls.push(args);
    return response;
  },
};
const dependencies = {
  "@tanstack/react-query":
    "export const useMutation = config => config; export const useQuery = config => config;",
  react: "export const useContext = () => ({ isCloudEngineerEnabled: false });",
  "@/AuthService":
    "export const callApiMultipart = (...args) => globalThis.__privateAssetTransport.send(...args); export const getSelfServiceAccessToken = async () => globalThis.__privateAssetTransport.token();",
  "@/Utils":
    "export const composeSegmentsUrl = segments => segments.join('/');",
  "../query": "export const ssuRequest = async request => request;",
  "@/preAppContext": "export default {};",
};
const source = await readFile(
  new URL("../../src/state/remote/queries/privateAssets.ts", import.meta.url),
  "utf8",
);
const compiled = ts
  .transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  })
  .outputText.replace(
    /from ["']([^"']+)["']/g,
    (_, path) => `from "${moduleUrl(dependencies[path])}"`,
  );
const {
  PrivateAssetOwnerType,
  useOwnerAssets,
  uploadPrivateAsset,
  useUploadPrivateAsset,
} = await import(moduleUrl(compiled));

for (const name of ["EmailCampaign", "News", "Event", "ReleaseNote"]) {
  test(`${name} owner queries use the correct API URL`, async () => {
    assert.equal(PrivateAssetOwnerType[name], name);
    const request = await useOwnerAssets(
      "owner-id",
      PrivateAssetOwnerType[name],
    ).queryFn();
    assert.deepEqual(request.urlSegments, [
      `private-assets?ownerId=owner-id&ownerType=${name}`,
    ]);
  });
  test(`${name} upload sends the real multipart fields, auth mode and cancellation signal`, async () => {
    calls = [];
    const asset = { assetId: "one", ownerId: "owner-id", ownerType: name };
    response = Response.json(asset);
    const signal = new AbortController().signal;
    const file = new File([new Uint8Array([137, 80, 78, 71])], "banner.png", {
      type: "image/png",
    });
    const input = {
      file,
      ownerId: "owner-id",
      ownerType: PrivateAssetOwnerType[name],
      isInline: true,
      signal,
    };
    assert.deepEqual(await useUploadPrivateAsset().mutationFn(input), asset);
    assert.equal(calls.length, 1);
    const [url, accessToken, form, cloudMode, sentSignal] = calls[0];
    assert.equal(url, "private-assets/upload");
    assert.equal(accessToken, token);
    assert.equal(cloudMode, false);
    assert.equal(sentSignal, signal);
    assert.deepEqual([...form.keys()].sort(), [
      "file",
      "isInline",
      "ownerId",
      "ownerType",
    ]);
    assert.equal(form.get("ownerId"), input.ownerId);
    assert.equal(form.get("ownerType"), name);
    assert.equal(form.get("isInline"), "true");
    assert.equal(form.get("file").name, "banner.png");
    assert.deepEqual(
      await form.get("file").arrayBuffer(),
      await file.arrayBuffer(),
    );
  });
}

test("uploads reject missing authentication without sending a request", async () => {
  token = null;
  calls = [];
  try {
    await assert.rejects(uploadPrivateAsset({}, false), /No access token/);
  } finally {
    token = "test-access-token";
  }
  assert.equal(calls.length, 0);
});
test("uploads propagate unsuccessful HTTP responses", async () => {
  response = new Response("Upload rejected", { status: 400 });
  await assert.rejects(
    uploadPrivateAsset(
      {
        file: new File(["data"], "test.png"),
        ownerId: "owner",
        ownerType: PrivateAssetOwnerType.News,
        isInline: true,
      },
      false,
    ),
    (error) =>
      error.message === "Asset upload failed" && error.data === response,
  );
});
