// Keep production queries, hooks, serializers and HTTP functions. Stub login,
// pre-auth context and analytics; Playwright intercepts the resulting HTTP requests.
import { readFile } from "node:fs/promises";
import ts from "typescript";

export function httpBoundary({ cloudEngineerMode = false } = {}) {
  return {
    name: "test-auth-boundary",
    enforce: "pre",
    resolveId(id) {
      if (/\/RybbitContext(?:\.tsx)?$/.test(id)) return "\0http-test-analytics";
      if (/\/AuthService(?:\.js)?$/.test(id)) return "\0http-test-auth";
      if (/\/preAppContext(?:\.jsx)?$/.test(id)) return "\0http-test-context";
    },
    async load(id) {
      if (id === "\0http-test-analytics")
        return "export const useRybbit = () => ({trackEvent:()=>{}});";
      if (id === "\0http-test-context")
        return `import {createContext} from 'react'; export default createContext({isCloudEngineerEnabled:${JSON.stringify(
          cloudEngineerMode,
        )}});`;
      if (id !== "\0http-test-auth") return;
      const source = await readFile(
        new URL("../../src/AuthService.js", import.meta.url),
        "utf8",
      );
      const ast = ts.createSourceFile(
        "AuthService.js",
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.JS,
      );
      const transport = ast.statements.filter(
        (node) =>
          ts.isFunctionDeclaration(node) &&
          ["callApi", "callApiMultipart"].includes(node.name?.text),
      );
      if (transport.length !== 2)
        throw new Error("Expected production HTTP transport exports");
      return (
        transport.map((node) => node.getText(ast)).join("\n") +
        `
        export const getSelfServiceAccessToken = async () => 'test-access-token';
        export const getGraphAccessToken = async () => 'test-access-token';`
      );
    },
  };
}
