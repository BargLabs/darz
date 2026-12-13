// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs
// Worker-compatible library entrypoint for @barglabs/darz.
// Exports the pure assessment and record builders without pulling in CLI or Action
// entrypoints (no node:fs, node:child_process, node:path, or node:url).
export { assess } from "./assess.js";
export { CHECK_IDS, CHECK_TITLES, } from "./checks/types.js";
export { exitCodeFor } from "./exit.js";
export { buildRecord, serializeRecord } from "./record.js";
export { RECORD_FORMAT, TOOL_NAME, TOOL_VERSION } from "./version.js";
