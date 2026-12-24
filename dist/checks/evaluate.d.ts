import { type Ownership as FileOwnership } from "../codeowners.js";
import { type GateSet } from "../gates.js";
import type { ReadResult } from "../github/client.js";
import type { RulesetRolesRead } from "../github/graphql.js";
import type { LessonsRead } from "../github/lessons.js";
import { type MergeCandidates, type PullDetail, type Snapshot } from "../github/snapshot.js";
import type { AppData, InstallationData, OrgMembershipData } from "../github/types.js";
import { type AgentIdentity, type AppIdConflict, type AppSlugShare } from "../identities.js";
import { ReasonList } from "./reasons.js";
import { type CheckRow } from "./types.js";
export interface EvalInput {
    snap: Snapshot;
    identities: AgentIdentity[];
    gates: GateSet;
    /**
     * Check 6's gate set: `gates` without the candidates judged at the head,
     * since check 6 judges candidates at each merge.
     */
    changeGates: GateSet;
    pullDetails: Map<number, PullDetail>;
    /** Each agent pull request's changed candidate files, read at its merge. */
    mergeCandidates: Map<number, MergeCandidates>;
    /** `GET /apps/{slug}` for each app identity's slug, keyed by the slug in lower case. */
    appLookups: Map<string, ReadResult<AppData>>;
    /** App slugs declared with more than one id. */
    appIdConflicts?: AppIdConflict[];
    /** App ids that two different declared slugs resolve to. */
    appSlugsSharingId?: AppSlugShare[];
    /**
     * `GET /orgs/{org}/memberships/{username}` for each admin user agent, keyed by
     * login in lower case, read only when an OrganizationAdmin bypass is in
     * effect on an organisation's repository.
     */
    orgMemberships?: Map<string, ReadResult<OrgMembershipData>>;
    /**
     * `GET /orgs/{org}/installations`, read when an agent app exists and an
     * organisation owns the repository. Undefined when not read.
     */
    orgInstallations?: ReadResult<InstallationData[]>;
    /**
     * Role names of ruleset bypass actors, from the opt-in GraphQL reader.
     * Undefined when the reader did not run; `roles` is null when it ran and
     * its read failed or was incomplete.
     */
    rulesetRoles?: RulesetRolesRead;
    /**
     * Check 7's reads: lesson files from the default branch's head, their
     * approvals, and the files at the commit read. Undefined when not read.
     */
    lessons?: LessonsRead;
    /**
     * Every read GitHub refused for rate limiting in this run, as the record's
     * `reads` names it (`GET /repos/...`, or `POST ...` for GraphQL).
     */
    rateLimited?: ReadonlySet<string>;
}
interface Ownership {
    /** Gate files in the tree, or null when the inventory is incomplete or unknown. */
    gateFiles: string[] | null;
    /**
     * Each gate file's owners under the CODEOWNERS file in use, computed once for
     * checks 1 and 3. Null when there is no CODEOWNERS file or gateFiles is null.
     */
    owners: Map<string, FileOwnership> | null;
    /**
     * Each probe path's owners: paths not in the tree that would change the
     * gate if added (gates.ts, probePaths). Empty when there is no CODEOWNERS
     * file, or the file or the config could not be read.
     */
    probes: Map<string, FileOwnership>;
    codeownersPath: string | null;
    /** No CODEOWNERS file exists in any location GitHub reads: every location was read as absent. */
    noCodeownersFile: boolean;
    ignored: Array<{
        line: number;
        source: string;
        kind: string;
    }>;
    /** Candidates (package.json and the like) read and found to hold no test settings. */
    candidatesWithoutTestSettings: string[];
    unknowns: ReasonList;
    read: string[];
}
export declare function checkGateFilesOwned(input: EvalInput, own: Ownership): CheckRow;
export declare function checkHumanReviewRequired(input: EvalInput): CheckRow;
export declare function checkWriterNotApprover(input: EvalInput, own: Ownership): CheckRow;
export declare function checkAgentsCannotBypass(input: EvalInput): CheckRow;
/**
 * The admin user agents whose organisation membership check 4 needs: the
 * repository belongs to an organisation, the effective rules and the
 * collaborators list were read, and a ruleset that was read names an
 * OrganizationAdmin bypass actor. Logins as the collaborators list spells them.
 */
export declare function orgMembershipLogins(snap: Snapshot, identities: AgentIdentity[]): string[];
/**
 * Whether check 4 could use ruleset role names from GraphQL: the effective
 * rules were read, a ruleset that was read names a repository role as a
 * bypass actor, and an agent identity holds a repository permission in the
 * collaborators list that was read. Otherwise check 4 decides without names,
 * and the opt-in GraphQL read is not sent.
 */
export declare function roleNamesCanMatter(snap: Snapshot, identities: AgentIdentity[]): boolean;
/** At most this many names in check 5's line on the branch response's required checks. */
export declare const MAX_BRANCH_LISTED_CHECKS = 10;
/** A longer name in that line is cut to this many characters and an ellipsis. */
export declare const MAX_BRANCH_LISTED_NAME = 100;
/**
 * Check 5. A required check only fails closed if a named app must report it:
 * an unpinned check can be satisfied by anyone who can post a status or check
 * run with that name, an agent included. Every required check must be pinned,
 * none to an agent app. A source Darz could not read could pin a check or
 * require another one, so with a source unreadable the row cannot pass.
 * A check pinned only to GitHub Actions also needs checks 1-3, in `review`.
 */
export declare function checkRequiredChecks(input: EvalInput, review: readonly CheckRow[]): CheckRow;
/** GitHub's list of a pull request's files stops at 3,000 entries without saying so. */
export declare const PULL_REQUEST_FILES_CAP = 3000;
export declare function checkAgentMerges(input: EvalInput): CheckRow;
/** Each reviewer's latest review that sets a state; COMMENTED and PENDING do not. */
export declare function latestApprovers(reviews: Array<{
    user?: {
        login?: string;
    } | null;
    state?: string;
}>): string[];
/**
 * Every row when the repository read failed. Refused for rate limiting, the
 * repository is not unreadable: the reason says so, and the run exits 2.
 */
export declare function repositoryUnreadableRows(snap: Snapshot): CheckRow[];
export declare function evaluate(input: EvalInput): CheckRow[];
export {};
