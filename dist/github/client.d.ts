/**
 * A read-only GitHub REST client.
 *
 * - GET is the only method. Any other method throws before the network is touched.
 * - Only the configured API URL is ever called, including when following Link
 *   headers and redirects. A redirect is followed only to the API URL's own
 *   origin and path, at most {@link MAX_REDIRECTS} times per read.
 * - The token is sent as a header and is never stored in a result, an endpoint or the log.
 * - Every result ends in one of three states, decided by status code and
 *   response fields, never by the wording of an error message. A 401 or 403
 *   that carries `retry-after` or `x-ratelimit-remaining: 0` is a rate limit
 *   (`error`), not a permission answer.
 */
export type ReadState = "read" | "not_permitted" | "error";
/**
 * How a 404 is read:
 * - `content`: the thing should exist on a readable repository; 404 is `error`.
 * - `settings`: a settings endpoint; on a readable repository 404 means the
 *   token may not see it, so 404 is `not_permitted`.
 * - `file`: a probe for a file that may legitimately be absent; 404 is a `read`
 *   with `absent: true`.
 */
export type EndpointKind = "content" | "settings" | "file";
export interface ReadResult<T = unknown> {
    endpoint: string;
    state: ReadState;
    status: number | null;
    data?: T;
    absent?: boolean;
    pages?: number;
    errorKind?: string;
    /**
     * For a list read by `getAll` that stopped at the caller's page cap with
     * more pages left: the items are those read so far, not the whole list.
     */
    capped?: true;
    /** For a list read by `getAll`: the endpoint of each page read, in order. */
    pageEndpoints?: string[];
    /**
     * The scopes a classic OAuth or personal access token carries, from the
     * x-oauth-scopes response header. Absent when the header is (fine-grained
     * and GitHub App tokens send none).
     */
    oauthScopes?: string[];
}
export interface ReadLogEntry {
    endpoint: string;
    state: ReadState;
    status: number | null;
    pages?: number;
    absent?: boolean;
    errorKind?: string;
    /** A GraphQL read whose data came back with errors on some parts; those parts were not used. */
    partial?: true;
}
export interface FetchResponseLike {
    status: number;
    headers: {
        get(name: string): string | null;
    };
    text(): Promise<string>;
}
export type FetchLike = (url: string, init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
}) => Promise<FetchResponseLike>;
export interface GitHubClientOptions {
    fetch: FetchLike;
    apiUrl?: string;
    token?: string;
    userAgent?: string;
    maxPages?: number;
    /** Requests in flight at once (default {@link DEFAULT_CONCURRENCY}). */
    concurrency?: number;
}
export declare const DEFAULT_API_URL = "https://api.github.com";
/**
 * Redirects followed per request. GitHub answers a read of a renamed or
 * transferred repository with one 301 to `/repositories/{id}/...`.
 */
export declare const MAX_REDIRECTS = 3;
/**
 * Requests in flight at once. GitHub's secondary rate limits penalise bursts of
 * concurrent requests, so this stays small; a throttled read is an `error`,
 * which makes a check unverifiable rather than wrong.
 */
export declare const DEFAULT_CONCURRENCY = 4;
/**
 * A response that is a rate limit or a permission answer, decided the same way
 * for every reader: 429, or a 401 or 403 carrying `retry-after` or
 * `x-ratelimit-remaining: 0`, is a rate limit; any other 401 or 403 is
 * `not_permitted`. Null for every other status.
 */
export declare function deniedState(res: FetchResponseLike): {
    state: "not_permitted";
} | {
    state: "error";
    errorKind: "rate_limited";
} | null;
/**
 * When to retry, as the latest response refused for rate limiting gave it: the
 * raw `retry-after` and `x-ratelimit-reset` header values, each only if sent.
 * Not part of any read's log entry, so the record does not change.
 */
export interface RateLimitRetry {
    retryAfter?: string;
    rateLimitReset?: string;
}
export declare class ReadOnlyViolation extends Error {
    constructor(method: string);
}
export declare class GitHubClient {
    #private;
    readonly apiUrl: string;
    constructor(opts: GitHubClientOptions);
    /** Every endpoint read so far, without response bodies. */
    log(): ReadLogEntry[];
    /** The retry headers of the latest read refused for rate limiting, or null when none was. */
    rateLimitRetry(): RateLimitRetry | null;
    /** The one entry point to the network. Throws on any method other than GET. */
    request(method: string, path: string, kind?: EndpointKind): Promise<ReadResult>;
    get<T = unknown>(path: string, kind?: EndpointKind): Promise<ReadResult<T>>;
    /**
     * Read a list to its last page by following `Link: rel="next"`. A failure on
     * any page makes the whole list unread: a first page is not an inventory.
     * `enough`, if given, stops early once the caller has what it asked for.
     * `pageCap`, if given, stops after that many pages even if more are left:
     * the result is `read` with the items so far and `capped: true`, so the
     * caller can say the list may be incomplete.
     * `itemsKey`, if given, names the array in each page's object, for lists
     * GitHub wraps (`{ "total_count": 2, "installations": [...] }`).
     */
    getAll<T = unknown>(path: string, kind?: EndpointKind, enough?: (items: T[]) => boolean, pageCap?: number, itemsKey?: string): Promise<ReadResult<T[]>>;
}
/** Parse the `rel="next"` target out of an RFC 8288 Link header. */
export declare function parseNextLink(header: string | null): string | null;
