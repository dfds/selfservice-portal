import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const url = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const invalidated = [];
const dependencies = {
  react: url(
    "export const useContext = () => ({ isCloudEngineerEnabled: false });",
  ),
  "@/preAppContext": url("export default {};"),
  "@tanstack/react-query": url(`export const useQuery = config => config;
    export const useMutation = config => config;
    export const useQueryClient = () => globalThis.__settingsQueryClient;`),
  "./query": url("export const ssuRequest = async request => request;"),
  "../query": url("export const ssuRequest = async request => request;"),
  "./capabilities": url(
    "export const normalizeCapabilityFavourite = value => value;",
  ),
};
globalThis.__settingsQueryClient = {
  invalidateQueries: (config) => invalidated.push(config.queryKey),
};
async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const compiled = ts
    .transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    })
    .outputText.replace(
      /from ["']([^"']+)["']/g,
      (_, path) => `from "${dependencies[path]}"`,
    );
  return url(compiled);
}
dependencies["../queryFactory"] = await load(
  "../../src/state/remote/queryFactory.ts",
);
const me = await import(await load("../../src/state/remote/queries/me.ts"));

test("settings read uses the canonical endpoint and a distinct cache key", async () => {
  const query = me.useMyUserSettings();
  assert.deepEqual(query.queryKey, ["me", "settings"]);
  const request = await query.queryFn();
  assert.equal(request.method, "GET");
  assert.deepEqual(request.urlSegments, ["me", "settings"]);
});

test("settings writes preserve other preferences and refresh profile, settings and signup caches", async () => {
  const mutation = me.useUpdateUserSettingsInformation();
  for (const signedUpForEvents of [true, false, true, false]) {
    const payload = {
      signedUpForEvents,
      seenReleaseNoteIds: ["seen"],
      showOnlyMyCapabilities: true,
    };
    const request = await mutation.mutationFn(payload);
    assert.equal(request.method, "POST");
    assert.deepEqual(request.urlSegments, ["me", "settings"]);
    assert.deepEqual(request.payload, payload);
    invalidated.length = 0;
    await mutation.onSuccess();
    assert.deepEqual(invalidated, [["me"], ["eventsignups"]]);
  }
});
