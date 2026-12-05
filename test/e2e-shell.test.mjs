// Checks against the real Claude Code binary (run only when E2E_CLAUDE points at one, and only on Windows): which shell tools the first
// request lists. Every row of test/shell-table.mjs is built on a real disk (the fake Git trees, PATH, variables, settings), put to the
// binary through a fake Messages API on 127.0.0.1, and the answer must be the one the table records and the one that `predictShell`
// gives for the same machine. The binary's debug log says which bash.exe it took and why it ignored a variable. No token is spent,
// and every run has its own throwaway HOME, USERPROFILE and CLAUDE_CONFIG_DIR.
import "./helpers.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { EDITIONS, ROWS } from "./shell-table.mjs";
import { envOf, expectOf, fill, pathDirsOf, rowFiles, settingsOf } from "./table-lib.mjs";
import { claudeInfo, editionOf, probeRun, put, sandbox, setVar, shellTools, skipUnlessWindows } from "./claude-sandbox.mjs";
import { makeSys } from "../src/sys.mjs";
import { loadSettingsFiles, shellFacts } from "../src/settings.mjs";
import { FIXED_ABSOLUTE_FROM, FIXED_BASH, checkBashValue, expectedTools, predictShell } from "../src/shell.mjs";
import { compareVersions } from "../src/binaries.mjs";
import * as W from "../src/winpath.mjs";

const fwd = (p) => String(p).replace(/\\/g, "/");
const root = process.env.SystemRoot || "C:\\Windows";
const SYSTEM_PATH = [path.win32.join(root, "System32"), root, path.win32.join(root, "System32", "Wbem")].join(";");
const HAS_DEFAULT_GIT = process.platform === "win32" && FIXED_BASH.some((p) => fs.existsSync(p));
const pf = process.env.ProgramW6432 || process.env.ProgramFiles || "C:\\Program Files";
const HAS_DEFAULT_PWSH = process.platform === "win32" && fs.existsSync(path.win32.join(pf, "PowerShell", "7", "pwsh.exe"));

/** Builds a row on the real disk and returns what the run needs. */
function build(row, label) {
  const sb = sandbox(label);
  const ctx = { root: fwd(path.join(sb.root, "layouts")), work: fwd(sb.work) };
  const { files, dirs } = rowFiles(row, ctx);
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });
  for (const f of files) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ""); }
  const s = settingsOf(row, ctx);
  if (s.user) put(sb.user, s.user);
  if (s.project) put(sb.project, s.project);
  if (s.local) put(sb.local, s.local);
  const env = envOf(row, ctx);
  env.Path = [...pathDirsOf(row, ctx), SYSTEM_PATH].join(";");
  return { sb, ctx, env };
}

/** What predictShell says for the environment a run had (the real machine, read through the real `sys`). */
function predictOn(sb, runEnv) {
  const env = { ...runEnv };
  const sys = makeSys({ env, cwd: sb.work, home: runEnv.USERPROFILE || sb.home });
  const settings = loadSettingsFiles(sys, { project: sb.work, registry: false });
  return predictShell(sys, { cwd: sb.work, facts: shellFacts(settings), version: process.platform === "win32" ? claudeInfo().number : undefined });
}

// the words of the debug log for a variable it ignores: from 2.1.333 a missing file and a path that is not a fixed absolute one share a message
const NOT_FOUND = () => (compareVersions(claudeInfo().number, FIXED_ABSOLUTE_FROM) < 0 ? "not found; falling back to auto-detection" : "not found, or not a fixed absolute path; falling back to auto-detection");

async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); }
  }));
  return results;
}

const applies = (row) => !row.defaultGit || (row.defaultGit === "present") === HAS_DEFAULT_GIT;

test("every row of the table: the binary lists the tools the table records, exits as it records, and took the bash.exe that the prediction names", { skip: skipUnlessWindows(), timeout: 1800000 }, async (t) => {
  const rows = ROWS.filter(applies);
  const outcomes = await pool(rows, 4, async (row) => {
    const { sb, env } = build(row, row.id.slice(0, 18));
    const run = await probeRun(sb, { env });
    const prediction = predictOn(sb, run.r.env);
    return { row, run, prediction };
  });
  const failures = [];
  for (const { row, run, prediction } of outcomes) {
    const said = `${row.id}: ${row.about}`;
    const exit = run.r.code === 0 ? 0 : 1;
    const expect = expectOf(row, claudeInfo().number);
    if (exit !== expect.exit) failures.push(`${said}: exit ${run.r.code}, the table says ${expect.exit} (${run.r.err.trim().split("\n")[0]})`);
    if (JSON.stringify(run.tools) !== JSON.stringify(expect.tools)) failures.push(`${said}: the first request lists ${JSON.stringify(run.tools)}, the table says ${JSON.stringify(expect.tools)}`);
    // the prediction, on the same machine, agrees with the binary
    if (JSON.stringify(expectedTools(prediction)) !== JSON.stringify(run.tools)) failures.push(`${said}: predictShell says ${JSON.stringify(expectedTools(prediction))}, the binary listed ${JSON.stringify(run.tools)}`);
    if ((prediction.fatal ? 1 : 0) !== exit) failures.push(`${said}: predictShell says exit ${prediction.fatal ? 1 : 0}, the binary exited ${run.r.code}`);
    // which bash.exe, and why a variable was ignored (the debug log of the binary)
    if (run.r.code === 0) {
      if (prediction.gitBash.path) {
        if (!run.debug.using || !W.same(run.debug.using, prediction.gitBash.path)) failures.push(`${said}: the binary took ${run.debug.using}, the prediction says ${prediction.gitBash.path}`);
      } else if (run.debug.using) failures.push(`${said}: the binary took ${run.debug.using}, the prediction found no Git Bash`);
      const step = prediction.gitBash.trail.find((s) => s.step === "variable");
      if (step && (step.state === "not-found" || step.state === "not-bash")) {
        const want = step.state === "not-found" ? NOT_FOUND() : "is not a bash/sh binary; falling back to auto-detection";
        if (!run.debug.warning || !run.debug.warning.endsWith(want)) failures.push(`${said}: the debug log says ${JSON.stringify(run.debug.warning)}, the prediction says the value ${step.state}`);
      } else if (step && step.state !== "valid" && run.debug.warning) failures.push(`${said}: the binary warned about a variable that is ${step.state}: ${run.debug.warning}`);
    }
  }
  t.diagnostic(`${rows.length} of ${ROWS.length} rows run on Claude Code ${claudeInfo().number}${HAS_DEFAULT_GIT ? " (Git at C:\\Program Files\\Git)" : " (no Git at C:\\Program Files\\Git)"}`);
  assert.deepEqual(failures, []);
});

test("the PowerShell tool's edition: the binary and findPowerShell agree for a pwsh on PATH, in ProgramW6432's PowerShell\\7, in .dotnet\\tools, and for Windows PowerShell", { skip: skipUnlessWindows(), timeout: 600000 }, async (t) => {
  const failures = [];
  for (const e of EDITIONS) {
    const row = { ...e, layouts: [], projectFiles: [], settings: {}, env: { ...(e.env || {}), CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" }, path: e.path || [] };
    const { sb, env } = build({ ...row, files: e.files }, `ed-${e.id}`.slice(0, 18));
    const run = await probeRun(sb, { env });
    const edition = editionOf(run.request);
    const prediction = predictOn(sb, run.r.env);
    if (edition !== prediction.powershell.edition) failures.push(`${e.id}: the tool says ${edition}, findPowerShell says ${prediction.powershell.edition}`);
    const wants = HAS_DEFAULT_PWSH && !e.core && !(e.env && e.env.ProgramW6432) ? "PowerShell 7+ (pwsh)" : e.edition;
    if (e.id === "default" || e.id === "powershell-on-path") { if (edition !== wants) failures.push(`${e.id}: the tool says ${edition}, expected ${wants}`); } else if (edition !== e.edition) failures.push(`${e.id}: the tool says ${edition}, expected ${e.edition}`);
  }
  t.diagnostic(`${EDITIONS.length} editions on Claude Code ${claudeInfo().number}${HAS_DEFAULT_PWSH ? " (PowerShell 7 at ProgramW6432)" : ""}`);
  assert.deepEqual(failures, []);
});

test("defaultShell changes nothing in the request: the same tools, the same system prompt, the same size, with each value it can have, in each state", { skip: skipUnlessWindows(), timeout: 900000 }, async (t) => {
  const plain = (r) => JSON.stringify(r).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>").replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?Z?/g, "<time>").replace(/cwd-e2e-dsh-[A-Za-z0-9]{6}/g, "<tmp>").replace(/\\\\/g, "/");
  const states = {
    "Git Bash only": { layouts: ["g1"], env: { CLAUDE_CODE_GIT_BASH_PATH: "{g1}/bin/bash.exe" }, applies: true },
    "both tools": { layouts: ["g1"], env: { CLAUDE_CODE_GIT_BASH_PATH: "{g1}/bin/bash.exe", CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" }, applies: true },
    "PowerShell only": { layouts: [], env: {}, applies: !HAS_DEFAULT_GIT },
  };
  let compared = 0;
  for (const [name, state] of Object.entries(states)) {
    if (!state.applies) continue;
    const base = build({ layouts: state.layouts, env: state.env, settings: {} }, "dsh");
    const without = await probeRun(base.sb, { env: base.env });
    for (const value of ["bash", "powershell", "cmd"]) {
      const withSetting = build({ layouts: state.layouts, env: state.env, settings: { user: { defaultShell: value } } }, "dsh");
      const run = await probeRun(withSetting.sb, { env: withSetting.env });
      assert.deepEqual(shellTools(run.request), shellTools(without.request), `${name}, defaultShell ${value}: the shell tools`);
      assert.equal(JSON.stringify(run.request.tools.map((x) => x.name)), JSON.stringify(without.request.tools.map((x) => x.name)), `${name}, ${value}: the tool list`);
      assert.equal(plain(run.request).length, plain(without.request).length, `${name}, defaultShell ${value}: the request has the same size`);
      compared++;
    }
  }
  t.diagnostic(`${compared} runs with defaultShell compared with the same state without it, on Claude Code ${claudeInfo().number}`);
  assert.ok(compared >= 6);
});

test("the Git of this machine, as PATH can put it: the binary and predictShell agree for ...\\Git\\cmd first and for ...\\Git\\mingw64\\bin first", { skip: skipUnlessWindows(), timeout: 600000 }, async (t) => {
  // the root of the Git for Windows that this machine has: from the git.exe files that where.exe lists
  const lines = makeSys().where("git", { cwd: process.cwd() }) || [];
  const roots = new Set();
  for (const l of lines) {
    const m = /^(.*)\\(?:cmd|mingw64\\bin|bin|usr\\bin)\\git\.exe$/i.exec(l);
    if (m && fs.existsSync(path.join(m[1], "bin", "bash.exe"))) roots.add(m[1]);
  }
  const realRoot = [...roots][0];
  if (!realRoot) { t.diagnostic("no Git for Windows found through where.exe: skipped"); return; }
  const cases = [
    { id: "cmd-first", dirs: [path.join(realRoot, "cmd")], found: true },
    { id: "mingw-first", dirs: [path.join(realRoot, "mingw64", "bin"), path.join(realRoot, "cmd")], found: HAS_DEFAULT_GIT },
    { id: "mingw-only", dirs: [path.join(realRoot, "mingw64", "bin")], found: HAS_DEFAULT_GIT },
  ];
  for (const c of cases) {
    const sb = sandbox(`real-${c.id}`.slice(0, 18));
    const env = { Path: [...c.dirs, SYSTEM_PATH].join(";") };
    const run = await probeRun(sb, { env });
    const prediction = predictOn(sb, run.r.env);
    assert.deepEqual(run.tools, expectedTools(prediction), `${c.id}: the binary and the prediction`);
    assert.equal(run.tools.includes("Bash"), c.found, `${c.id}: Git Bash at ${realRoot} is ${c.found ? "" : "not "}found`);
  }
  t.diagnostic(`Git for Windows at ${realRoot}${HAS_DEFAULT_GIT ? " (the default place: found through the fixed path whatever PATH says)" : " (not the default place: found only when git.exe is the first line of where git and sits in a folder one below the root)"}`);
});

test("the binary says why: a variable it ignores is named in the debug log with its reason, and a missing Git Bash is named", { skip: skipUnlessWindows(), timeout: 300000 }, async () => {
  const none = build({ layouts: [], env: {}, settings: {} }, "dbg-none");
  const a = await probeRun(none.sb, { env: none.env });
  if (!HAS_DEFAULT_GIT) { assert.equal(a.debug.notFound, true); assert.equal(a.debug.using, null); } else assert.ok(a.debug.using);
  const bad = build({ layouts: ["g1"], env: { CLAUDE_CODE_GIT_BASH_PATH: "{g1}/git-bash.exe" }, settings: {} }, "dbg-bad");
  const b = await probeRun(bad.sb, { env: bad.env });
  assert.match(b.debug.warning, /is not a bash\/sh binary; falling back to auto-detection$/);
  const missing = build({ layouts: ["g1"], env: { CLAUDE_CODE_GIT_BASH_PATH: "{g1}/nope/bash.exe" }, settings: {} }, "dbg-missing");
  const c = await probeRun(missing.sb, { env: missing.env });
  assert.ok(c.debug.warning.endsWith(NOT_FOUND()), `the debug log says ${JSON.stringify(c.debug.warning)}, expected it to end in ${NOT_FOUND()}`);
  // the value is checked as written: the check of the tool says the same thing for the same value
  assert.equal(checkBashValue(path.join(bad.sb.root, "layouts", "g1", "git-bash.exe"), makeSys()).state, "not-bash");
});

test("the spellings of the variable that exist on disk: an absolute path as Windows says it is taken on every version; a relative or drive-relative one only up to 2.1.332 (the debug log then says \"not found, or not a fixed absolute path\")", { skip: skipUnlessWindows(), timeout: 900000 }, async (t) => {
  const NUMBER = claudeInfo().number;
  const refusedNow = compareVersions(NUMBER, FIXED_ABSOLUTE_FROM) >= 0;
  const kinds = [];
  const make = (id, about, valueOf, { absolute, predict = true }) => kinds.push({ id, about, valueOf, absolute, predict });
  const winOf = (p) => String(p).replace(/\//g, "\\");
  make("abs-back", "absolute, back slashes", (g) => winOf(path.join(g, "bin", "bash.exe")), { absolute: true });
  make("abs-fwd", "absolute, forward slashes", (g) => fwd(path.join(g, "bin", "bash.exe")), { absolute: true });
  make("abs-dotdot", "absolute with .. in it", (g) => winOf(path.join(g, "bin", "x")) + "\\..\\bash.exe", { absolute: true });
  make("extended", "extended \\\\?\\C:\\...", (g) => "\\\\?\\" + winOf(path.join(g, "bin", "bash.exe")), { absolute: true });
  make("rooted", "rooted, no drive (\\Users\\...)", (g) => winOf(path.join(g, "bin", "bash.exe")).slice(2), { absolute: true, predict: false });
  make("unc", "UNC (\\\\localhost\\C$\\...)", (g) => { const p = winOf(path.join(g, "bin", "bash.exe")); return `\\\\localhost\\${p[0]}$${p.slice(2)}`; }, { absolute: true, predict: false });
  make("rel", "relative: bin\\bash.exe", () => "bin\\bash.exe", { absolute: false });
  make("rel-dot", "relative: .\\bin\\bash.exe", () => ".\\bin\\bash.exe", { absolute: false });
  make("rel-fwd", "relative: bin/bash.exe", () => "bin/bash.exe", { absolute: false });
  make("bare", "a bare bash.exe", () => "bash.exe", { absolute: false });
  make("rel-dotdot", "relative with ..", (g, work) => winOf(path.relative(work, path.join(g, "bin", "bash.exe"))), { absolute: false });
  make("drive-rel", "drive-relative: C:bash.exe", (g, work) => `${work[0]}:bash.exe`, { absolute: false });
  const failures = [];
  const seen = [];
  await pool(kinds, 4, async (k) => {
    const sb = sandbox(`sp-${k.id}`.slice(0, 18));
    const g = path.join(sb.root, "layouts", "g1");
    fs.mkdirSync(path.join(g, "bin"), { recursive: true });
    fs.writeFileSync(path.join(g, "bin", "bash.exe"), "");
    fs.mkdirSync(path.join(sb.work, "bin"), { recursive: true });
    fs.writeFileSync(path.join(sb.work, "bin", "bash.exe"), "");
    fs.writeFileSync(path.join(sb.work, "bash.exe"), "");
    const value = k.valueOf(g, sb.work);
    if (k.id === "unc" && !fs.existsSync(value)) { seen.push(`${k.id}: skipped (the administrative share is not reachable here)`); return; }
    const run = await probeRun(sb, { env: { CLAUDE_CODE_GIT_BASH_PATH: value, Path: SYSTEM_PATH, CLAUDE_CODE_USE_POWERSHELL_TOOL: "1" } });
    const taken = !k.absolute && refusedNow ? false : true;
    const said = `${k.about} (${value}) on Claude Code ${NUMBER}`;
    if (run.r.code !== 0) { failures.push(`${said}: exit ${run.r.code}`); return; }
    // a machine with Git at its usual place finds Git Bash there when the value is refused: then the tools do not tell, the file the binary took does
    if (!HAS_DEFAULT_GIT && run.tools.includes("Bash") !== taken) failures.push(`${said}: the tools are ${JSON.stringify(run.tools)}, the value should be ${taken ? "taken" : "refused"}`);
    if ((run.debug.using === value) !== taken) failures.push(`${said}: the binary took ${JSON.stringify(run.debug.using)}, the value should be ${taken ? "taken" : "refused"}`);
    if (!taken && run.debug.warning === null) failures.push(`${said}: no warning in the debug log`);
    if (!taken && run.debug.warning !== null && !run.debug.warning.endsWith(NOT_FOUND())) failures.push(`${said}: the debug log says ${JSON.stringify(run.debug.warning)}`);
    if (taken && run.debug.warning !== null) failures.push(`${said}: a value that was taken is warned about: ${run.debug.warning}`);
    if (k.predict) {
      const prediction = predictOn(sb, run.r.env);
      if (Boolean(prediction.gitBash.how === "variable") !== taken) failures.push(`${said}: the prediction says Git Bash was ${prediction.gitBash.how === "variable" ? "" : "not "}taken from the variable`);
    }
    seen.push(`${k.id}: ${taken ? "taken" : "refused"}`);
  });
  t.diagnostic(`on Claude Code ${NUMBER}: ${seen.sort().join("; ")}`);
  assert.deepEqual(failures, []);
});

test("the fake Git trees: where.exe, run by the binary, prints what the pretend machine says it prints", { skip: skipUnlessWindows(), timeout: 120000 }, () => {
  // a row's PATH, read through the real sys: the lines of `where git` are the git.exe files in the order of PATH
  const row = ROWS.find((r) => r.id === "path-order-mingw-first");
  const { sb, env: rowEnv } = build(row, "where-order");
  const env = { ...process.env };
  for (const [k, v] of Object.entries(rowEnv)) setVar(env, k, v);
  const sys = makeSys({ env, cwd: sb.work, home: sb.home });
  const lines = sys.where("git", { cwd: sb.work, env });
  assert.equal(lines.length, 2);
  assert.match(lines[0], /g2\\mingw64\\bin\\git\.exe$/);
  assert.match(lines[1], /g1\\cmd\\git\.exe$/);
  assert.equal(setVar({}, "PATH", "x").PATH, "x");
  const w = fill("{g1}/cmd", { root: "C:/t", work: "C:/w" });
  assert.equal(w, "C:/t/g1/cmd");
});
