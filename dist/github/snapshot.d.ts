import { type WorkflowScan } from "../workflows.js";
import { type GateSet } from "../gates.js";
import type { GitHubClient, ReadResult } from "./client.js";
import type { AppData, BranchData, ClassicProtectionData, CodeownersErrorData, CollaboratorData, ContentData, InstallationData, OrgMembershipData, PullData, PullFileData, RepoData, ReviewData, Rule, RulesetData, TreeData } from "./types.js";
/** An agent app, by slug, with its app id when the declaration gives one. */
export interface AppDecl {
    slug: string;
    id?: number;
}
export interface DarzConfig {
    agents: string[];
    agentApps: AppDecl[];
    gates: string[];
}
/**
 * Parse an agent-app declaration from the command line: `slug` or `slug=id`.
 * Null when it is neither, so a typo never becomes a silent declaration.
 */
export declare function parseAppFlag(value: string): AppDecl | null;
export type ConfigState = {
    state: "absent";
    endpoint: string;
} | {
    state: "valid";
    endpoint: string;
    config: DarzConfig;
} | {
    state: "invalid";
    endpoint: string;
    problem: string;
} | {
    state: "unreadable";
    endpoint: string;
} | {
    state: "not_read";
};
export type CodeownersState = {
    state: "found";
    path: string;
    text: string;
    endpoints: string[];
} | {
    state: "none";
    endpoints: string[];
} | {
    state: "unreadable";
    path: string;
    endpoints: string[];
} | {
    state: "not_read";
    endpoints: string[];
};
export interface CandidateResult {
    path: string;
    state: "gate" | "not_gate" | "unreadable";
    endpoint: string;
    why?: string;
}
/** Files that are gate files only if they hold test or coverage settings (gates.ts). */
export type CandidateState = {
    state: "not_read";
}
/** `count` candidate files, `distinct` of them with different blobs. */
 | {
    state: "over_cap";
    count: number;
    distinct: number;
} | {
    state: "read";
    results: CandidateResult[];
};
export interface WorkflowResult extends WorkflowScan {
    path: string;
    endpoint: string;
    /** False when the blob could not be read; then nothing about the workflow is known. */
    fetched: boolean;
}
export type WorkflowsState = {
    state: "not_read";
} | {
    state: "over_cap";
    count: number;
    distinct: number;
}
/** `complete` is false when GitHub truncated the tree, so some workflow files may not be listed. */
 | {
    state: "read";
    results: WorkflowResult[];
    complete: boolean;
};
/** The repository's default workflow token permissions (needs admin to read). */
export type DefaultWorkflowPermissions = {
    state: "not_read";
} | {
    state: "unreadable";
    endpoint: string;
} | {
    state: "read";
    canWrite: boolean;
    endpoint: string;
};
export type ClassicState = {
    state: "present";
    data: ClassicProtectionData;
    endpoint: string;
} | {
    state: "absent";
    endpoint: null;
    why: "branch_not_protected";
} | {
    state: "absent";
    endpoint: string;
    why: "admin_token_with_repo_scope";
} | {
    state: "unreadable";
    endpoint: string;
};
export interface Snapshot {
    owner: string;
    name: string;
    repoEndpoint: string;
    repo: ReadResult<RepoData>;
    repositoryReadable: boolean;
    defaultBranch: string | null;
    branch: ReadResult<BranchData> | null;
    commitSha: string | null;
    branchProtected: boolean | null;
    tree: ReadResult<TreeData> | null;
    config: ConfigState;
    codeowners: CodeownersState;
    codeownersErrors: ReadResult<{
        errors?: CodeownersErrorData[];
    }> | null;
    rules: ReadResult<Rule[]> | null;
    classic: ClassicState | null;
    /**
     * The branch endpoint, when classic protection is unreadable and GitHub's
     * branch response reports it as off (see {@link classicOffByBranch}); else
     * null. Checks 1, 2, 3 and 5 use it; check 4 and the record do not.
     */
    classicOffByBranch: string | null;
    rulesets: Map<number, ReadResult<RulesetData>>;
    collaborators: ReadResult<CollaboratorData[]> | null;
    merges: {
        requested: number;
        pulls: ReadResult<PullData[]> | null;
        merged: PullData[];
        /** The page cap for the pull request list; reaching it with pages left means the set may be incomplete. */
        pageCap: number;
    };
    candidates: CandidateState;
    workflows: WorkflowsState;
    defaultWorkflowPermissions: DefaultWorkflowPermissions;
}
export declare const ep: (path: string) => string;
export declare function decodeContent(data: ContentData | null | undefined): string | null;
export declare function parseConfig(text: string): DarzConfig | string;
export interface ReadOptions {
    owner: string;
    name: string;
    merges: number;
}
/** Read everything the checks need, except what depends on agent identities. */
export declare function readSnapshot(client: GitHubClient, o: ReadOptions): Promise<Snapshot>;
/**
 * GitHub's branch response carries `protection.enabled`, readable without
 * administration: read. It is observed, not documented (false on
 * rulesets-only branches, true with classic protection, also for an App token
 * refused the protection endpoint), so it is weaker than reading the
 * protection itself and counts only when every one of these holds:
 * - the protection endpoint was not read and absence was not proved;
 * - the branch was read, with `protected` exactly true;
 * - `protection.enabled` is exactly the boolean false;
 * - the effective rules were read and are not empty (a protected branch with
 *   no rules must have classic protection, so the answers would contradict).
 * Anything else returns null, and classic protection stays unreadable.
 */
export declare function classicOffByBranch(snap: Snapshot, branchEndpoint: string): string | null;
/** A required check as GitHub's branch response lists it, with the app ids it gives. */
export interface BranchListedCheck {
    context: string;
    /** Positive app ids the response gives for this name. */
    appIds: number[];
    /** True when an entry has no positive app id, or the name is only in `contexts`. */
    anySource: boolean;
}
/**
 * The required checks GitHub's branch response lists under
 * `protection.required_status_checks`, readable without administration: read.
 * Observed, not documented, so it is shown for information only and never
 * decides a row. Returned only when the branch was read, `protected` and
 * `protection.enabled` are exactly true, and at least one entry is well
 * formed (a non-empty string `context` in `checks`, or a non-empty string in
 * `contexts`). Anything else returns null. No new request: this reads
 * `snap.branch`.
 */
export declare function branchListedChecks(snap: Snapshot): {
    endpoint: string;
    checks: BranchListedCheck[];
} | null;
/**
 * Pages of closed pull requests Darz reads past the fewest that could hold N
 * merges (N / 100, rounded up). Each page is one request of 100 closed pull
 * requests; ten more allow for 1,000 closed pull requests that were not merged
 * or were merged earlier and updated since.
 */
export declare const MERGE_EXTRA_PAGES = 10;
export declare function mergePageCap(merges: number): number;
/**
 * Whether the pull requests read so far, newest update first, settle the N most
 * recently merged. Merging sets `updated_at`, so a pull request not yet read was
 * updated, and so merged, no later than the oldest update read. Once that is
 * older than the Nth merge read, no unread pull request can be among the last N.
 */
export declare function mergesSettled(items: readonly PullData[], merges: number): boolean;
/**
 * The errors GitHub reports for the CODEOWNERS file in use, or null when there is
 * no such file or `codeowners/errors` was not read.
 */
export declare function codeownersErrorsInUse(snap: Snapshot): CodeownersErrorData[] | null;
/** The reported errors with a line number, as `parseCodeowners` takes them. */
export declare function errorLines(errors: readonly CodeownersErrorData[]): Array<{
    line: number;
    column?: number;
    kind?: string;
}>;
export interface PullDetail {
    files: ReadResult<PullFileData[]>;
    reviews: ReadResult<ReviewData[]>;
}
export declare function readPullDetail(client: GitHubClient, snap: Snapshot, number: number): Promise<PullDetail>;
export declare function readApp(client: GitHubClient, slug: string): Promise<ReadResult<AppData>>;
/**
 * A candidate file (package.json and the like) an agent pull request changed,
 * and where Darz reads it as it was at the merge:
 * - `merge`: at the merge commit;
 * - `blob`: a removed file, from the blob the pull request removed (the file
 *   list's `sha`);
 * - `parent`: a rename's old name, or a removed file with no blob SHA, at the
 *   merge commit's first parent, the default branch just before the merge.
 */
export interface CandidateChange {
    path: string;
    at: "merge" | "blob" | "parent";
    blob?: string;
    /**
     * A modified package.json whose patch changes only a `"version"` line. It is
     * also read at the merge commit's first parent, to tell whether the top-level
     * version is all that changed.
     */
    versionBump?: true;
}
/**
 * The changed paths check 6 can judge only by reading them: candidate paths
 * that no gate pattern or exact gate path already covers. `gates` must not
 * hold candidates judged at the head.
 */
export declare function candidateChanges(files: readonly PullFileData[], gates: GateSet): CandidateChange[];
export interface CandidateAtMerge {
    path: string;
    /** `version_only`: it held test settings, and only its top-level version changed. */
    state: "gate" | "not_gate" | "unreadable" | "version_only";
    why?: string;
}
/** One agent pull request's candidate files as they were at its merge. */
export type MergeCandidates = {
    state: "over_cap";
} | {
    state: "read";
    results: CandidateAtMerge[];
    endpoints: string[];
};
export interface MergeCandidatePlan {
    number: number;
    mergeSha: unknown;
    changes: CandidateChange[];
}
/**
 * Read each agent pull request's changed candidate files as they were at its
 * merge, within {@link MAX_MERGE_CANDIDATE_READS}. `plans` come newest merge
 * first; once a pull request's reads would pass the cap, it and every later
 * one is `over_cap` and nothing is read for them.
 */
export declare function readCandidatesAtMerges(client: GitHubClient, snap: Snapshot, plans: readonly MergeCandidatePlan[]): Promise<Map<number, MergeCandidates>>;
/**
 * A user's membership of the organisation that owns the repository, for an
 * OrganizationAdmin bypass. GitHub answers 404 both for a user who
 * is not a member and for a membership the token cannot see, so a 404 is
 * `not_permitted`, never proof that the user is not an owner.
 */
export declare function readOrgMembership(client: GitHubClient, org: string, login: string): Promise<ReadResult<OrgMembershipData>>;
/** The repository owner's account type, or null when the response does not say. */
export declare function ownerType(snap: Snapshot): "Organization" | "User" | null;
/**
 * Every GitHub App installation on the organisation, with each one's app id,
 * slug and permissions. GitHub serves it to an organisation owner,
 * or a token with organisation Administration: read; the GitHub Actions
 * workflow token cannot read it. A 404 is `not_permitted`.
 */
export declare function readOrgInstallations(client: GitHubClient, org: string): Promise<ReadResult<InstallationData[]>>;
