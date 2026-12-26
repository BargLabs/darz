import type { Snapshot } from "./github/snapshot.js";
export type Tri = true | false | null;
export interface Setting {
    value: Tri;
    /** Why the value is null: reason codes, and for field_missing the field paths. */
    causes: string[];
    missingFields: string[];
    /** Endpoints that contributed. */
    read: string[];
}
type ReviewKey = "approvingReview" | "dismissStale" | "codeOwnerReview" | "lastPushApproval";
/**
 * The context line on each row of checks 1, 2, 3 and 5 decided with classic
 * protection unreadable but reported off by the branch response. A row that ends
 * `unverifiable` does not carry it.
 */
export declare const CLASSIC_OFF_BY_BRANCH_LINE = "Classic branch protection could not be read; GitHub's branch response reports it as off, so this row is decided from the rulesets.";
/** Whether rows that use classic protection's part were decided by the branch response. */
export declare function classicOffByBranchUsed(snap: Snapshot): boolean;
export declare function reviewSetting(snap: Snapshot, key: ReviewKey): Setting;
/**
 * GitHub's ruleset setting "Require an additional approval for unattributed
 * Copilot pull requests": one more approval when Copilot opens a pull request
 * for no person. Information only, since it was not seen to cover other agents.
 * It has no effect in a ruleset that requires no approval, and classic
 * protection has no such setting.
 */
export declare function extraApprovalForCopilot(snap: Snapshot): boolean | "unknown";
export declare function pullRequestRequired(snap: Snapshot): Setting;
/**
 * A required check and the apps it is pinned to. An empty `appIds` means any
 * source may report it: anyone who can post a commit status or check run with
 * that name can satisfy it.
 */
export interface RequiredCheck {
    context: string;
    appIds: number[];
}
export interface StatusChecks {
    contexts: string[];
    checks: RequiredCheck[];
    strict: Tri;
    /** Null when no context was found and some source could not be read. */
    anyRequired: Tri;
    /**
     * True when a source could not be read or lacked a field, so a check could
     * be required, or pinned, by something Darz did not see.
     */
    incomplete: boolean;
    causes: string[];
    missingFields: string[];
    read: string[];
}
export declare function statusChecks(snap: Snapshot): StatusChecks;
export {};
