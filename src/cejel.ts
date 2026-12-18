// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// darz attest runs Cejel's release certificate command, `cejel attest`, as a separate program.
// Cejel is AGPL-3.0-only and Darz is Apache-2.0: Darz neither bundles nor imports it. The user
// installs @cejel/cejel themselves; this finds `cejel` on PATH and runs it.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

type Env = Record<string, string | undefined>;

/** What to run: a program and the arguments that go before the user's. */
interface Command {
  file: string;
  prefix: string[];
}

/**
 * Runs `cejel` from the PATH in `env` with `args` unchanged (no shell), and resolves to its exit
 * code. Resolves to undefined when no `cejel` program is found. A run ended by a signal resolves
 * to 70, Darz's internal-error code.
 *
 * On Windows an npm install puts `cejel.cmd` on PATH, a batch file Node will not run without a
 * shell. Darz does not hand it to cmd.exe: it reads the script path out of the shim and runs that
 * script with Node itself, so no argument passes through cmd.exe. A `cejel.cmd` that is not an
 * npm or pnpm shim is not run, and resolves to 70.
 */
export function spawnCejel(
  args: string[],
  env: Env = process.env,
  stdio: "inherit" | "ignore" = "inherit",
  platform: NodeJS.Platform = process.platform,
): Promise<number | undefined> {
  return new Promise((resolve) => {
    let command: Command | undefined | "unreadable-shim" = { file: "cejel", prefix: [] };
    if (platform === "win32") {
      command = findWindowsCejel(env);
      if (command === undefined) {
        resolve(undefined);
        return;
      }
      if (command === "unreadable-shim") {
        if (stdio === "inherit") {
          process.stderr.write(
            "darz attest: the cejel.cmd on PATH is not an npm shim, so darz cannot run it without a shell. Reinstall Cejel with npm install --global @cejel/cejel.\n",
          );
        }
        resolve(70);
        return;
      }
    }
    let child;
    try {
      child = spawn(command.file, [...command.prefix, ...args], { env, stdio, shell: false });
    } catch {
      resolve(undefined);
      return;
    }
    child.on("error", (e: NodeJS.ErrnoException) => {
      resolve(e.code === "ENOENT" ? undefined : 70);
    });
    child.on("close", (code) => {
      resolve(code ?? 70);
    });
  });
}

// Windows looks up environment names without regard to case. Node's spawn, given several names
// that differ only in case, uses the first in sorted order, so this reads the same one.
function envGet(env: Env, name: string): string | undefined {
  const key = Object.keys(env)
    .sort()
    .find((k) => k.toUpperCase() === name);
  return key === undefined ? undefined : env[key];
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// Searches PATH the way cmd.exe does for a bare `cejel`: each directory in order, and in each the
// extensions in PATHEXT in order. The extensionless sh shim npm also writes is never chosen.
function findWindowsCejel(env: Env): Command | undefined | "unreadable-shim" {
  const exts = (envGet(env, "PATHEXT") ?? ".COM;.EXE;.BAT;.CMD")
    .split(";")
    .map((e) => e.trim())
    .filter((e) => e.startsWith("."));
  for (const entry of (envGet(env, "PATH") ?? "").split(";")) {
    const dir = entry.trim().replace(/^"(.*)"$/, "$1");
    if (dir === "") continue;
    for (const ext of exts) {
      const file = join(dir, `cejel${ext.toLowerCase()}`);
      if (!isFile(file)) continue;
      const lower = ext.toLowerCase();
      if (lower === ".cmd" || lower === ".bat") return fromShim(file) ?? "unreadable-shim";
      if (lower === ".exe" || lower === ".com") return { file, prefix: [] };
    }
  }
  return undefined;
}

// npm (cmd-shim) and pnpm (@zkochan/cmd-shim) shims end by running
//   <node> "%dp0%\<path to the package's script>" %*
// (pnpm writes %~dp0 for %dp0%), with <node> the node.exe beside the shim if there is one, else
// node from PATH. Darz runs that script with the node.exe beside the shim, else the Node running
// Darz. The script path comes from the shim, relative to the shim's own directory.
function fromShim(shim: string): Command | undefined {
  let text: string;
  try {
    text = readFileSync(shim, "utf8");
  } catch {
    return undefined;
  }
  const m = /"%(?:dp0%|~dp0)\\([^"%]+)"\s+%\*/.exec(text);
  if (m === null) return undefined;
  const dir = dirname(shim);
  const script = join(dir, ...m[1]!.split("\\"));
  if (!isFile(script)) return undefined;
  const localNode = join(dir, "node.exe");
  return { file: existsSync(localNode) ? localNode : process.execPath, prefix: [script] };
}
