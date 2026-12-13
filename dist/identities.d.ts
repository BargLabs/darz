import { type Snapshot } from "./github/snapshot.js";
export type IdentitySource = "declared" | "detected";
export type FoundIn = "flag" | "config" | "collaborators" | "ruleset_bypass" | "codeowners" | "merge_authors";
export interface AgentIdentity {
    kind: "user" | "app";
    /** Users only. */
    login?: string;
    /** Apps only: the app slug (its bot account is `<slug>[bot]`). */
    slug?: string;
    /** Apps only, when known: from a ruleset bypass actor or `GET /apps/{slug}`. */
    appId?: number;
    source: IdentitySource;
    foundIn: FoundIn[];
}
/**
 * GitHub Actions' own app. Every workflow's token acts as it, and most
 * repositories pin their required checks to it, so it is a platform identity,
 * not an agent: it is not detected from merge authors, collaborators or
 * CODEOWNERS. A ruleset bypass for it is still detected, since then any
 * workflow can go around the rules, and it can still be declared.
 */
export declare const GITHUB_ACTIONS_SLUG = "github-actions";
export declare const GITHUB_ACTIONS_APP_ID = 15368;
export declare function isGitHubActionsLogin(login: string): boolean;
/**
 * Dependency-update bots: they open pull requests that bump dependencies, and
 * often workflow pins, on a schedule; they are not coding agents. A login on
 * this list is not detected from merge authors, and its merges are not counted
 * in check 6, unless the repository declares it (a flag or .github/darz.json).
 * Detection from collaborators, ruleset bypass actors and CODEOWNERS is
 * unchanged, so check 4 still sees one that can bypass a rule.
 */
export declare const DEPENDENCY_BOT_LOGINS: readonly string[];
export declare function isDependencyBotLogin(login: string): boolean;
/**
 * The agent identity a merged pull request's author counts as in check 6, or
 * undefined: a dependency-update bot counts only when declared.
 */
export declare function agentMergeAuthor(ids: readonly AgentIdentity[], login: string): AgentIdentity | undefined;
export declare function isBotLogin(login: string): boolean;
export declare function identityName(id: AgentIdentity): string;
export declare function appLabel(id: AgentIdentity): string;
export declare class IdentitySet {
    #private;
    add(kind: "user" | "app", name: string | null, appId: number | null, source: IdentitySource, foundIn: FoundIn): void;
    addLogin(login: string, source: IdentitySource, foundIn: FoundIn): void;
    /**
     * Merge app entries that turned out to share an app id. The merged entry
     * keeps the first slug. Two different declared slugs merged this way are
     * recorded: one of them names no app, or a different one.
     */
    mergeByAppId(): void;
    list(): AgentIdentity[];
    /**
     * App slugs declared with more than one id. The identity keeps the first id,
     * so which app is the agent is unknown; the checks report it.
     */
    appIdConflicts(): AppIdConflict[];
    /**
     * App ids that two or more different declared slugs resolve to, after
     * {@link mergeByAppId}. The identity keeps one slug, so a bot login under
     * another may match no identity; the checks report it.
     */
    appSlugsSharingId(): AppSlugShare[];
}
export interface AppIdConflict {
    slug: string;
    ids: number[];
}
export interface AppSlugShare {
    id: number;
    slugs: string[];
}
export interface DeclaredInput {
    agents: readonly string[];
    agentApps: readonly string[];
}
/**
 * Declared identities come from flags and `.github/darz.json`. Detected ones
 * are any account of type `Bot`, or whose login ends in `[bot]`, found in the
 * collaborators list, a ruleset's `Integration` bypass actors, CODEOWNERS
 * entries, or the authors of the merged pull requests read for check 6.
 * github-actions[bot] is not detected from collaborators, CODEOWNERS or merge
 * authors: see GITHUB_ACTIONS_APP_ID. A dependency-update bot is not detected
 * from merge authors: see DEPENDENCY_BOT_LOGINS.
 */
export declare function collectIdentities(snap: Snapshot, flags: DeclaredInput): IdentitySet;
export declare function finaliseIdentities(set: IdentitySet, appIds: Map<string, number>): AgentIdentity[];
/** Does this login (a PR author, a CODEOWNERS user owner without the @, a collaborator) belong to an agent identity? */
export declare function matchLogin(ids: readonly AgentIdentity[], login: string): AgentIdentity | undefined;
