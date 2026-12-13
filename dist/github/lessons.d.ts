import { type Lesson } from "../lessons.js";
import type { GitHubClient, ReadResult } from "./client.js";
import type { Snapshot } from "./snapshot.js";
import type { PullData, ReviewData } from "./types.js";
/**
 * How the latest change to one lesson file was approved, as read: the newest
 * commit on the default branch that touched the file, the pull requests
 * GitHub associates with that commit, and the reviews of the one chosen.
 */
export interface ApprovalRead {
    commits: ReadResult<Array<{
        sha?: string;
    }>>;
    /** The latest commit that touched the file, when the read gave one. */
    commit: string | null;
    pulls: ReadResult<PullData[]> | null;
    reviews: ReadResult<ReviewData[]> | null;
    /** The merged pull request into the default branch that brought the commit, when exactly one could be chosen. */
    pull: PullData | null;
    /** How the pull request was chosen: none merged into the default branch, one, or several with none singled out. */
    choice: "none" | "one" | "several" | null;
}
export interface LessonFileRead {
    path: string;
    name: string;
    /** The entry's type in the directory listing: file, dir, symlink or submodule. */
    type: string;
    blobEndpoint: string | null;
    /** The file's text, or null when it was not read or is not a file. */
    text: string | null;
    parsed: {
        lesson: Lesson;
    } | {
        problem: string;
    } | null;
    approval: ApprovalRead | null;
}
/** A file a lesson checks, at the commit read. */
export type TargetFile = {
    state: "read";
    text: string;
    endpoint: string;
} | {
    state: "too_large";
    why: string;
    endpoint: string | null;
} | {
    state: "unreadable";
    endpoint: string;
};
export type TargetsRead = {
    state: "tree_unreadable";
    endpoint: string;
} | {
    state: "tree_truncated";
    endpoint: string;
} | {
    state: "over_cap";
    endpoint: string;
    files: number;
} | {
    state: "read";
    endpoint: string;
    paths: string[];
    files: Map<string, TargetFile>;
};
export type LessonsRead = {
    state: "not_read";
} | {
    state: "unreadable";
    endpoint: string;
} | {
    state: "too_many";
    endpoint: string;
    count: number;
} | {
    state: "read";
    endpoint: string;
    head: string;
    ref: string;
    files: LessonFileRead[];
    targets: TargetsRead;
};
/** The lesson a file holds, when it parsed. */
export declare function parsedLesson(f: LessonFileRead): Lesson | null;
/** An active lesson: valid and not retired. Only these have files to read. */
export declare function active(f: LessonFileRead): Lesson | null;
/**
 * Read everything check 7 needs. Lesson files always come from the default
 * branch's head; `ref` is the commit whose files the lessons are run over.
 * Judging approvals needs the agent identities, so it is left to the check.
 */
export declare function readLessons(client: GitHubClient, snap: Snapshot, ref: string | null): Promise<LessonsRead>;
