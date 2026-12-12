// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// The real `gh auth token` resolver bin.ts wires in, run against a fake
// execFile: no test spawns a process.

import { describe, expect, it } from "vitest";
import { GH_TIMEOUT_MS, type ExecFileLike, ghAuthToken } from "../src/gh-token.js";

interface Call {
  file: string;
  args: readonly string[];
  options: Record<string, unknown>;
}

function fake(result: { err?: (Error & { code?: unknown; killed?: boolean; signal?: string | null }) | null; stdout?: string }) {
  const calls: Call[] = [];
  const exec: ExecFileLike = (file, args, options, cb) => {
    calls.push({ file, args, options: options as unknown as Record<string, unknown> });
    queueMicrotask(() => cb(result.err ?? null, result.stdout ?? "", ""));
  };
  return { exec, calls };
}

function failure(message: string, extra: { code?: unknown; killed?: boolean; signal?: string | null }) {
  return Object.assign(new Error(message), extra);
}

describe("ghAuthToken", () => {
  it("runs gh auth token --hostname <host> directly, with no shell and a timeout of at most five seconds", async () => {
    const f = fake({ stdout: "gho_abc\n" });
    expect(await ghAuthToken("ghe.example.com", f.exec)).toBe("gho_abc");
    expect(f.calls).toHaveLength(1);
    const c = f.calls[0] as Call;
    expect(c.file).toBe("gh");
    expect(c.args).toEqual(["auth", "token", "--hostname", "ghe.example.com"]);
    expect(c.options.shell).toBe(false);
    expect(GH_TIMEOUT_MS).toBeLessThanOrEqual(5000);
    expect(c.options.timeout).toBe(GH_TIMEOUT_MS);
  });

  it.each([
    ["gh missing", { err: failure("spawn gh ENOENT", { code: "ENOENT" }) }],
    ["non-zero exit", { err: failure("Command failed", { code: 1 }), stdout: "" }],
    ["timeout", { err: failure("Command failed", { killed: true, signal: "SIGTERM" }), stdout: "gho_partial" }],
    ["empty output", { stdout: "" }],
    ["blank output", { stdout: " \n" }],
    ["more than one line", { stdout: "gho_a\ngho_b\n" }],
  ])("gives no token, silently, when %s", async (_name, result) => {
    expect(await ghAuthToken("github.com", fake(result).exec)).toBeUndefined();
  });

  it("gives no token when execFile throws synchronously", async () => {
    const exec: ExecFileLike = () => {
      throw new Error("EPERM");
    };
    expect(await ghAuthToken("github.com", exec)).toBeUndefined();
  });

  it("refuses a host that is not a plain host name, without running gh", async () => {
    for (const host of ["", "-x", "github.com --foo", "a/b", "github.com;id"]) {
      const f = fake({ stdout: "gho_abc\n" });
      expect(await ghAuthToken(host, f.exec), host).toBeUndefined();
      expect(f.calls).toEqual([]);
    }
  });
});
