// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { canonicalize } from "./canonical.js";
import type { DarzRecord } from "./record.js";
import { webUrlFor } from "./sarif.js";
import { RECORD_FORMAT } from "./version.js";

/** in-toto Statement layer v1 (https://github.com/in-toto/attestation/blob/main/spec/v1/statement.md). */
export const STATEMENT_TYPE = "https://in-toto.io/Statement/v1";

/**
 * The predicate type names this check (the gate check) and its record format. Each 0.x minor
 * counts as a major, as in-toto's parsing rules ask of a type URI, so darz-record-0.3 is
 * `.../gate-check/record/v0.3`.
 */
export const PREDICATE_TYPE = `https://barglabs.ai/darz/gate-check/record/v${RECORD_FORMAT.replace(/^darz-record-/, "")}`;

export const RECORD_FILE = "darz-record.json";
export const STATEMENT_FILE = "darz-record.intoto.json";

export interface Subject {
  name: string;
  digest: Record<string, string>;
}

export interface Statement {
  _type: typeof STATEMENT_TYPE;
  subject: Subject[];
  predicateType: string;
  predicate: DarzRecord;
}

/**
 * An unsigned in-toto Statement whose predicate is the record, unchanged.
 *
 * Subjects, in this order:
 * - the commit Darz read, by `gitCommit`, named `git+<web URL>/<owner>/<repo>`; left out when the
 *   record has no commit, or when the web URL behind the API URL cannot be told (as in the SARIF);
 * - the record file, by the SHA-256 of its exact bytes, the value darz-record.json.sha256 holds.
 *
 * The gate check signs nothing. A signer wraps this Statement in a DSSE envelope with payload type
 * `application/vnd.in-toto+json`.
 */
export function buildStatement(record: DarzRecord, recordSha256: string): Statement {
  const subject: Subject[] = [];
  const web = webUrlFor(record.apiUrl);
  if (record.commitSha !== null && web !== null) {
    subject.push({ name: `git+${web}/${record.repository}`, digest: { gitCommit: record.commitSha } });
  }
  subject.push({ name: RECORD_FILE, digest: { sha256: recordSha256 } });
  return { _type: STATEMENT_TYPE, subject, predicateType: PREDICATE_TYPE, predicate: record };
}

/** The Statement's exact bytes: RFC 8785 canonical JSON, UTF-8, as the record's. */
export function serializeStatement(statement: Statement): Buffer {
  return Buffer.from(canonicalize(statement), "utf8");
}
