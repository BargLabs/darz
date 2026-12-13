/**
 * The one exception to "GET requests only": an opt-in GraphQL reader.
 *
 * REST names a ruleset's repository-role bypass actor only by an undocumented
 * numeric actor_id. GitHub's GraphQL schema gives the role's name
 * (RepositoryRulesetBypassActor.repositoryRoleName). GraphQL queries travel as
 * POST requests, so this reader is kept apart from the GET-only client:
 * - it is used only when the caller asks for it (--graphql-ruleset-roles);
 * - it sends only query documents compiled into Darz, chosen by name, and
 *   checks at load that none is a mutation or subscription;
 * - it calls only the configured API host's GraphQL endpoint;
 * - the token is a header only, as in the GET client.
 */
import type { FetchLike, ReadLogEntry, ReadResult } from "./client.js";
export declare const GRAPHQL_QUERIES: {
    readonly rulesetBypassRoles: "query DarzRulesetBypassRoles($owner: String!, $name: String!, $after: String) {\n  repository(owner: $owner, name: $name) {\n    rulesets(first: 50, includeParents: true, after: $after) {\n      pageInfo { hasNextPage endCursor }\n      nodes {\n        databaseId\n        bypassActors(first: 100) {\n          pageInfo { hasNextPage }\n          nodes { repositoryRoleDatabaseId repositoryRoleName }\n        }\n      }\n    }\n  }\n}";
};
export type QueryName = keyof typeof GRAPHQL_QUERIES;
/** The GraphQL endpoint for a REST API URL: api.github.com/graphql, or GHES's /api/graphql. */
export declare function graphqlUrl(apiUrl: string): string;
/** An entry of a GraphQL response's `errors`: its type and where in the data it happened. */
export interface GraphQLError {
    type: string | null;
    path: Array<string | number> | null;
}
/** A GraphQL read. When `state` is `read`, `errors` lists errors on parts of the data, if any. */
export interface GraphQLResult extends ReadResult {
    errors?: GraphQLError[];
}
/** The state a set of GraphQL errors gives a read whose data is unusable. */
export declare function errorsState(errors: GraphQLError[]): Pick<ReadResult, "state" | "errorKind">;
export interface GraphQLReaderOptions {
    fetch: FetchLike;
    apiUrl?: string;
    token?: string;
    userAgent?: string;
}
/**
 * What a paged query's caller makes of one page: the cursor of the next page
 * (null after the last), or the state the whole read takes if the page is not
 * usable. `partial` marks a page whose data had errors on some parts.
 */
export type PageStep = {
    next: string | null;
    partial?: boolean;
} | Pick<ReadResult, "state" | "errorKind">;
export declare const MAX_GRAPHQL_PAGES = 100;
export declare class GraphQLReader {
    #private;
    constructor(o: GraphQLReaderOptions);
    log(): ReadLogEntry[];
    /** The endpoint as the record names it: the path actually posted to, and the query's name. */
    endpoint(name: QueryName): string;
    /** One compiled query, logged as one read; `partial` when its data came with errors. */
    query(name: QueryName, variables: Record<string, string | null>): Promise<GraphQLResult>;
    /**
     * A compiled query whose results run over pages, read to the last page and
     * logged as one read with a page count. `step` reads each page; the read
     * stops at the first page that is not usable.
     */
    queryPages(name: QueryName, variables: Record<string, string | null>, cursor: string, step: (page: GraphQLResult) => PageStep): Promise<ReadResult>;
}
/** Role names per ruleset: ruleset id -> (role id -> role name), or null where a ruleset's list was not fully read. */
export type RulesetRoles = Map<number, Map<number, string> | null>;
/** The GraphQL read of ruleset role names, as check 4 uses it. */
export interface RulesetRolesRead {
    /** The read as the record names it, for the check row's read list. */
    endpoint: string;
    /** Null when the read failed or was incomplete. */
    roles: RulesetRoles | null;
}
/**
 * Every ruleset's repository-role bypass actors, with role names, following
 * rulesets to the last page. `roles` is null when any page is not usable: a
 * partial list is not an inventory. A ruleset whose bypass actors run past one
 * page, or that a GraphQL error points into, maps to null; other rulesets on
 * the same page are still used. An error that points at no single ruleset
 * makes the whole read unusable.
 */
export declare function readRulesetRoles(reader: GraphQLReader, owner: string, name: string): Promise<RulesetRolesRead>;
