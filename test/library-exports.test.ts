// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// Verifies the Worker-compatible library entrypoint exported via package.json "exports":
// - Exports assess, buildRecord, serializeRecord, and types.
// - Never pulls in CLI/Action entrypoints or forbidden Node built-ins (node:fs, node:child_process,
//   node:path, node:url); only Workers nodejs_compat built-ins (node:buffer, node:crypto) appear.
// - Works end-to-end via ESM import with a custom fetch implementation.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { root } from "./helpers/tree.js";

const IMPORT_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/g;
const ALLOWED_NODE_BUILTINS = new Set(["node:buffer", "node:crypto"]);
const FORBIDDEN_FILES = new Set(["dist/bin.js", "dist/cli.js", "dist/action.js", "dist/gh-token.js"]);

function walkBuiltImports(entryAbs: string): { files: string[]; builtins: string[] } {
  const visited = new Set<string>();
  const builtins = new Set<string>();
  const queue = [entryAbs];

  while (queue.length > 0) {
    const file = queue.shift() as string;
    if (visited.has(file)) continue;
    visited.add(file);
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(IMPORT_RE)) {
      const spec = match[1];
      if (!spec) continue;
      if (spec.startsWith("node:")) {
        builtins.add(spec);
      } else if (spec.startsWith(".")) {
        queue.push(resolve(dirname(file), spec));
      } else {
        throw new Error(`unexpected bare import in ${file}: ${spec}`);
      }
    }
  }

  return {
    files: [...visited].map((f) => f.slice(root.length + 1).replace(/\\/g, "/")).sort(),
    builtins: [...builtins].sort(),
  };
}

describe("Worker-compatible library exports", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    exports?: { "."?: { types?: string; import?: string } };
  };

  it("declares package.json exports pointing to built ESM module and TypeScript declarations", () => {
    expect(pkg.exports?.["."]).toEqual({
      types: "./dist/index.d.ts",
      import: "./dist/index.js",
    });
    expect(existsSync(join(root, "dist/index.js"))).toBe(true);
    expect(existsSync(join(root, "dist/index.d.ts"))).toBe(true);
  });

  it("transitively imports no CLI/Action modules and no forbidden Node built-ins", () => {
    const { files, builtins } = walkBuiltImports(join(root, "dist/index.js"));
    expect(files.filter((f) => FORBIDDEN_FILES.has(f))).toEqual([]);
    expect(builtins.filter((b) => !ALLOWED_NODE_BUILTINS.has(b))).toEqual([]);
  });

  it("imports cleanly via ESM and runs assess + buildRecord + serializeRecord with a custom fetch", async () => {
    const mod = (await import(pathToFileURL(join(root, "dist/index.js")).href)) as {
      assess: typeof import("../src/assess.js").assess;
      buildRecord: typeof import("../src/record.js").buildRecord;
      serializeRecord: typeof import("../src/record.js").serializeRecord;
      TOOL_VERSION: string;
    };

    expect(typeof mod.assess).toBe("function");
    expect(typeof mod.buildRecord).toBe("function");
    expect(typeof mod.serializeRecord).toBe("function");
    expect(typeof mod.TOOL_VERSION).toBe("string");

    const fakeFetch = async (input: string | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/repos/octo/demo")) {
        return new Response(
          JSON.stringify({
            full_name: "octo/demo",
            default_branch: "main",
            owner: { login: "octo", type: "Organization" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/repos/octo/demo/branches/main")) {
        return new Response(
          JSON.stringify({ name: "main", protected: false, commit: { sha: "a".repeat(40) } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/rules/branches/main")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/pulls?")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ message: "Not Found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    };

    const assessment = await mod.assess({
      repo: "octo/demo",
      fetch: fakeFetch,
      token: "ghs_test_token",
      merges: 10,
      graphqlRulesetRoles: false,
      now: () => new Date("2026-12-12T00:00:00.000Z"),
    });
    const record = mod.buildRecord(assessment, {
      agents: [],
      agentApps: [],
      gates: [],
      merges: 10,
      graphqlRulesetRoles: false,
    });
    const { bytes, sha256 } = mod.serializeRecord(record);

    expect(record.repository).toBe("octo/demo");
    expect(record.checks.length).toBeGreaterThan(0);
    expect(sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(bytes.byteLength).toBeGreaterThan(0);
  });
});
