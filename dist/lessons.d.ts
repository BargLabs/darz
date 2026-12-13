/**
 * Lessons: rules a team has learnt, kept as files in the repository and run
 * as deterministic checks. A lesson is one JSON object per file at
 * `.github/darz/lessons/<id>.json`: format 0.1 (schema/lesson-0.1.schema.json),
 * or format 0.2 (schema/lesson-0.2.schema.json), which adds who answers for the
 * lesson and what kind of lesson it is.
 * {@link parseLesson} is the validator Darz runs; it mirrors the schema, and
 * also checks what a schema cannot: that the id is the file name, and that a
 * regex pattern compiles.
 */
export declare const LESSONS_DIR = ".github/darz/lessons";
/** Lessons Darz reads in one run; more makes check 7 unverifiable. */
export declare const MAX_LESSONS = 100;
/** Distinct files (blobs) Darz reads across all lessons in one run. */
export declare const MAX_LESSON_FILE_READS = 3000;
/** A file larger than this is not scanned: the lesson is unverifiable. */
export declare const MAX_FILE_BYTES: number;
/** A line longer than this (in UTF-16 code units) is not scanned: the lesson is unverifiable. */
export declare const MAX_LINE_CHARS = 4096;
export type EvidenceKind = "commit" | "pull_request" | "issue" | "url";
/** The value of "format" that marks a format 0.2 lesson; a file without it is format 0.1. */
export declare const LESSON_FORMAT_02 = "darz-lesson-0.2";
/**
 * model_behaviour: a mistake an agent makes, which a model upgrade can make
 * stale. codebase_invariant: a property of the code that holds whatever
 * writes it.
 */
export type LessonKind = "model_behaviour" | "codebase_invariant";
export declare const LESSON_KINDS: readonly LessonKind[];
export interface Lesson {
    /** Present, and only this value, on a format 0.2 lesson. */
    format?: typeof LESSON_FORMAT_02;
    id: string;
    statement: string;
    /** Format 0.2: one GitHub user or team, as in CODEOWNERS. */
    owner?: string;
    /** Format 0.2. */
    kind?: LessonKind;
    evidence: Array<{
        kind: EvidenceKind;
        ref: string;
    }>;
    check: {
        kind: "forbid" | "require";
        paths: string[];
        pattern: string;
        match: "literal" | "regex";
    };
    retired?: {
        on: string;
        reason: string;
    };
}
/** Compile a lesson's pattern into a per-line test. Throws if a regex does not compile. */
export declare function lineMatcher(check: Lesson["check"]): (line: string) => boolean;
/**
 * Parse and validate one lesson file. `fileName` is the file's name in the
 * lessons directory. Returns the lesson as written, or the first problem
 * found; a lesson is never repaired or partly accepted.
 */
export declare function parseLesson(text: string, fileName: string): {
    lesson: Lesson;
} | {
    problem: string;
};
/** What scanning one file for a lesson found. */
export type ScanResult = {
    state: "scanned";
    lines: number[];
} | {
    state: "too_large";
    why: string;
};
/**
 * The 1-based numbers of the lines that match, or `too_large` when a line is
 * longer than {@link MAX_LINE_CHARS}. Lines end at `\n`; a `\r` before it is
 * not part of the line.
 */
export declare function scanText(text: string, matches: (line: string) => boolean): ScanResult;
