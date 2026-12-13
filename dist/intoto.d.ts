import type { DarzRecord } from "./record.js";
/** in-toto Statement layer v1 (https://github.com/in-toto/attestation/blob/main/spec/v1/statement.md). */
export declare const STATEMENT_TYPE = "https://in-toto.io/Statement/v1";
/**
 * The predicate type names this check (the gate check) and its record format. Each 0.x minor
 * counts as a major, as in-toto's parsing rules ask of a type URI, so darz-record-0.3 is
 * `.../gate-check/record/v0.3`.
 */
export declare const PREDICATE_TYPE: string;
export declare const RECORD_FILE = "darz-record.json";
export declare const STATEMENT_FILE = "darz-record.intoto.json";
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
export declare function buildStatement(record: DarzRecord, recordSha256: string): Statement;
/** The Statement's exact bytes: RFC 8785 canonical JSON, UTF-8, as the record's. */
export declare function serializeStatement(statement: Statement): Buffer;
