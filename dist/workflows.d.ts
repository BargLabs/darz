/** At most this many distinct workflow blobs are read in one run. */
export declare const MAX_WORKFLOW_READS = 500;
/** Checks-write grant of a workflow. */
export type ChecksWrite = "granted" | "none" | "default" | "unknown";
export interface WorkflowScan {
    /** Triggered by `pull_request` or `pull_request_target`; null when `on:` is a shape this reader does not handle. */
    pullRequest: boolean | null;
    checksWrite: ChecksWrite;
}
export declare function scanWorkflow(text: string): WorkflowScan;
