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
export declare function reviewSetting(snap: Snapshot, key: ReviewKey): Setting;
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
