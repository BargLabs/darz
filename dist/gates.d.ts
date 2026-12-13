/**
 * The files that judge an agent's work: CI and actions, test configuration,
 * coverage configuration, Darz lessons, and Claude Approvals' policy, classifier and
 * review-instruction files. The CODEOWNERS file in use is added by the caller, as is
 * Darz's own configuration file.
 */
export declare const DEFAULT_GATE_PATTERNS: readonly string[];
export declare const DARZ_CONFIG_PATH = ".github/darz.json";
/** An anchored path glob: the whole path must match. */
export declare function globMatches(glob: string, path: string): boolean;
export interface GateSet {
    patterns: string[];
    /** Exact paths that are always gate files: the CODEOWNERS file in use and the Darz config. */
    exact: string[];
}
/**
 * Files that are gate files only when they hold test or coverage settings.
 * Counting every package.json would make every dependency bump a gate change;
 * Darz reads each candidate and counts it only if it configures tests.
 */
export declare const CANDIDATE_GATE_PATTERNS: readonly string[];
/**
 * Darz reads at most this many distinct candidate files (one GET each); more
 * makes the inventory incomplete. The bound is set by GitHub's rate limits: a
 * GITHUB_TOKEN in Actions gets 1,000 REST requests per hour per repository,
 * and a run at the default settings makes about 50 to 150 other GETs. 500
 * reads leave room for those, and stay under the secondary limit of 900 REST
 * points a minute even if every read lands in the same minute.
 */
export declare const MAX_CANDIDATE_READS = 500;
/**
 * Check 6 reads at most this many candidate files at merge commits in one run
 * (each a GET, plus one GET per pull request for its merge commit's parent when
 * a rename's old name needs it). Pull requests are taken newest merge first;
 * from the first one whose reads would pass the cap, none is read.
 */
export declare const MAX_MERGE_CANDIDATE_READS = 100;
export declare function isCandidatePath(path: string): boolean;
/**
 * Does this candidate hold test or coverage settings? `null` when it cannot be
 * parsed, which leaves the inventory incomplete rather than deciding either way.
 * - package.json: a script named test or coverage (test:unit, coverage-ci, ...),
 *   or a jest, nyc, c8, vitest, mocha, ava or tap block;
 * - vite.config.*: a `test:` key, quoted or not (Vitest's inline configuration);
 * - pyproject.toml: a [tool.pytest...] or [tool.coverage...] table;
 * - setup.cfg: a [tool:pytest] or [coverage:...] section.
 */
export declare function holdsTestSettings(path: string, text: string): boolean | null;
/**
 * Does a package.json patch change one `"version"` line and nothing else? A
 * filter only: the line could belong to a nested object, so
 * {@link differsOnlyInVersion} decides, from both versions of the file.
 */
export declare function isVersionOnlyPatch(path: string, patch: unknown): boolean;
/**
 * Are two package.json texts the same apart from a different top-level
 * `version`? Either one not parsing as an object is `false`.
 */
export declare function differsOnlyInVersion(before: string, after: string): boolean;
export declare function gateSet(extraGlobs: readonly string[], codeownersInUse: string | null, candidateGates?: readonly string[]): GateSet;
export declare function isGatePath(set: GateSet, path: string): boolean;
/**
 * For pull request file lists: any of GitHub's CODEOWNERS locations counts,
 * since adding a higher-precedence CODEOWNERS file changes ownership.
 */
export declare function isGatePathForChange(set: GateSet, path: string): boolean;
export declare function gateFilesIn(set: GateSet, paths: readonly string[]): string[];
/**
 * Probe paths stand for files that do not exist yet but would change the gate
 * if added. Their names start with `darz-probe-` so they read as synthetic in
 * a record. A probe that exists in the tree is dropped, since the real file is
 * then judged as a gate file; ownership depends only on the path, so the
 * result is the same either way.
 */
export declare const PROBE_NAME = "darz-probe-new-file";
/**
 * New files in the gate directory a pattern names, or none when the pattern
 * has no gate directory. A default gate directory gets its fixed probes. The gate directory is the pattern's literal leading
 * directories, before the first segment with a `*` or `?`. A pattern with no
 * wildcard names one file, and one that starts with a wildcard (`**\/conftest.py`)
 * names files at any depth, so neither has a gate directory. The probe fills
 * the wildcard part: a `**` segment is dropped (or becomes the probe name when
 * last), `*` becomes the probe name and `?` becomes `z`.
 */
export declare function directoryProbes(pattern: string): string[];
/**
 * Paths that are not in the tree but would change the gate if added: each
 * CODEOWNERS location GitHub reads before the one in use (adding a file there
 * replaces it), and a new file in each gate directory. Sorted; paths present
 * in the tree are left out.
 */
export declare function probePaths(set: GateSet, codeownersInUse: string, treePaths: readonly string[] | null): string[];
