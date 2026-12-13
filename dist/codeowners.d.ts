/** GitHub uses the first of these it finds. */
export declare const CODEOWNERS_LOCATIONS: readonly string[];
export declare function selectCodeownersFile(present: Iterable<string>): string | null;
export interface CodeownersRule {
    line: number;
    pattern: string;
    owners: string[];
    /**
     * GitHub reported an error on this line of a shape whose handling is not
     * verified; its owners do not count. Verified shapes are not errored: an
     * Unknown owner line applies with its unflagged owners, and a line with an
     * Invalid owner or Invalid pattern is skipped (no rule at all).
     */
    errored: boolean;
    /**
     * On an errored line, the owners GitHub did not flag by column: if GitHub
     * applies the line with them, they own its paths. Every owner when an error
     * has no column, since then which owner it is about is unknown.
     */
    unflaggedOwners?: string[];
    regex: RegExp;
}
export interface CodeownersFile {
    rules: CodeownersRule[];
    ignoredLines: Array<{
        line: number;
        source: string;
    }>;
}
export interface Ownership {
    owners: string[];
    /** The line of the last matching pattern, or null when nothing matches. */
    line: number | null;
    /**
     * True when the last match is a line GitHub reported as an error, and the
     * path would have an owner under one reading of it: the line applies with
     * its unflagged owners, or it is ignored and an earlier line owns the path.
     * GitHub's handling of such a line is not something Darz can read, so the
     * path is neither owned nor clearly unowned. When both readings leave it
     * with no owner, it is unowned.
     */
    ambiguous: boolean;
}
/**
 * CODEOWNERS patterns follow gitignore syntax with GitHub's documented
 * differences: always relative to the repository root, case sensitive, and a
 * pattern whose last segment has a `*` matches files only, not the contents
 * of directories it names (`docs/*` does not own `docs/a/b.md`).
 */
export declare function codeownersRegex(pattern: string): RegExp;
export declare function codeownersPatternMatches(pattern: string, path: string): boolean;
/** A line GitHub reports in codeowners/errors: a bare line number, or the error's fields. */
export type CodeownersErrorRef = number | {
    line: number;
    column?: number;
    kind?: string;
};
export declare function parseCodeowners(text: string, errors?: readonly CodeownersErrorRef[]): CodeownersFile;
export declare function ownersOf(file: CodeownersFile, path: string): Ownership;
export type OwnerKind = "user" | "team" | "email";
export declare function ownerKind(owner: string): OwnerKind;
