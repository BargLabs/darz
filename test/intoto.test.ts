// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalize } from "../src/canonical.js";
import { main } from "../src/cli.js";
import { PREDICATE_TYPE, STATEMENT_TYPE, buildStatement, serializeStatement } from "../src/intoto.js";
import type { DarzRecord } from "../src/record.js";
import { RECORD_FORMAT } from "../src/version.js";
import { REPO, fixtureFetch, goodFixture } from "./fixtures/github.js";
import { recordErrors } from "./helpers/schemas.js";

async function run(): Promise<Record<string, Buffer>> {
  const out = mkdtempSync(join(tmpdir(), "darz-intoto-"));
  await main(["--out", out, REPO, "--agent", "coder-agent"], {
    env: { GITHUB_TOKEN: "ghs_intoto_test_token" },
    fetch: fixtureFetch(goodFixture()).fetch,
    stdout: () => {},
    stderr: () => {},
    now: () => new Date("2026-11-20T12:00:00Z"),
  });
  return Object.fromEntries(readdirSync(out).map((f) => [f, readFileSync(join(out, f))]));
}

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

describe("darz-record.intoto.json", () => {
  it("is an in-toto Statement v1 whose predicate is the record, byte for byte", async () => {
    const files = await run();
    const recordBytes = files["darz-record.json"] as Buffer;
    const statementBytes = files["darz-record.intoto.json"] as Buffer;
    const st = JSON.parse(statementBytes.toString("utf8"));
    const record = JSON.parse(recordBytes.toString("utf8"));

    expect(Object.keys(st).sort()).toEqual(["_type", "predicate", "predicateType", "subject"]);
    expect(st._type).toBe("https://in-toto.io/Statement/v1");
    expect(st.predicateType).toBe(`https://barglabs.ai/darz/gate-check/record/v${RECORD_FORMAT.slice("darz-record-".length)}`);
    expect(st.predicateType).toBe("https://barglabs.ai/darz/gate-check/record/v0.3");
    expect(recordErrors(st.predicate)).toEqual([]);
    // Canonicalising the predicate again gives the record's own bytes, so a verifier can tie a
    // signed Statement to darz-record.json and to the digest in darz-record.json.sha256.
    expect(Buffer.from(canonicalize(st.predicate), "utf8").equals(recordBytes)).toBe(true);
    expect(st.subject).toEqual([
      { name: `git+https://github.com/${record.repository}`, digest: { gitCommit: record.commitSha } },
      { name: "darz-record.json", digest: { sha256: sha256(recordBytes) } },
    ]);
    expect((files["darz-record.json.sha256"] as Buffer).toString("utf8")).toBe(
      `${st.subject[1].digest.sha256}  darz-record.json\n`,
    );
    // The Statement is written as RFC 8785 canonical JSON, like the record.
    expect(statementBytes.toString("utf8")).toBe(canonicalize(st));
  });

  it("carries no token", async () => {
    const files = await run();
    expect((files["darz-record.intoto.json"] as Buffer).toString("utf8")).not.toContain("ghs_intoto_test_token");
  });
});

describe("buildStatement", () => {
  const base = async (): Promise<DarzRecord> => JSON.parse(((await run())["darz-record.json"] as Buffer).toString("utf8"));

  it("names the commit on GitHub Enterprise Server and GHE.com by their web hosts", async () => {
    const r = await base();
    const ghes = buildStatement({ ...r, apiUrl: "https://git.example.com/api/v3" }, "a".repeat(64));
    expect(ghes.subject[0]).toEqual({ name: `git+https://git.example.com/${r.repository}`, digest: { gitCommit: r.commitSha } });
    const ghe = buildStatement({ ...r, apiUrl: "https://api.acme.ghe.com" }, "a".repeat(64));
    expect(ghe.subject[0]?.name).toBe(`git+https://acme.ghe.com/${r.repository}`);
  });

  it("leaves the commit subject out when the record has no commit", async () => {
    const r = await base();
    const st = buildStatement({ ...r, commitSha: null }, "b".repeat(64));
    expect(st.subject).toEqual([{ name: "darz-record.json", digest: { sha256: "b".repeat(64) } }]);
  });

  it("leaves the commit subject out when the web host behind the API URL cannot be told", async () => {
    const r = await base();
    const st = buildStatement({ ...r, apiUrl: "https://proxy.example.com/github" }, "c".repeat(64));
    expect(st.subject).toEqual([{ name: "darz-record.json", digest: { sha256: "c".repeat(64) } }]);
  });

  it("keeps the record as the predicate, unchanged, and serialises canonically", async () => {
    const r = await base();
    const st = buildStatement(r, "d".repeat(64));
    expect(st._type).toBe(STATEMENT_TYPE);
    expect(st.predicateType).toBe(PREDICATE_TYPE);
    expect(st.predicate).toBe(r);
    expect(serializeStatement(st).toString("utf8")).toBe(canonicalize(st));
  });
});
