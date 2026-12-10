import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const moduleUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const dependencies = {
  "@tanstack/react-query":
    "export const useMutation = config => config; export const useQuery = config => config;",
  react: "export const useContext = () => ({ isCloudEngineerEnabled: false });",
  "@/AuthService":
    "export const callApiMultipart = () => {}; export const getSelfServiceAccessToken = () => {};",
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
const { PrivateAssetOwnerType, useOwnerAssets } = await import(
  moduleUrl(compiled)
);

for (const name of ["EmailCampaign", "News", "Event", "ReleaseNote"]) {
  test(`${name} is a supported private-asset owner and is sent unchanged to the API`, async () => {
    assert.equal(PrivateAssetOwnerType[name], name);
    const request = await useOwnerAssets(
      "owner-id",
      PrivateAssetOwnerType[name],
    ).queryFn();
    assert.deepEqual(request.urlSegments, [
      `private-assets?ownerId=owner-id&ownerType=${name}`,
    ]);
  });
}
