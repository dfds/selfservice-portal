import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const url = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const context = Object.freeze({
  signedUpForEvents: false,
  seenReleaseNoteIds: ["seen"],
  showOnlyMyCapabilities: true,
});
const states = [];
const effects = [];
let cursor = 0;
let submitted;
globalThis.__eventHooks = {
  useState(initial) {
    const slot = cursor++;
    if (!(slot in states)) states[slot] = initial;
    return [
      states[slot],
      (value) => {
        states[slot] = value;
      },
    ];
  },
  useEffect(effect, deps) {
    const slot = cursor++;
    if (!effects[slot] || deps.some((value, i) => value !== effects[slot][i])) {
      effects[slot] = deps;
      effect();
    }
  },
  useContext: () => ({
    myUserSettings: context,
    isCloudEngineerEnabled: false,
  }),
  mutate: (payload, callbacks) => {
    submitted = { payload, callbacks };
  },
};
const react =
  url(`export const { useState, useEffect, useContext } = globalThis.__eventHooks;
  export default { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }), Fragment: 'fragment' };`);
const placeholder = url(
  "export default 'component'; export const SkeletonDemoAction = 'skeleton'; export const CheckCircle = 'check'; export const Plus = 'plus'; export const useNavigate = () => () => {}; export const useEvents = () => ({data:{}}); export const allowsContentAction = () => false; export const InfoAlert = 'alert'; export const TrackedButton = 'button';",
);
const me = url(
  "export const useUpdateUserSettingsInformation = () => ({ mutate: globalThis.__eventHooks.mutate });",
);
const source = await readFile(
  new URL("../../src/pages/events/index.jsx", import.meta.url),
  "utf8",
);
const compiled = ts
  .transpileModule(source, {
    fileName: "index.jsx",
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  })
  .outputText.replace(
    /from ["']([^"']+)["']/g,
    (_, path) =>
      `from "${
        path === "react"
          ? react
          : path.endsWith("queries/me")
          ? me
          : placeholder
      }"`,
  );
const { default: EventsPage } = await import(url(compiled));
function render() {
  cursor = 0;
  return EventsPage();
}
function find(node, predicate) {
  if (!node || typeof node !== "object") return;
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const found = find(child, predicate);
    if (found) return found;
  }
}

test("event signup uses the canonical preference without mutating shared settings and recovers from failed writes", () => {
  render();
  const signup = find(
    render(),
    (node) => node.props.trackName === "SignUpForEvents",
  );
  assert.ok(signup);
  signup.props.onClick();
  assert.deepEqual(submitted.payload, { ...context, signedUpForEvents: true });
  assert.equal(context.signedUpForEvents, false);
  submitted.callbacks.onSuccess();
  const cancel = find(
    render(),
    (node) => node.props.trackName === "CancelSignUpForEvents",
  );
  assert.ok(cancel);
  cancel.props.onClick();
  assert.equal(submitted.payload.signedUpForEvents, false);
  submitted.callbacks.onError(new Error("write failed"));
  assert.ok(
    find(render(), (node) => node.props.trackName === "CancelSignUpForEvents"),
  );
});
