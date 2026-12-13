export type CheckStatus = "pass" | "fail" | "unverifiable" | "context";
export declare const CHECK_IDS: readonly ["gate_files_owned", "human_review_required", "writer_not_approver", "agents_cannot_bypass", "required_checks_fail_closed", "agent_merges_touching_gates", "lessons_hold"];
export type CheckId = (typeof CHECK_IDS)[number];
export interface Reason {
    code: string;
    message: string;
    subjects?: string[];
}
export interface CheckRow {
    id: CheckId;
    title: string;
    status: CheckStatus;
    reasons: Reason[];
    /** The endpoints (`GET /path`) and repository files this row read. */
    read: string[];
    /** Notes that are not the check itself. */
    context: string[];
    details?: Record<string, unknown>;
}
export declare const CHECK_TITLES: Record<CheckId, string>;
