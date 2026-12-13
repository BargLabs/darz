import { type ApprovalRead, type LessonsRead } from "../github/lessons.js";
import { type AgentIdentity } from "../identities.js";
import { type LessonKind } from "../lessons.js";
import { type CheckRow, type Reason } from "./types.js";
/** Findings listed per lesson, in the record and in SARIF; the count is always given. */
export declare const MAX_FINDINGS_LISTED = 50;
/** Lessons named in one context line; the rest are counted. */
export declare const MAX_LESSONS_NAMED = 10;
export type LessonStatus = "pass" | "fail" | "unverifiable" | "not_in_force";
/**
 * Where a lesson does not hold: a matching line, a file with none, or no file
 * at all (then `path` is the lesson's globs).
 */
export interface Finding {
    path: string;
    line: number | null;
    what: "match" | "no_matching_line" | "no_matching_files";
}
export interface LessonResult {
    id: string | null;
    file: string;
    status: LessonStatus;
    reasons: Reason[];
    approvers: string[];
    approval: {
        commit: string | null;
        pullRequest: number | null;
    } | null;
    findings: Finding[];
    findingCount: number;
    /** The lesson file's format, or null when it did not parse. */
    format: "0.1" | "0.2" | null;
    /** Format 0.2 only; null otherwise. */
    owner: string | null;
    kind: LessonKind | null;
}
type Approval = {
    state: "approved";
    approvers: string[];
} | {
    state: "unapproved";
    why: string;
} | {
    state: "unreadable";
    why: string;
};
/**
 * Was the latest change to a lesson file approved? Only by a person: on the
 * pull request's final head, as that reviewer's latest review that sets a
 * state, by someone who is neither the pull request's author nor an agent
 * identity nor a bot account.
 */
export declare function judgeApproval(a: ApprovalRead | null, identities: readonly AgentIdentity[]): Approval;
export declare function checkLessonsHold(lessons: LessonsRead | undefined, identities: readonly AgentIdentity[], repoEndpoint: string): CheckRow;
export {};
