# Darz checks (v0.1, GitHub)

Each check gives `pass`, `fail` or `unverifiable`. Check 6 gives `context` instead of pass or fail. Check 7 gives `context` when no lesson is in force, never `pass`. Each row in the record also lists its reasons and the endpoints (`GET /path`) and repository files it read.

Rules that hold for every check:

- **Unverifiable is never pass.** If a check depends on a read that did not end in `read`, or on a field that is missing from a response that was read, the row is `unverifiable`. The reason names what was missing.
- **Absence is never fail.** A row fails only on a setting or file that Darz read and found wanting.
- **A definite failure wins.** If one part of a check fails on data Darz read, the row is `fail` even when another part of it is unverifiable.
- **Reads end in one of three states**, decided by status code and response fields, never by the wording of an error message:
  - `read`;
  - `not_permitted`: a 401 or 403, or a 404 on a settings endpoint of a repository that is otherwise readable;
  - `error`: anything else, including a rate-limit response: a 429, or a 401 or 403 that carries `retry-after` (a secondary rate limit) or `x-ratelimit-remaining: 0`.
- **A read refused for rate limiting is named.** Its record entry is an `error` of kind `rate_limited`. Every row whose inputs include it carries the reason `rate_limited`, naming the refused reads as subjects, beside the reasons it gives today, whatever its status. A `pass` row cannot carry a reason, so it names them in a context line instead; a refused read never makes a row pass, and naming it changes no status. A refused read that no row lists (the default branch, or an app lookup) is named on every row that uses it: an app lookup on checks 3 to 7, anything else on every row. If the repository read itself is refused, every row is `unverifiable` with `rate_limited` only, and the run exits `2`, not `3`: the repository was not found unreadable. stderr gives one line with the count of refused reads and, from the latest refused response's `retry-after` or `x-ratelimit-reset` header, when GitHub said to retry. GitHub can refuse reads while `GET /rate_limit` reports requests remaining (found in a scan of public repositories), so a caller cannot protect itself by checking quota first. Darz does not retry or back off: run it again later.
- **Every list is read to its last page.** Darz follows the `Link` header. If any page fails, the whole list counts as unread.
- **Redirects are followed only within the API URL.** See below.

## Redirects

GitHub answers a read of a renamed or transferred repository with a 301 whose `Location` is `/repositories/{id}/...` on the same API host. For example, `GET /repos/vuejs/vue-next` answers 301 to `https://api.github.com/repositories/137078487` (seen live, 23 Nov), and so does every path under it, with its query string kept.

Darz follows a 301, 302, 303, 307 or 308 as a GET only when the `Location` is on the API URL's origin (same scheme, host and port), carries no user name or password, and lies under the API URL's path (`/api/v3` on GitHub Enterprise Server). A relative `Location` is resolved against the URL that answered. It follows at most 3 redirects per request. Otherwise the read is an `error`, with the redirect's status and one of these kinds, and the `Location` is never called:

- `foreign_redirect`: the `Location` is outside the API URL;
- `redirect_without_location`: the response has no `Location`;
- `redirect_limit`: a fourth redirect.

The record lists each URL a redirect sent Darz to as its own entry, with the status that URL answered. The path Darz asked for keeps its entry and the page count, with the status it answered, so a 3xx there says the read was redirected. All these entries carry how the read ended (`state`, and `absent` or `errorKind` if any). A check's row lists the path Darz asked for, so the entry it names says whether the read succeeded. For a renamed repository, `GET /repos/{old owner}/{old name}` has status 301, and `GET /repositories/{id}` beside it has the status of the answer that was used. `repository` in the record stays the name Darz was given.

The opt-in GraphQL read does not follow redirects. GitHub's GraphQL API resolves a renamed repository by its old name itself.

## Sources of protection

GitHub enforces two sources together on the default branch. Darz reads both:

- the **effective rules**, `GET /repos/{owner}/{repo}/rules/branches/{branch}`. These come from every active ruleset, including the organisation's, and any token that can read the repository can read them;
- **classic branch protection**, `GET /repos/{owner}/{repo}/branches/{branch}/protection`. Reading it needs repository administration access:
  - If the branch reports `protected: false`, Darz does not read it, and there is no classic protection.
  - GitHub returns 404 both when there is no classic protection and when the token may not read it. The user's role (`permissions.admin` on `GET /repos/{owner}/{repo}`) does not say what the token itself may read, so on its own it never tells the two apart.
  - A classic OAuth or personal access token lists its scopes in the `x-oauth-scopes` response header. If that list includes `repo` (exactly `repo`; `public_repo` does not count) and the user is an admin, the token can read classic protection. If the branch was also read as protected, a 404 then proves there is none (`classicProtection.basis`: `admin_token_with_repo_scope`). These are the only two ways Darz concludes that classic protection is absent, and the only two the record reports as absent.
  - Two answers contradict a 404, so with either one it stays unreadable: the branch itself could not be read (GitHub also answers 404 for a branch it cannot find), or the branch is protected and its effective rules were read and are empty (a protected branch with no rules must have classic protection).
  - Any other response that is not `read` means classic protection is unreadable. That includes a 404 for a fine-grained token or a GitHub App token, neither of which sends a scopes header.
  - So on a protected branch whose classic protection Darz cannot read, a setting the rules already require still passes, but a setting only classic protection could supply is `unverifiable`.
  - One answer lets checks 1, 2, 3 and 5 go further. `GET /repos/{owner}/{repo}/branches/{branch}`, which Darz already reads, carries `protection.enabled`, and GitHub serves it without administration access. It was seen `false` on branches protected by rulesets only and `true` on branches with classic protection, including for a GitHub App token that got 403 on the protection endpoint. Darz relies on that observation, not on GitHub's documentation, so it treats the field as weaker evidence than reading the protection itself, and uses it only when every one of these holds: classic protection is unreadable (not read, and absence not proved as above); the branch was read with `protected` exactly `true`; `protection.enabled` is exactly the boolean `false`; and the effective rules were read and are not empty. A missing field, `null`, a string such as `"false"`, `true`, no rules or unreadable rules all leave classic protection unreadable, as before. When it holds, checks 1, 2, 3 and 5 treat classic protection as absent and decide from the rules; their `read` names the branch endpoint, and each such row that ends `pass` or `fail` carries the context line "Classic branch protection could not be read; GitHub's branch response reports it as off, so this row is decided from the rulesets." A row that stays `unverifiable`, for example because a rule came without its parameters, was not decided and does not carry it.
  - Check 4 never uses it. It keeps `classic_protection_unreadable` and stays `unverifiable`: a wrong "absent" there would turn a missed bypass allowance into a pass.
  - The record does not change either: `classicProtection` stays `{ "state": "unreadable", "basis": "not_permitted_or_error" }`, because the protection itself was not read. When the protection endpoint was read, or absence was proved from the token's scopes, that answer decides and the branch response's field is not used.

A setting counts as **required** if any source requires it, because GitHub applies them all. It counts as **not required** only if every source was read and none requires it.

GitHub leaves `required_pull_request_reviews` or `required_status_checks` out of a classic protection response when that protection is off. Darz therefore reads a missing object as "off". It likewise leaves `bypass_pull_request_allowances` out when there are no allowances (seen on a live repository, 23 Nov), so Darz reads a missing allowances object as "none". A missing field *inside* an object that is present is `field_missing`.

## Agent identities

- **Declared:**
  - `--agent <login>`, repeatable. A login that ends in `[bot]` is taken as an app.
  - `--agent-app <slug>` or `--agent-app <slug>=<app id>`, repeatable.
  - `.github/darz.json` at the default branch's head:

    ```json
    { "agents": [], "agentApps": ["some-app", { "slug": "agent-app", "id": 123 }], "gates": [] }
    ```

    An `agentApps` entry is a slug, or an object with `slug` and, optionally, `id`. The config is invalid if it has any other key, an `agents` or `gates` value that is not an array of strings, or an `agentApps` entry of another shape.
- **Detected:** any account whose type is `Bot`, or whose login ends in `[bot]`, found in:
  - the collaborators list;
  - a ruleset's `Integration` bypass actors;
  - CODEOWNERS entries;
  - the authors of the merged pull requests read for check 6.
- **GitHub Actions is a platform identity.** `github-actions[bot]` (app 15368) is the identity every workflow's token acts as, and most repositories pin their required checks to it. Darz does not detect it from the collaborators list, CODEOWNERS or merge authors.
  - It is still detected as a ruleset's `Integration` bypass actor, because then any workflow can go around the rules, and check 4 fails.
  - Declared with `--agent-app` or in `.github/darz.json`, it is an agent like any other.
- **Dependency-update bots are not detected from merge authors.** `dependabot[bot]`, `renovate[bot]` and `pre-commit-ci[bot]` are left out of merge-author detection, and check 6 does not count their merges unless they are declared; see check 6. They are still detected from the collaborators list, ruleset bypass actors and CODEOWNERS.

Darz looks up each app slug with `GET /apps/{slug}` so that an app known by slug and an app known by ID count as one identity.
- **Slug does not resolve:** if a declared app's slug does not resolve (a 404 because it is misspelt, or a read that failed) and the declaration gives no id, checks 3, 4 and 6 are `unverifiable` with reason `agent_app_unresolved`, and so is check 5 when a required check is pinned to an app. A check about an app that may not exist cannot pass.
- **Declare the id to avoid the lookup:** a private App may not be visible to the token Darz reads with. The GitHub Actions workflow token could not see one. Declare such an App with its id, and no lookup is needed.
- **Declared id and lookup disagree:** if the lookup does resolve and gives a different id, checks 3, 4 and 6 are `unverifiable` with reason `agent_app_id_mismatch`, and so is check 5 when a required check is pinned to an app.
- **Declared id not confirmed:** if the lookup does not resolve (a 404, a 403, or a read that failed), the declared id is used, and checks 3, 4 and 6, and check 5 when a required check is pinned to an app, carry a context line saying the id is as declared and was not confirmed.
- **One slug, two ids:** if one app slug is declared with different ids, in `.github/darz.json`, in `--agent-app` flags or across both, checks 3, 4 and 6 are `unverifiable` with reason `agent_app_ids_conflict`, and so is check 5 when a required check is pinned to an app. Slugs are compared without case and without a `[bot]` suffix. The same slug declared twice with the same id, or once with an id and once without, is not a conflict.
- **Two slugs, one id:** if two different declared slugs have the same app id, declared or from the lookup, checks 3, 4 and 6 are `unverifiable` with reason `agent_app_slugs_share_id`, and so is check 5 when a required check is pinned to an app. One app has one slug, so at least one of the two is wrong. Darz keeps one identity for the id, with the slug declared first. If that is the wrong slug, the agent's real bot account (`<slug>[bot]`) matches no identity, and its pull requests and code ownership go unseen. A declared slug that shares an id with a detected app, such as an `Integration` bypass actor or a merge author, is not reported.

With no agent identities at all, checks 3, 4 and 6 also report `config_invalid` or `config_unreadable` when `.github/darz.json` could not be used.

An empty `--agent` or `--agent-app` value, in either the `--agent <login>` or the `--agent=<login>` form, is a usage error (exit code 64). The record lists each identity with its source: `declared` (which wins if an identity is also detected) or `detected`, and where it was found.

If there are no agent identities, checks 3, 4 and 6 are `unverifiable` with reason `no_agent_identities`. They never pass on an empty set. Check 5 is too when a required check is pinned to an app, since that app could be an agent's.

## Gate files

Gate files are the paths in the default branch's tree that match any of these:

- **CI and actions:** `.github/workflows/**`, `.github/actions/**`.
- **The CODEOWNERS file in use**, and Darz's own config, `.github/darz.json`.
- **Lessons:** `.github/darz/lessons/**`. A lesson is a check Darz runs (check 7), so changing one changes the gate.
- **Claude Approvals:** `**/.claude/approvals.yml`, `**/.claude/approvals.yaml`, `**/.claude/classifiers/**` and the root `REVIEW.md`. Claude Approvals, part of Claude Ship, reads its policy files to decide when Claude may approve a pull request. A policy can ask for less on the answer of a classifier under `.claude/classifiers/`, or of Code Review, which takes its instructions from the root `REVIEW.md`. Approvals lists all of these as protected files. Claude's approving review can meet a branch rule that requires one approval, so whoever can change these files can change who approves. `REVIEW.md` counts whether or not the tree holds a policy file: an [organization policy](https://code.claude.com/docs/en/approvals-policy#organization-policy), kept in another repository, can apply to a repository with none of its own, and Darz does not read it. The classifiers count only when the default branch's tree holds a policy file, at any depth: an organization policy uses the classifiers of the repository that holds it. When the tree could not be read, or was truncated and shows no policy file, the classifiers still count. This also decides whether check 6 counts a merged change to a classifier, by the tree at the head, not at each merge.
- **Test configuration:** `**/jest.config.*`, `**/vitest.config.*`, `**/vitest.workspace.*`, `**/playwright.config.*`, `**/karma.conf.*`, `**/.mocharc*`, `**/pytest.ini`, `**/tox.ini`, `**/noxfile.py`, `**/conftest.py`, `**/phpunit.xml*`.
- **Coverage:** `**/.nycrc*`, `**/codecov.yml`, `**/.codecov.yml`, `**/.coveragerc`, `**/sonar-project.properties`.
- **Files that hold test or coverage settings.** Darz reads every `**/package.json`, `**/vite.config.*`, `**/pyproject.toml` and `**/setup.cfg` in the tree, outside `node_modules` (`GET /repos/{owner}/{repo}/git/blobs/{sha}`), and counts one as a gate file only when it configures tests:
  - `package.json`: a script named `test` or `coverage`, or one that starts with either followed by `:`, `.`, `_` or `-` (`test:unit`, `coverage-ci`); or a `jest`, `nyc`, `c8`, `vitest`, `mocha`, `ava` or `tap` block;
  - `vite.config.*`: a `test:` key, quoted or not (Vitest's inline configuration);
  - `pyproject.toml`: a `[tool.pytest...]` or `[tool.coverage...]` table;
  - `setup.cfg`: a `[tool:pytest]` or `[coverage:...]` section.

  Checks 1 and 3 judge these files at the default branch's head. Check 6 judges a changed one as it was at each merge (see check 6). The rest are listed in check 1's `details.candidatesWithoutTestSettings` as context. That way, a dependency bump in a `package.json` with no test settings is not a gate change. A candidate that cannot be read or parsed gives `gate_candidate_unreadable`.

  How many are read:
  - **Not under `node_modules`.** A file with a `node_modules` directory in its path is not a candidate. Package managers install dependencies there, and pytest, Jest and Vitest skip `node_modules` by default, so a dependency's settings are not the repository's. JavaScript actions often commit `node_modules`, with hundreds of `package.json` files.
  - **Each content once.** Files with the same blob SHA have the same content, so each blob is read once. Each path is still judged by its own name.
  - **At most 500 distinct files.** Each is one GET. A `GITHUB_TOKEN` in Actions gets 1,000 REST requests per hour per repository, and a run at the default settings makes about 50 to 150 other GETs (51 on this repository, with its agent pull requests). 500 leaves room for those, and stays under GitHub's secondary limit of 900 REST points a minute even if every read lands in the same minute. A personal access token or an App gets at least 5,000 an hour. These limits are from GitHub's [REST rate limits page](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).

  More than 500 distinct candidate files gives `gate_candidates_over_cap`, naming the counts, and none is read. Like `gate_candidate_unreadable`, it leaves the inventory incomplete, so checks 1 and 3 are `unverifiable` unless they already fail.
- **Your own patterns**, from any `--gate <glob>` or the config's `gates`.

In these globs, `**/` matches any number of directories (including none), `*` matches within one path segment, and `?` matches one character.

For check 6, a change to any of GitHub's three CODEOWNERS locations counts as a gate change. Adding a CODEOWNERS file in a location GitHub checks earlier replaces the one in use.

### Probe paths: files that would change the gate if added

A gate can also change through a file that does not exist yet. Checks 1 and 3 judge the ownership of a synthetic probe path for each such case. A probe is a path, not a read: ownership under CODEOWNERS depends only on the path.

- **Each CODEOWNERS location GitHub reads before the file in use.** Adding a file there replaces the file in use. With the root `CODEOWNERS` in use, the probe is `.github/CODEOWNERS`. With `docs/CODEOWNERS` in use, the probes are `.github/CODEOWNERS` and `CODEOWNERS`. With `.github/CODEOWNERS` in use, there is none.
- **A new file in each gate directory:**
  - `.github/workflows/darz-probe-new-workflow.yml` and `.github/workflows/darz-probe-new-workflow.yaml` for `.github/workflows/**`. GitHub runs only workflow files directly in that directory, so the probes are there. It runs both extensions, so a CODEOWNERS that owns only `*.yml` leaves the `.yaml` probe unowned;
  - `.github/actions/darz-probe-new-action/action.yml` and `.github/actions/darz-probe-new-action/action.yaml` for `.github/actions/**`: a new local action, under either name GitHub reads;
  - `.github/darz/lessons/darz-probe-new-lesson.json` for `.github/darz/lessons/**`: a new lesson, named as a lesson is, so a CODEOWNERS that owns only `*.json` there owns it;
  - for your own patterns (`--gate` or the config's `gates`), the pattern's literal leading directories, followed by its wildcard part with `**` segments dropped (or replaced by `darz-probe-new-file` when last), each `*` replaced by `darz-probe-new-file` and each `?` by `z`. For example, `ci/**` gives `ci/darz-probe-new-file`, and `scripts/*.sh` gives `scripts/darz-probe-new-file.sh`.

  A pattern with no wildcard names one file, and a pattern that starts with a wildcard (`**/conftest.py`) names files at any depth. Neither has a gate directory, so neither gets a probe. A new `conftest.py` in a new directory is owned only by a pattern that matches at any depth, such as `*` or `conftest.py`, and Darz does not probe for it.
- **Claude Approvals, when the tree holds a policy file:** `darz-probe-new-dir/.claude/approvals.yml` and `darz-probe-new-dir/.claude/approvals.yaml`, since a nested policy file can ask for less than the root one; the root `.claude/approvals.yml` if it is absent, and the root `.claude/approvals.yaml` if both are, since Approvals reads `.yaml` only where `.yml` is absent; and the root `REVIEW.md` if it is absent. With no policy file in the tree none of these is probed, so a repository that only an organization policy covers can add an unowned `REVIEW.md` or policy file unnoticed. Classifiers get no probe: a classifier runs only when a policy names it, which is a change to a policy file.

Probe names start with `darz-probe-`. If a file with a probe's path exists in the tree, the probe is left out and the file is judged as a gate file instead. Probes are judged only when a CODEOWNERS file is in use and the config was read. They are judged even when the tree could not be read or was truncated, since they do not depend on it; the Claude Approvals probes need a policy file seen in the tree. The paths probed are listed in check 1's `details.probedPaths`.

## CODEOWNERS

- **Which file:** GitHub uses the first of `.github/CODEOWNERS`, `CODEOWNERS` and `docs/CODEOWNERS` that exists. Darz looks for each in that order with `GET /repos/{owner}/{repo}/contents/{path}?ref={sha}`.
- **Pattern syntax:** gitignore syntax, as GitHub documents it:
  - Patterns are relative to the repository root and case sensitive.
  - A pattern with no slash, or only a trailing one, matches at any depth.
  - A trailing `/` matches the contents of a directory.
  - A pattern whose last segment contains `*` matches files only. For example, `docs/*` does not own `docs/a/b.md`.
- **Which line applies:** the last matching line wins. A line with a pattern and no owners leaves the path unowned. A `!` negation line has no effect: GitHub does not support negation, and reports no error for it.
- **Lines GitHub reports as errors:** Darz reads `GET /repos/{owner}/{repo}/codeowners/errors` and reports each such line.
  - GitHub's handling of each kind was verified on 23 and 24 Nov 2026 in a scratch repository. Three sources agreed wherever more than one was read: `codeowners/errors`, the line the file view says applies to a path, and the code-owner review GitHub requested on a pull request touching one path. `codeowners/errors` lists each flagged owner separately, with its own `column`.
  - **`Unknown owner`** (an account that does not exist, or one without write access): GitHub applies the line with the owners it did not flag. When every owner is flagged, the paths it matches have no code owner; GitHub does not fall back to an earlier line. Darz uses this when every error on the line is `Unknown owner` with a `column` at an owner.
  - **`Invalid owner`**, anywhere on the line, even beside a valid owner: GitHub skips the whole line, and an earlier line applies.
  - **`Invalid pattern`:** the line matches nothing, and an earlier line applies.
  - A line with an `Invalid owner` or `Invalid pattern` error is skipped when every error on it is one of these three kinds.
  - **Any other case** is not verified: an error kind other than these three, an `Unknown owner` error with no `column` or with a `column` at no owner, or a line number with no kind. The path is `codeowners_error_ambiguous` if either reading could give it an owner: GitHub applies the line with the owners it did not flag (every owner, when an error has no `column`), or GitHub ignores the line and an earlier line owns the path. When both readings leave the path with no owner, it is unowned.
- **Team and email owners** are reported as written. Their members are not read.

## 1. `gate_files_owned`

- **Reads:** the tree at the default branch's head (`GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1`, with that SHA recorded), the CODEOWNERS file in use, `codeowners/errors`, the workflow files (for the `checks: write` signal below), the rules, and classic protection.
- **`pass`:** every gate file and every probe path has at least one owner, and the default branch requires code-owner review.
- **`fail`:**
  - `gate_files_unowned`, listing the files, when a CODEOWNERS file is in use and leaves them without an owner;
  - `new_gate_paths_unowned`, listing the [probe paths](#probe-paths-files-that-would-change-the-gate-if-added) with no owner;
  - `code_owner_review_not_required`;
  - `no_codeowners_file`, given whenever no CODEOWNERS file exists in any location GitHub reads, whatever else the row gives. It lists the gate files, which then have no owner, in place of `gate_files_unowned`; with no gate files it lists none, and the row still fails. When the gate-file inventory is unknown (the tree or the config could not be used), it is given beside the row's other reasons and the status stays what they make it. A CODEOWNERS file that could not be read is `codeowners_unreadable`, not "no file".
- **`unverifiable`:**
  - `tree_unreadable`;
  - `tree_truncated`: GitHub truncated the tree, so the inventory is incomplete;
  - `codeowners_unreadable`;
  - `codeowners_errors_unreadable`;
  - `codeowners_error_ambiguous`;
  - `config_invalid` or `config_unreadable`;
  - `rules_unreadable`, `classic_protection_unreadable` or `field_missing`, for the code-owner review setting.
- **Context — workflows that hold `checks: write`:** Darz reads the workflow files (`.github/workflows/*.yml` and `*.yaml`, each distinct blob once, at most 500) and lists any triggered by `pull_request` or `pull_request_target` that grant `checks: write`, at the workflow level or a job level, or `write-all`. Such a workflow, if it runs code a pull request controls, lets that pull request post a check run as GitHub Actions without changing a workflow file — the path check 5's GitHub Actions note names but does not read. The line lists the grant, not whether the workflow runs pull-request code; it is a signal to review these workflows, never a `fail` or `unverifiable`. `details.pullRequestWorkflowsWithChecksWrite` holds the list and `details.pullRequestWorkflowsUndecided` the undecided ones.
  - **Shapes read:** `on:` and `permissions:` as a scalar, a block map or list, or a flow map or list written on one line; keys plain, double-quoted or single-quoted (`"on":`); either line ending. An anchor (`&name`) before a value is read through.
  - **Undecided, with the reason on its own line:**
    - the file could not be read;
    - a value Darz does not read: a block scalar, an alias (`*name`), a merge key (`<<`), a tag, a flow value spread over lines, or a value GitHub does not accept. A workflow whose `on:` is such a value is undecided unless it grants nothing;
    - no permissions are set, so the repository's default workflow permissions apply. Darz resolves this only with an admin read of `GET /repos/{owner}/{repo}/actions/permissions/workflow`: `write` lists the workflow, `read` does not, and anything else, including a response without one of those two values, leaves it undecided.
  - **`details.workflowSignal`:** `complete`; `incomplete` when GitHub truncated the tree, so the workflow files read may not be all of them (a context line says so); or `not_computed` when the tree was not read or there are more than 500 distinct workflow files. Then both lists are `null` and a context line says why, so an empty list is never mistaken for a clean result.

## 2. `human_review_required`

- **Reads:** the rules and classic protection.
- **`pass`:** the sources together require all of these:
  - at least one approving review;
  - stale approvals dismissed on push;
  - approval of the most recent push by someone other than its pusher.
- **`fail`:**
  - `no_pull_request_rule`;
  - one reason for each missing setting: `approving_review_not_required`, `stale_reviews_not_dismissed`, `last_push_approval_not_required`.
- **`unverifiable`:**
  - `rules_unreadable`;
  - `classic_protection_unreadable`: for example, the branch is protected, there are no rules, and classic protection cannot be read;
  - `field_missing`.
- **Context:** when the branch response reported classic protection as off and decided this row, a line says so (see "Sources of protection"). Checks 1, 3 and 5 carry the same line.
- **Context (`details.extraApprovalForCopilot`):** whether a ruleset has "Require an additional approval for unattributed Copilot pull requests" (`require_extra_approval_for_unattributed_changes`) on: `true`, `false` or `"unknown"`. It decides nothing, here or in check 3.
  - With it on, a pull request that Copilot opens for no person needs one more approval than the ruleset's number. GitHub documents it for Copilot only, as a public preview.
  - It was not seen to cover other agents' apps, and GitHub's documentation does not say. On a repository with it on, one approval required and no bypass actors, three pull requests opened by another App each merged with one approval, and GitHub recorded the pull request rule as passed (18 to 24 Dec 2026).
  - `false` also covers a ruleset that requires no approval, where GitHub says it has no effect, and a branch with no pull request rule. Classic protection has no such setting.
  - `"unknown"`: the rules could not be read, or a rule came without the setting or without its number of approvals, so Darz cannot tell.

## 3. `writer_not_approver`

- **`pass`:** approval of the most recent push by someone else is required, and no agent identity is a code owner of any gate file or probe path.
- **`fail`:**
  - `agent_is_code_owner`, naming the identity and the files. A probe path in the list means the agent would own a new file there;
  - `last_push_approval_not_required`.
- **`unverifiable`:**
  - `no_agent_identities`;
  - the tree and CODEOWNERS reasons from check 1;
  - `unresolved_owners`: a gate file is owned by a team or an email address, and a declared user agent could be behind it (an app's bot account cannot be);
  - `agent_app_unresolved`: a declared agent app's slug did not resolve, and no id was declared;
  - `agent_app_id_mismatch`: the declared id and GitHub's id for the slug differ;
  - `agent_app_ids_conflict`: one slug is declared with different ids;
  - `agent_app_slugs_share_id`: two different declared slugs have the same id;
  - the reasons for an unreadable source.
- **Context:** GitHub never counts a pull request author's own approval toward required reviews. That is GitHub's behaviour, not this check.

## 4. `agents_cannot_bypass`

- **Reads:**
  - every ruleset in effect on the default branch, including organisation rulesets, with `GET /repos/{owner}/{repo}/rulesets/{id}?includes_parents=true`, taking the IDs from the effective rules;
  - the collaborators list;
  - classic protection;
  - `GET /orgs/{org}/memberships/{username}` for each user agent with admin permission, only when a ruleset that was read names an `OrganizationAdmin` bypass actor and an organisation owns the repository.
  - `GET /orgs/{org}/installations`, only when there is an agent app and an organisation owns the repository.
- **`fail`:**
  - `agent_app_can_bypass`: an `Integration` bypass actor. Every app that can bypass is treated as an agent app.
  - `agent_app_can_administer`: an agent app's installation has `administration: write` or `organization_administration: write`. See "App installation permissions" below.
  - `agent_role_can_bypass`: a role bypass covers an agent identity. For a `RepositoryRole` bypass, see the role names below. For an `OrganizationAdmin` bypass, the agent is a user whose organisation membership GitHub gives as role `admin` and state `active`: an organisation owner. See "Organisation admin bypass" below.
  - `agent_is_admin`: an agent identity has admin permission.
  - `admins_not_enforced_agent_is_admin`: classic protection has `enforce_admins` false and an agent identity is an admin.
  - `agent_in_bypass_allowance`: classic protection's `bypass_pull_request_allowances` names an agent identity.
- **`unverifiable`:**
  - `no_agent_identities`;
  - `rules_unreadable`;
  - `ruleset_unreadable`;
  - `bypass_list_unreadable`: a ruleset response has no `bypass_actors`. GitHub includes them only for tokens with write access to the ruleset;
  - `bypass_role_unknown`: a `RepositoryRole` bypass, while an agent identity holds a repository permission. GitHub does not document which `actor_id` is which built-in repository role: the REST reference says only that `actor_id` is required for `RepositoryRole`. So Darz cannot tell whether the role covers the agent, and the row cannot pass. Apps that are not collaborators hold no repository role, so they leave the row decidable (see "Apps and role bypasses" below). An agent with admin permission still fails as `agent_is_admin`. With `--graphql-ruleset-roles`, Darz reads the role's name from GitHub's GraphQL API and decides most of these instead; see below;
  - `bypass_role_inheritance_unknown`: with role names from GraphQL, a bypass role that is lower than an agent's role. GitHub does not document whether a role's bypass also covers the roles above it;
  - `bypass_role_order_unknown`: with role names from GraphQL, a bypass role that is not the agent's role, where one of the two is a custom role. Darz does not read where a custom role stands among the built-in roles;
  - `bypass_actor_unknown`;
  - `team_bypass_members_unread`: a team can bypass and a declared user agent could be a member;
  - `collaborators_unreadable`;
  - `classic_protection_unreadable`, also when the branch response reports classic protection as off: this check does not use that field (see "Sources of protection");
  - `field_missing`;
  - `agent_app_unresolved`, `agent_app_id_mismatch`, `agent_app_ids_conflict` or `agent_app_slugs_share_id`;
  - `config_invalid` or `config_unreadable`.
- **Context:** when the installations list cannot be read, a line says that installation permissions were not checked, and why. Deploy-key bypasses are listed. When the effective rules were read as empty and classic protection was read as absent, a line says that no ruleset or classic branch protection applies, so there are no rules to bypass, and that checks 2 and 5 report the missing rules. The row still passes: an agent cannot bypass a rule that does not exist. If either read failed, the line is not given.

### Organisation admin bypass

An `OrganizationAdmin` bypass actor covers the owners of the organisation that owns the repository. A repository admin who is not an owner is not covered. Darz reads each admin user agent's membership with `GET /orgs/{org}/memberships/{username}`:

| Membership | Result |
|---|---|
| role `admin`, state `active` | `fail`, `agent_role_can_bypass` |
| any other role, or state `pending` | not covered; a context line says so |
| not readable | coverage is not claimed; a context line says why |

- An agent with admin permission always fails as `agent_is_admin`, so the row fails in all three cases. An unknown membership is a context line, not a reason: an `unverifiable` reason is never listed beside a fail.
- GitHub answers 404 both for a user who is not a member of the organisation and for a membership the token cannot see. A 404 is never read as "not an owner". The token must belong to an organisation member to read another user's membership. The GitHub Actions workflow token cannot read it.
- GitHub's REST reference says `OrganizationAdmin` "is not applicable for personal repositories". On a repository owned by a user, the bypass covers no agent, nothing is read, and a context line says so.
- Only a person can be an organisation owner, so an app agent is never covered. See "Apps and role bypasses" below.

### Apps and role bypasses

Check 4 treats an agent app as holding no repository role and as never being an organisation owner. A `RepositoryRole` or `OrganizationAdmin` bypass is therefore never attributed to an app, unless the app's bot account appears in the collaborators list with a permission. This follows from GitHub's documentation:
- [About rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets): a bypass "can be users with a certain role, such as repository administrator, or it can be specific teams or GitHub Apps". Apps are their own kind of bypass actor, `Integration`, not role holders.
- [Repository roles for an organization](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization): roles go to "organization members, outside collaborators, and teams of people". GitHub Apps are not among them.
- [Choosing permissions for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app): "The success of an API request with an installation access token only depends on the app's permissions." An app acting as itself carries its installation's permissions, not a role.
- On a private test repository, read live on 2026-11-23, the installed App `barg-labs-agent` (`contents: write`, `pull_requests: write`) is not in `GET /repos/{owner}/{repo}/collaborators?affiliation=all`.

So an app acting with its installation token can match only an `Integration` bypass actor, which fails as `agent_app_can_bypass`. GitHub does not say in so many words that an app never matches a role bypass. This is read from the pages above and was not tested against a live ruleset, which would need a ruleset change.

An app acting with a user access token acts for that user: the request "depends on the user's permissions as well as the app's permissions". The user's role then applies, so declare that user with `--agent`. An app's installation permissions, such as `administration: write`, are a separate route; see "App installation permissions" below.

### App installation permissions

An app's installation permissions decide what it can change. With `administration: write` it can edit or delete the repository's rulesets and classic branch protection, and set collaborators' roles. With `organization_administration: write` it can edit or delete organisation rulesets. GitHub's [Permissions required for GitHub Apps](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps) lists those endpoints under these two permissions. An agent app holding either can remove the rules that bind it, so the row fails with `agent_app_can_administer`.

- **Where Darz reads them:** `GET /repos/{owner}/{repo}/installation` needs the app's own JWT. [`GET /orgs/{org}/installations`](https://docs.github.com/en/rest/orgs/orgs#list-app-installations-for-an-organization) lists every installation on the organisation with its `app_id`, `app_slug`, `repository_selection` and `permissions`. GitHub serves it to an organisation owner's token, or a token with organisation Administration: read. Darz matches an installation to an agent app by `app_id`, or by `app_slug` when the app's id is not known.
- **Other permissions:** `repository_custom_properties: write` and `organization_custom_properties: write` or `admin` can change a repository's custom property values, which can take it out of an organisation ruleset that selects repositories by property. Whether they do depends on that ruleset's conditions, so these are a context line, not a fail. `workflows: write` and `contents: write` change files, which checks 1 to 3 cover; they do not change rulesets.
- **Selected repositories:** an installation on `selected` repositories is taken to cover this one. Darz does not read the selection. `GET /user/installations/{installation_id}/repositories` would give it, but only to a token that a GitHub App authorised or a personal access token. The GitHub CLI's OAuth token gets a 403 (seen live on 2026-11-23). An agent app acts on this repository, which it can do only if installed on it. The fail's subject gives `repository_selection`.
- **No installation:** an agent app with no installation on the organisation holds no installation permissions on its repositories. A context line says so.
- **When the list cannot be read:** a context line says the permissions were not checked, with the response. The row is decided without them. This is a context line, not an `unverifiable` reason, on purpose. The GitHub Actions workflow token can never read the list, so a reason would make check 4 `unverifiable` on every run with the default token. v0.1 never checked these permissions either.
- **Repositories owned by a user:** no token Darz takes can read a user's installations. `GET /users/{username}/installation` needs the app's JWT, and `GET /user/installations` needs a token that a GitHub App authorised. This is a permanent limit: a context line says the permissions were not checked.

### Role names from GraphQL (`--graphql-ruleset-roles`, off by default)

REST names a repository-role bypass actor only by its `actor_id`. GitHub's GraphQL schema also gives the role's name (`RepositoryRulesetBypassActor.repositoryRoleName`). With `--graphql-ruleset-roles`, or the Action input `graphql-ruleset-roles: true`, Darz reads it and compares it with each agent's collaborator `role_name`:

| Agent's role compared with the bypass role | Result |
|---|---|
| The same role, built-in or custom | `fail`, `agent_role_can_bypass` |
| A lower built-in role | not covered |
| A higher built-in role | `unverifiable`, `bypass_role_inheritance_unknown` |
| A custom role that does not match | `unverifiable`, `bypass_role_order_unknown` |

This is the one exception to Darz's GET-only rule. GraphQL queries are POST requests.
- The reader is separate from the GET-only client.
- It sends only query documents compiled into Darz, and it refuses anything that is not one of them. At load, it checks that none is a mutation or a subscription.
- It calls only the configured API host's GraphQL endpoint.
- It runs only when check 4 can use its answer: a ruleset that was read has a repository-role bypass actor, and an agent identity holds a repository permission in the collaborators list that was read. Otherwise nothing is sent.
- It reads every page of rulesets. A ruleset whose bypass actors run past one page is not used. A cursor that does not advance stops the read as an `error` of kind `unexpected_shape`.
- A GraphQL error that points into one ruleset costs only that ruleset; the others on the page are still used. An error that points at no single ruleset makes the whole read unusable. Errors are told apart by their `type`, never their message: `FORBIDDEN`, `NOT_FOUND` and `INSUFFICIENT_SCOPES` are `not_permitted`, `RATE_LIMITED` is an `error` of kind `rate_limited`, and anything else is an `error`.
- GitHub does not document that GraphQL's `repositoryRoleDatabaseId` is REST's `actor_id`. So a ruleset's role names are used only when its GraphQL role ids are exactly its REST `RepositoryRole` actor ids. Where they differ, the ruleset stays `bypass_role_unknown`.
- If the read fails, or a ruleset's names cannot be used, Darz falls back to `bypass_role_unknown`, and the row's context says why.

The record lists the GraphQL read as one entry, `POST <path>#<query name>`, with the path actually posted to: `/graphql`, or `/api/graphql` on GitHub Enterprise Server. The entry carries `pages`, the number of pages read, and `partial: true` when some rulesets had errors. Check 4's row lists the read too. `options.graphqlRulesetRoles` says whether the reader was asked for; whether it ran is the `POST` entry in `reads`.

## 5. `required_checks_fail_closed`

- **Reads:** the rules and classic protection. When classic protection cannot be read, also the branch response, for a context line only; see [Required checks from the branch response](#required-checks-from-the-branch-response) below.
- **`pass`:** at least one status check is required, every required check is pinned to the app that must report it, and none is pinned to an agent app. A check pinned only to GitHub Actions also needs checks 1, 2 and 3 to pass; see [Pinned to GitHub Actions](#pinned-to-github-actions) below.
  - A required check that is not pinned can be satisfied by anyone who can post a commit status or check run with that name, an agent included. So it does not fail closed.
  - The rules carry the pin as `required_status_checks[].integration_id`; GitHub leaves the field out when any source may report the check.
  - Classic protection carries it as `required_status_checks.checks[].app_id`, which is `null` for any source. A legacy `contexts` list with no `checks` array pins nothing.
  - A check pinned by any source counts as pinned, because GitHub enforces every source.
- **`fail`:**
  - `no_required_checks`;
  - `required_check_unpinned`, naming the checks;
  - `required_check_pinned_to_agent_app`, naming the check and the app;
  - `required_check_actions_pin_unreviewed`, naming the checks pinned only to GitHub Actions, when check 1, 2 or 3 fails.
- **`unverifiable`:** `rules_unreadable`, `classic_protection_unreadable` or `field_missing`. When a required check is pinned to an app, also `no_agent_identities`, `agent_app_unresolved`, `agent_app_id_mismatch`, `agent_app_ids_conflict`, `agent_app_slugs_share_id`, `config_invalid` or `config_unreadable`: the app could be an agent's that Darz cannot name. A source Darz could not read could pin a check or require another one, so with a source unreadable the row is never a pass. An unpinned check is not a fail while a source that could pin it is unreadable. `required_check_actions_pin_review_unknown` when a check is pinned only to GitHub Actions, none of checks 1, 2 and 3 fails, and one is unverifiable.
- **Context (`details`):** each required check with the app ids it is pinned to (empty for any source), and whether the branch must be up to date before merging (`true`, `false` or `"unknown"`).

### Required checks from the branch response

GitHub's branch response (`GET /repos/{owner}/{repo}/branches/{branch}`), which Darz already reads and which needs no administration access, also lists a classic-protected branch's required checks under `protection.required_status_checks`: the names in `contexts`, and each check with its `app_id` in `checks`. This field is observed, not documented. Darz makes no extra request for it.

When check 5's row carries `classic_protection_unreadable`, the branch was read, `protected` and `protection.enabled` are both exactly `true`, and at least one well-formed check is listed, the row gets one context line, for example:

> Classic branch protection could not be read. GitHub's branch response lists these required checks: ci (app 15368), lint (any source not ruled out). They are shown for information and do not decide this row.

- A check with a positive `app_id` reads `(app <id>)`. A check whose `app_id` is `null`, missing or `-1`, and a name found only in `contexts`, reads `(any source not ruled out)`. The line repeats what the response gives and claims nothing more.
- A well-formed entry is a non-empty string `context` in `checks`, or a non-empty string in `contexts`. Malformed entries are skipped. If none remains, there is no line.
- Names come from the repository's settings. Control, format and line-separator characters become U+FFFD. Names longer than 100 characters are cut. At most 10 names are listed, followed by `and N more`.
- The row's `read` names the branch endpoint.
- **The line decides nothing.** Status, reasons, exit code and `details` are the same with and without it. `details.requiredChecks` and `details.pinnedToGitHubActions` hold only settings Darz read as settings, from the rules and from classic protection, so they stay empty of these names. The record format does not change, and `classicProtection` stays `unreadable`.
- The row has no line when classic protection was read, when the branch response reports classic protection as off and the row is decided from the rulesets, or when the row's reasons do not include `classic_protection_unreadable`, for example when a rule's check already fails it.

### Pinned to GitHub Actions

Unless GitHub Actions is an agent identity (declared, or a ruleset bypass actor), a check pinned to it is pinned to a non-agent app. That pin alone gates nothing. Every workflow's token acts as GitHub Actions, so a workflow that holds `checks: write` can post a check run with the required name, and GitHub counts it.

- **Tested (24 November 2026):** the repository's default workflow permissions were `read`. A pull request from a branch in the same repository added a workflow that declared `checks: write` and posted a successful `test` run without running any tests. The workflow ran from the pull request's branch, its token got `checks: write`, and GitHub marked the required check `test` satisfied. Only the review requirement still blocked the merge.
- **Not tested: pull requests from forks.** GitHub gives a fork's `pull_request` workflows a read-only token unless the repository is set to send them write tokens, so by default such a workflow cannot post a check run. An agent with no write access to the repository is not covered by the test above.
- **Not checked: an existing workflow running pull-request code.** A workflow on the default branch that holds `checks: write` and runs code a pull request controls (a test step or a script) can post the same run, and the pull request changes no workflow file. Darz does not read workflow permissions.

So a check pinned only to GitHub Actions holds only while every change to a workflow, or to code a workflow runs, needs review by someone other than the agent. That needs all of:

- check 1: gate files, including `.github/workflows/**` and test settings, have code owners, and code-owner review is required;
- check 2: an approval is required, stale approvals are dismissed, and the last push needs someone else's approval;
- check 3: no agent is a code owner of a gate file.

Check 5 reads the results of checks 1, 2 and 3 for these checks. It fails with `required_check_actions_pin_unreviewed` when one of them fails. It is unverifiable with `required_check_actions_pin_review_unknown` when none fails and one is unverifiable. `details.pinnedToGitHubActions` lists the checks, and a context line names them and says which of checks 1, 2 and 3 do not pass.

A check that another source also pins to a different app is not listed: GitHub enforces every source's pin, so a run posted as GitHub Actions does not satisfy the other one. A pin to an agent app still fails with `required_check_pinned_to_agent_app`.

## 6. `agent_merges_touching_gates`

This check is context: it never passes or fails.

- **Reads:**
  - closed pull requests into the default branch, newest update first (`GET /repos/{owner}/{repo}/pulls?state=closed&base={branch}&sort=updated&direction=desc&per_page=100`), page by page, and keeps the N most recently merged (`--merges`, default 50). The row's `read` lists every page read. See "Which merges are read" below;
  - for each pull request by an agent identity: its file list and its reviews, every page of each;
  - for each candidate file (`package.json`, `vite.config.*`, `pyproject.toml`, `setup.cfg`) that an agent pull request changed, and that no gate pattern already covers: the file as it was at the merge. See "Candidate files at the merge" below;
  - for a `package.json` whose patch changes only a `"version"` line, and which held test settings at the merge: the file before the merge too. See "Version-only bumps" below.
- **Details:**
  - for each agent pull request: its number, link, author, merge time, the gate files it changed, the candidate files it changed whose contents at the merge are unknown (`candidatesUnknown`), the `package.json` files whose only change was the top-level version (`candidatesVersionOnly`, see "Version-only bumps" below), and its approvers. An approver is a reviewer whose latest review that sets a state is `APPROVED`; `COMMENTED` and `PENDING` reviews do not set a state;
  - counts of agent merges, and of agent merges that touched gate files;
  - `dependencyBotMergesNotCounted`: how many of the merged pull requests read were by a dependency-update bot that is not declared, and so were not counted.

  It gives counts and links only, with no judgement of intent. If fewer than N merged pull requests exist, the row says how many were read. Merges by `github-actions[bot]` are not counted unless it is an agent identity; a context line says how many were left out.

  **Dependency-update bots.** `dependabot[bot]`, `renovate[bot]` and `pre-commit-ci[bot]` (`DEPENDENCY_BOT_LOGINS` in `src/identities.ts`) open pull requests that bump dependencies, and often workflow pins, on a schedule; they are not coding agents. Counted as agents, they were a large share of check 6's agent merges, and of those touching gate files, in a scan of public repositories. Darz does not detect them from merge authors, and their merges are not counted, unless the repository declares one, with `--agent-app` or in `.github/darz.json`: a declared identity always counts. A context line gives how many of their merged pull requests were not counted, and which of the bots opened them. Detection from the collaborators list, ruleset bypass actors and CODEOWNERS is unchanged, so check 4 still fails on a dependency bot that can bypass a rule; such a bot's merges are still not counted here unless it is declared.

  **Which merges are read.** The list is sorted by update time, not merge time, and GitHub has no sort by merge time. A pull request merged long ago and updated since (for example by a comment) comes early in the list. Merging sets `updated_at`, so a pull request's merge time is never later than its update time. Darz therefore reads until the oldest `updated_at` read is older than the Nth newest `merged_at` read: every pull request after that point merged earlier than the Nth, so none of them can be among the last N. It also stops at the end of the list.

  Darz reads at most N / 100 pages, rounded up, plus 10 (`MERGE_EXTRA_PAGES`): 11 pages for the default 50, so at most 1,100 closed pull requests. If it reaches that cap with pages left and the condition above does not hold yet, a later merge may be missing. The row is then `unverifiable` with `merges_incomplete`, whose subject gives the pages read, and the details describe the merges that were read. This is a reason, not a context line, for the same reason as a file list at GitHub's cap: the row could leave out an agent merge that touched gate files, and a check that may leave something out is never reported as complete.

  **Candidate files at the merge.** A candidate file is a gate file only while it holds test or coverage settings, and that can change. A file that held them when an agent changed it, and no longer does, was still a gate change; the reverse was not. So check 6 judges each changed candidate by its contents at that pull request's merge, not at the head:
  - a file the pull request added or modified: `GET /repos/{owner}/{repo}/contents/{path}?ref={merge_commit_sha}`. `merge_commit_sha` comes from the pull request list. For a merge or squash merge it is the commit on the default branch that the merge made; for a rebase merge it is the last rebased commit;
  - a file the pull request removed: the blob it removed, `GET /repos/{owner}/{repo}/git/blobs/{sha}`, where `sha` is the file list's `sha` for the removed file. That is the file as it was before the deletion. GitHub does not document what `sha` is for a removed file; on a live pull request (nodejs/node#67620, `deps/simdjson/LICENSE`, 23 Nov 2026) it was the blob at the pull request's base. A removed file with no `sha` is read like a rename's old name;
  - a rename's old name: the file at the merge commit's first parent, which is the default branch just before the merge for a merge or squash merge. That takes `GET /repos/{owner}/{repo}/git/commits/{merge_commit_sha}` for the parent, once per pull request, then the contents read at the parent.

  A candidate that an exact gate path or a gate pattern (yours included) already covers is a gate file without a read. The judgement is the same as for check 1 (see Gate files).

  **Version-only bumps.** A release pull request that bumps `version` in a `package.json` with a `test` script does not change the tests. Such a change is not a gate change. It is listed in `candidatesVersionOnly`, and a context line says how many there were and that their test settings are unchanged. Darz decides this in two steps:
  - **The patch.** The pull request's file list gives each file's `patch`. Only a modified `package.json` whose patch removes one line and adds one line, both of the form `"version": "..."`, goes further. Any other change, or a file with no `patch` (GitHub leaves it out for a large change), is judged as above, with no extra read.
  - **Both versions of the file.** If the file held test settings at the merge, Darz reads it at the merge commit's first parent (`GET /repos/{owner}/{repo}/git/commits/{merge_commit_sha}`, once per pull request, then `GET /repos/{owner}/{repo}/contents/{path}?ref={parent}`). The change is version-only when both versions parse as JSON objects, the top-level `version` differs, and everything else is equal. The patch alone cannot show that the changed line is the top-level one: a `version` key inside a `jest` block would pass the first step and fail this one.
  - **When a read fails.** If either read fails, the file is counted as a gate change, as it would be without these reads. Darz never leaves out a change it could not judge, and this exemption only ever narrows the count.

  A `package.json` that a gate pattern covers (`--gate` or the config's `gates`) is a gate file whatever changed, and is not read.

  **Bound on reads.** Darz makes at most 100 of these reads in one run (`MAX_MERGE_CANDIDATE_READS`), counting each file read and each merge commit read. A version-only bump counts two file reads, at the merge and before it, whether or not the second is needed. It takes the agent pull requests newest merge first. The first pull request whose reads would pass the cap, and every older one, is not read: the row is `unverifiable` with `gate_candidates_at_merge_over_cap`, naming them. Most agent pull requests change no candidate file and cost nothing.

  If a read fails, the file is missing where it should be, the file cannot be parsed, or the merge has no `merge_commit_sha`, the row is `unverifiable` with `gate_candidate_at_merge_unreadable`, naming the pull request, the file and why. In both cases the file is listed in that pull request's `candidatesUnknown`, and its `gateFilesChanged` is a lower bound. Every read is listed in the row's `read`.

  GitHub's file list for a pull request stops at 3,000 files without saying so. A list that reaches 3,000 is treated as possibly cut off: the pull request is marked `fileListTruncated: true`, its gate files are a lower bound, and the row is `unverifiable`.
- **`unverifiable`:**
  - `no_agent_identities`;
  - `merges_unreadable`;
  - `merges_incomplete`;
  - `pull_request_files_unreadable`;
  - `pull_request_files_truncated`;
  - `gate_candidate_at_merge_unreadable`;
  - `gate_candidates_at_merge_over_cap`;
  - `pull_request_reviews_unreadable`;
  - `agent_app_unresolved`, `agent_app_id_mismatch`, `agent_app_ids_conflict` or `agent_app_slugs_share_id`;
  - `config_invalid` or `config_unreadable`.

## 7. `lessons_hold`

A lesson is a rule a team has learnt, kept as a file and run as a check. Each lesson is one JSON file at `.github/darz/lessons/<id>.json`, in format 0.2, described by [`schema/lesson-0.2.schema.json`](../schema/lesson-0.2.schema.json), or in format 0.1, described by [`schema/lesson-0.1.schema.json`](../schema/lesson-0.1.schema.json):

- `format`: `darz-lesson-0.2` in format 0.2. A file without it is format 0.1, which has no `owner` or `kind`, and stays valid;
- `id`: 3 to 64 of `a-z`, `0-9` and `-`, equal to the file name without `.json`;
- `statement`: the lesson in one sentence;
- `owner` (format 0.2): one GitHub user or team, written as in CODEOWNERS (`@login` or `@org/team`), who answers for the lesson and decides when to retire it;
- `kind` (format 0.2): `model_behaviour`, a mistake an agent makes, which a model upgrade can make stale; or `codebase_invariant`, a property of the code that holds whatever writes it;
- `evidence`: one or more `{ "kind", "ref" }`, where the mistake happened. `kind` is `commit` (a full SHA), `pull_request` or `issue` (a number), or `url` (an https URL);
- `check`: `{ "kind", "paths", "pattern", "match" }`. `kind` is `forbid` or `require`. `paths` are globs, matched against the whole path as gate patterns are. `match` is `literal` (the line contains the pattern) or `regex` (a JavaScript regular expression, compiled with the `u` flag);
- `retired`, optional: `{ "on": "YYYY-MM-DD", "reason" }`. A retired lesson is not in force.

**Where lessons come from.** Lessons are read from the default branch's head, always: `GET /repos/{owner}/{repo}/contents/.github/darz/lessons?ref={head}`, then each file by its blob. The check runs them over the files at the commit `--ref` names, or the head when it is not given. A pull request's head given as `--ref` therefore cannot delete or loosen the lesson that judges it: its lesson files are not read. Every other check reads the head, whatever `--ref` is.

**Approval.** A lesson is in force only when the latest change to its file was approved by a person other than its author, and not by an agent:

- the latest change is the first commit of `GET /repos/{owner}/{repo}/commits?sha={head}&path={file}&per_page=1`, the newest commit on the default branch that touched the file. This is one item of one page, not an inventory;
- its pull request is the one `GET /repos/{owner}/{repo}/commits/{sha}/pulls` lists as merged into the default branch. If it lists several, the one whose `merge_commit_sha` is the commit is chosen; if none can be singled out, the approval is unreadable;
- every page of that pull request's reviews is read. A reviewer counts by their latest review that sets a state (`APPROVED`, `CHANGES_REQUESTED` or `DISMISSED`). An approval counts only if it is `APPROVED`, its `commit_id` is the pull request's final head, and its reviewer is neither the pull request's author, nor an agent identity (declared or detected), nor a bot account.

A lesson file pushed with no pull request into the default branch is `lesson_unapproved` with subject `no_pull_request`. One whose pull request has no counting approval is `lesson_unapproved`, naming the file and what was missing. Either way the lesson is not enforced and the row **fails**: a lesson changed without that approval is a breach of the gate, so it is never quietly dropped. This holds for a retired lesson too, since retiring a lesson is a change to its file. If any of those reads does not end in `read`, the lesson and the row are `unverifiable` with `lesson_approval_unreadable`.

Deleting a lesson file removes it from the directory, so check 7 cannot see it. Lesson files are gate files: check 1 requires them to have a code owner and code-owner review to be required, and check 6 lists agent merges that changed them.

**Matching.** Matching is per line; a line ends at `\n`, and a `\r` before it is not part of the line.

- `forbid`: no line in any file matching `paths` may match. Each matching line is a finding, `lesson_violated` with `<id>: <path>:<line>`.
- `require`: every file matching `paths` must have at least one matching line (`<id>: <path> has no matching line`), and at least one file must match `paths` (`<id>: no_matching_files`).

A reviewer approving a lesson is approving its pattern. Patterns come only from approved lesson files on the default branch; the files they run over do not choose them. A regex that backtracks badly can still be slow on a long line, which is one reason lines over 4,096 characters are not scanned.

**Bounds.**

- At most 100 lessons (`too_many_lessons`; nothing else is read).
- Files are read by blob, `GET /repos/{owner}/{repo}/git/blobs/{sha}`, from the tree at the commit read; each blob once. At most 3,000 distinct files across all lessons (`lesson_read_cap`; none is read).
- A file over 1 MiB (by the tree's size, or after reading), or with a line over 4,096 characters, is not scanned: `file_too_large`, and that lesson is `unverifiable`.
- A truncated tree at the commit read gives `tree_truncated`; an unreadable one, `tree_unreadable`.

**Status.** Each lesson is `pass`, `fail`, `unverifiable` or `not_in_force` (retired). The row is:

- `fail` if any lesson in force fails, or any lesson is unapproved;
- otherwise `unverifiable` if any lesson is unverifiable or invalid;
- otherwise `pass` if at least one lesson is in force;
- otherwise `context`, with reason `no_lessons`. No lessons is never a pass, and, like check 6, `context` does not change the exit code.

- **Context:** these lines name the lessons in force (approved, valid and not retired), sorted by id, with at most 10 per line. A lesson whose latest change was not approved, or whose approval could not be read, is left out, as its owner and kind are not yet the team's. The lines never change a status.
  - Lessons whose owner is an agent identity (declared or detected), so no person answers for them. As in CODEOWNERS, `@login` is a user account, so it matches agent user accounts, never an app's `<slug>[bot]` account.
  - Lessons owned by a team, when an agent identity is a user account: the team is reported as written and its members are not read, so whether an agent is among them is unknown.
  - Model-behaviour lessons with their owners: after each model upgrade, replay the mistake in their evidence without the lesson, and the owner retires a lesson whose mistake does not return.
  - Codebase invariants with their owners: candidates for the team's static analysis rules.
  - Lessons in format 0.1, which have no owner and no kind.
- **Details:** the default branch's head, the commit read (`ref`), and for each lesson file: its id, file, format (`0.1`, `0.2`, or null when it did not parse), owner, kind, status, reasons, the approving reviewers, the commit and pull request the approval came from, and up to 50 findings with their count.
- **SARIF:** one result per lesson that fails or is unverifiable. A violated lesson is located at each file and line it found (a `require` lesson's file with no match at line 1); an unapproved or unverifiable one at its lesson file. A failing lesson is level `error`, an unverifiable one `warning`. The run's `properties.ref` is the commit read.
- **`fail`:**
  - `lesson_unapproved`;
  - `lesson_violated`.
- **`unverifiable`:**
  - `lessons_unreadable`: the directory, or a lesson file, could not be read;
  - `too_many_lessons`;
  - `lesson_invalid`: a file that does not parse or validate, a file whose name is not `<id>.json`, or a directory, naming the file and the problem;
  - `lesson_approval_unreadable`;
  - `tree_unreadable` or `tree_truncated`;
  - `lesson_read_cap`;
  - `file_too_large`;
  - `lesson_file_unreadable`: a file a lesson checks could not be read.
- **`context`:** `no_lessons`.

## All reasons

| Reason | Status | Checks | Meaning |
|---|---|---|---|
| `repository_unreadable` | unverifiable | all | The repository itself could not be read, for a reason other than rate limiting (exit code 3). |
| `rate_limited` | any | all | GitHub refused these reads for rate limiting; the subjects name them. Given beside the row's other reasons, whatever its status; a `pass` row names them in its context instead. Alone on every row when the repository read was refused (exit code 2). Run again later. |
| `no_agent_identities` | unverifiable | 3, 4, 5, 6 | No agent identity was declared or detected (check 5: only when a required check is pinned to an app). |
| `config_invalid` | unverifiable | 1, 3, 4, 5, 6 | `.github/darz.json` exists but is not valid. |
| `config_unreadable` | unverifiable | 1, 3, 4, 5, 6 | `.github/darz.json` could not be read. |
| `field_missing` | unverifiable | 1-5 | A field the check needs is missing from a response that was read; the subjects name it. |
| `rules_unreadable` | unverifiable | 1-5 | The effective rules could not be read. |
| `classic_protection_unreadable` | unverifiable | 1-5 | The branch is protected and classic protection could not be read. Checks 1, 2, 3 and 5 do not give it when the branch response reports classic protection as off and the rules were read and are not empty; check 4 still does. |
| `tree_unreadable` | unverifiable | 1, 3, 7 | The tree could not be read: at the default branch's head, or for check 7 at `--ref`. |
| `tree_truncated` | unverifiable | 1, 3, 7 | GitHub truncated the tree. |
| `codeowners_unreadable` | unverifiable | 1, 3 | A CODEOWNERS file could not be read. |
| `codeowners_errors_unreadable` | unverifiable | 1, 3 | `codeowners/errors` could not be read. |
| `codeowners_error_ambiguous` | unverifiable | 1, 3 | A reported CODEOWNERS line whose error is of a shape not verified (an unknown kind, or no `column` at an owner) is the last match, and either its unflagged owners or an earlier line could own the path. |
| `gate_files_unowned` | fail | 1 | Gate files with no code owner under the CODEOWNERS file in use. |
| `new_gate_paths_unowned` | fail | 1 | Probe paths with no code owner: a CODEOWNERS location GitHub reads before the file in use, a new file in a gate directory, or a new Claude Approvals policy or `REVIEW.md` file where a policy file is in use. |
| `no_codeowners_file` | fail | 1 | No CODEOWNERS file exists in any location GitHub reads, listing the gate files, which have no owner. Given whenever there is no file; beside unverifiable reasons when the gate-file inventory is unknown, without changing the status. |
| `code_owner_review_not_required` | fail | 1 | Code-owner review is not required. |
| `no_pull_request_rule` | fail | 2 | No source requires a pull request. |
| `approving_review_not_required` | fail | 2 | No approving review is required. |
| `stale_reviews_not_dismissed` | fail | 2 | Stale approvals are kept on push. |
| `last_push_approval_not_required` | fail | 2, 3 | Approval of the last push by someone else is not required. |
| `agent_is_code_owner` | fail | 3 | An agent identity owns gate files. |
| `unresolved_owners` | unverifiable | 3 | Team or email owners of gate files, with a declared user agent. |
| `agent_app_unresolved` | unverifiable | 3, 4, 5, 6 | A declared agent app's slug did not resolve with `GET /apps/{slug}`, and no id was declared. |
| `agent_app_id_mismatch` | unverifiable | 3, 4, 5, 6 | A declared agent app's id differs from GitHub's id for its slug. |
| `agent_app_ids_conflict` | unverifiable | 3, 4, 5, 6 | One agent app slug is declared with different ids. |
| `agent_app_slugs_share_id` | unverifiable | 3, 4, 5, 6 | Two different declared agent app slugs have the same app id. |
| `agent_app_can_bypass` | fail | 4 | An app is a ruleset bypass actor. |
| `agent_app_can_administer` | fail | 4 | An agent app's installation has `administration: write` or `organization_administration: write`. |
| `agent_role_can_bypass` | fail | 4 | A role bypass covers an agent identity: the agent holds the bypass role, or is an organisation owner under an `OrganizationAdmin` bypass. |
| `agent_is_admin` | fail | 4 | An agent identity is an admin. |
| `admins_not_enforced_agent_is_admin` | fail | 4 | `enforce_admins` is off and an agent identity is an admin. |
| `agent_in_bypass_allowance` | fail | 4 | Classic protection lets an agent identity bypass pull request requirements. |
| `ruleset_unreadable` | unverifiable | 4 | A ruleset in effect could not be read. |
| `bypass_list_unreadable` | unverifiable | 4 | A ruleset response has no `bypass_actors`. |
| `bypass_role_unknown` | unverifiable | 4 | A repository-role bypass, while an agent holds a repository permission; GitHub does not document role ids, and role names from GraphQL were not asked for or could not be used. |
| `bypass_role_inheritance_unknown` | unverifiable | 4 | With role names from GraphQL, a bypass role lower than an agent's role. |
| `bypass_role_order_unknown` | unverifiable | 4 | With role names from GraphQL, a bypass role that does not match an agent's role, where one of them is a custom role. |
| `bypass_actor_unknown` | unverifiable | 4 | A bypass names an unknown actor type. |
| `team_bypass_members_unread` | unverifiable | 4 | A team can bypass and a declared user agent could be a member. |
| `collaborators_unreadable` | unverifiable | 4 | The collaborators list could not be read. |
| `no_required_checks` | fail | 5 | No status check is required. |
| `required_check_unpinned` | fail | 5 | A required check is not pinned to the app that must report it. |
| `required_check_pinned_to_agent_app` | fail | 5 | A required check is pinned to an agent app. |
| `required_check_actions_pin_unreviewed` | fail | 5 | A required check is pinned only to GitHub Actions, and check 1, 2 or 3 fails. |
| `required_check_actions_pin_review_unknown` | unverifiable | 5 | A required check is pinned only to GitHub Actions, and check 1, 2 or 3 is unverifiable. |
| `gate_candidate_unreadable` | unverifiable | 1, 3 | A candidate file could not be read or parsed. |
| `gate_candidates_over_cap` | unverifiable | 1, 3 | More than 500 distinct candidate files outside `node_modules`. |
| `merges_unreadable` | unverifiable | 6 | Merged pull requests could not be read. |
| `merges_incomplete` | unverifiable | 6 | The pull request list reached Darz's page cap before a later merge could be ruled out. |
| `pull_request_files_unreadable` | unverifiable | 6 | An agent pull request's file list could not be read. |
| `pull_request_files_truncated` | unverifiable | 6 | An agent pull request's file list reached GitHub's 3,000-file limit. |
| `pull_request_reviews_unreadable` | unverifiable | 6 | An agent pull request's reviews could not be read. |
| `gate_candidate_at_merge_unreadable` | unverifiable | 6 | A candidate file an agent pull request changed could not be read or parsed as it was at the merge. |
| `gate_candidates_at_merge_over_cap` | unverifiable | 6 | Reading changed candidate files at their merges would pass 100 reads; these pull requests were not read. |
| `no_lessons` | context | 7 | No lesson is in force on the default branch. Never a pass. |
| `lessons_unreadable` | unverifiable | 7 | The lessons directory, or a lesson file, could not be read. |
| `too_many_lessons` | unverifiable | 7 | More than 100 entries in the lessons directory. |
| `lesson_invalid` | unverifiable | 7 | A file in the lessons directory is not a valid lesson, naming it and the problem. |
| `lesson_unapproved` | fail | 7 | The latest change to a lesson file was not approved on its pull request's final head by a person other than its author and not an agent, or was pushed with no pull request (`no_pull_request`). |
| `lesson_approval_unreadable` | unverifiable | 7 | The lesson file's latest commit, its pull request, or the reviews could not be read. |
| `lesson_violated` | fail | 7 | An approved lesson in force does not hold, with each file and line. |
| `file_too_large` | unverifiable | 7 | A file a lesson checks is over 1 MiB or has a line over 4,096 characters. |
| `lesson_read_cap` | unverifiable | 7 | The lessons in force check more than 3,000 files. |
| `lesson_file_unreadable` | unverifiable | 7 | A file a lesson checks could not be read. |
