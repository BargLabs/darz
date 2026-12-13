import type { CheckRow } from "./checks/types.js";
import { type FetchLike, type RateLimitRetry, type ReadLogEntry } from "./github/client.js";
import { type AgentIdentity } from "./identities.js";
export interface AssessOptions {
    /** `owner/name` */
    repo: string;
    fetch: FetchLike;
    apiUrl?: string;
    token?: string;
    agents?: string[];
    agentApps?: string[];
    gates?: string[];
    merges?: number;
    now?: () => Date;
    /**
     * Read ruleset bypass role names with GitHub's GraphQL API: the one
     * exception to GET only (POST, compiled query documents, never a mutation).
     * Even when asked for, the read is made only if check 4 can use it: a
     * ruleset that was read has a repository-role bypass actor, and an agent
     * identity holds a repository permission.
     */
    graphqlRulesetRoles?: boolean;
    /**
     * The commit whose files check 7 runs lessons over: a full commit SHA. The
     * lessons themselves always come from the default branch's head, and every
     * other check reads the head. Default: the head.
     */
    ref?: string;
}
/** A read as the record lists it: the client's log entry, with the endpoint prefixed by `GET `. */
export type ReadEntry = ReadLogEntry;
export interface Assessment {
    repository: string;
    apiUrl: string;
    repositoryReadable: boolean;
    defaultBranch: string | null;
    commitSha: string | null;
    /** The commit check 7 ran lessons over: `ref` if given, else the default branch's head. */
    ref: string | null;
    codeownersPath: string | null;
    /** Where a SARIF result about a setting is located: .github/CODEOWNERS if it exists, else README.md. */
    settingsLocation: string;
    classicProtection: {
        state: "present" | "absent" | "unreadable" | "not_read";
        basis: "read" | "branch_not_protected" | "admin_token_with_repo_scope" | "not_permitted_or_error" | "not_read";
    };
    readAt: string;
    reads: ReadEntry[];
    identities: AgentIdentity[];
    checks: CheckRow[];
    /** The repository read itself was refused for rate limiting: not an unreadable repository. Not in the record. */
    repositoryRateLimited?: boolean;
    /** How many reads GitHub refused for rate limiting in this run. Not in the record. */
    rateLimitedReads?: number;
    /** When to retry, from the latest refused response's headers. Not in the record. */
    rateLimitRetry?: RateLimitRetry | null;
}
export declare const DEFAULT_MERGES = 50;
export declare function parseRepo(repo: string): {
    owner: string;
    name: string;
} | null;
export declare function assess(o: AssessOptions): Promise<Assessment>;
