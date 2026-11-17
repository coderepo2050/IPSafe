#!/usr/bin/env node
/**
 * Runs a module's unit tests and keeps a dated record of the run.
 *
 *   npm run test:report                    all modules (guardrails, chat, costing, classification)
 *   npm run test:guardrails:report         one module (also :chat / :costing / :classification)
 *
 * Options (after `--`):
 *   --suite <id|all>        which module(s); default all
 *   --fragment-dir <dir>    also write <id>.html without <html>/<head> wrappers
 *                           (for publishing the report as a web page)
 *   --no-pdf                skip the PDF (needs Edge or Chrome installed)
 *
 * Writes to FixSummary/test-reports/<id>/:
 *   runs/<timestamp>/report.html   the report for this run (open in a browser)
 *   runs/<timestamp>/report.pdf    the same report as a PDF, for email / attachments
 *   runs/<timestamp>/junit.xml     standard JUnit XML (CI tools, Azure DevOps)
 *   runs/<timestamp>/results.json  raw results
 *   latest.html / latest.pdf       copies of the newest report
 *   history.json                   one summary line per run (feeds the trend table)
 *
 * Exit code is non-zero when any test failed, so CI still fails on a red run.
 */
import { spawnSync, execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PRODUCT = "TCS AI Context Builder";

/** Requirement result labels in the coverage table. */
const PILL = {
  passed: "Passed",
  failed: "Failed",
  none: "No unit test",
  dropped: "Dropped",
};

/** One entry per module. `docs` are read in order; later docs can drop earlier requirements. */
const SUITES = {
  guardrails: {
    title: "Guardrails V1",
    lede:
      "Automated unit tests for the guardrails changes: policy editor, catalog admin, test page, guardrail feed and the guardrail messages on the search screens.",
    idPrefixes: ["GRD"],
    docs: ["FixSummary/requirements/guardrails/GUARDRAILS_HANDOVER_REQUIREMENTS.md"],
    files: [
      "client/src/lib/guardrailResponse.test.ts",
      "client/src/pages/guardrails/guardrailsTable.test.ts",
      "client/src/pages/guardrails/guardrailsCatalog.test.ts",
      "client/src/pages/guardrails/guardrailsApi.test.ts",
    ],
  },
  chat: {
    title: "Chat Module V1",
    lede:
      "Automated unit tests for the Knowledge Assistant chat: Chat Admin rules, demo-user sign-in and lockout, password and token security, and document-level security on search.",
    idPrefixes: ["AR", "AU", "KA", "SR"],
    docs: ["../FixSummary/ChatApplication/CHAT_V1_REQUIREMENTS.md"],
    files: [
      "shared/principals.test.ts",
      "server/chat/chatRules.test.ts",
      "server/chat/crypto.test.ts",
      "server/chat/chatAuth.test.ts",
    ],
  },
  costing: {
    title: "FinOps Costing V1",
    lede:
      "Automated unit tests for the FinOps Costing page (usage only, no money): filters, Pipeline / Search split, usage-over-time chart, labels, and the new API Logs columns.",
    idPrefixes: ["COST", "LOGS"],
    docs: [
      "FixSummary/requirements/costing/COSTING_V1_REQUIREMENTS.md",
      "FixSummary/requirements/costing/COSTING_V1_HANDOVER_DELTA.md",
    ],
    files: ["client/src/pages/costing/lib/costing.test.ts"],
  },
  handover: {
    title: "Backend Handover 2026-10-07",
    lede:
      "Automated unit tests for the frontend changes from the 2026-10-07 backend handover: security questions, retrigger recovery, machine-account grants, document-security labels, the degraded search notice, retrieval-evaluation screens and the graph_scope picker.",
    idPrefixes: ["HO"],
    docs: ["FixSummary/requirements/userprofile/FRONTEND_CHANGE_BREAKDOWN.md"],
    files: [
      "client/src/lib/securityQuestions.test.ts",
      "client/src/lib/retrigger.test.ts",
      "client/src/lib/accessGrants.test.ts",
      "client/src/lib/searchSignals.test.ts",
      "client/src/lib/evaluationMetrics.test.ts",
      "client/src/lib/catalogAndRoles.test.ts",
    ],
  },
  classification: {
    title: "Content Classification V1",
    lede:
      "Automated unit tests for Content Classification profiles: loading and saving profiles, client-side validation (the backend accepts almost any config), catalog-driven editors, runtime test status, error messages, V1 scope switches and the BFF allow-list.",
    idPrefixes: ["CLF"],
    docs: ["FixSummary/requirements/classification/CONTENT_CLASSIFICATION_V1_REQUIREMENTS.md"],
    files: ["client/src/pages/classification/lib/classification.test.ts"],
  },
};

// ── CLI ─────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const suiteArg = opt("--suite") ?? "all";
const fragmentDir = opt("--fragment-dir") ? resolve(opt("--fragment-dir")) : null;
const wantPdf = !args.includes("--no-pdf");
const ids = suiteArg === "all" ? Object.keys(SUITES) : suiteArg.split(",");
for (const id of ids) {
  if (!SUITES[id]) {
    console.error(`Unknown suite "${id}". Use one of: ${Object.keys(SUITES).join(", ")}, all`);
    process.exit(2);
  }
}

const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");
const browser = wantPdf ? findBrowser() : null;
if (wantPdf && !browser) console.warn("⚠ No Edge or Chrome found — skipping PDF output.");

let anyFailed = false;
const lines = [];
for (const id of ids) {
  const r = runSuite(id, SUITES[id]);
  if (r.summary.result !== "passed") anyFailed = true;
  lines.push(r);
}

console.log("\n────────────────────────────────────────");
for (const { id, summary: s, reportPath, pdfPath } of lines) {
  console.log(
    `${s.result === "passed" ? "✔" : "✗"} ${SUITES[id].title}: ${s.passed}/${s.tests} passed · ` +
      `${s.requirementsCovered}/${s.requirementsTotal} requirements with tests`,
  );
  console.log(`    ${rel(reportPath)}${pdfPath ? `\n    ${rel(pdfPath)}` : ""}`);
}
process.exit(anyFailed ? 1 : 0);

// ── One suite ───────────────────────────────────────────────────────────────

function runSuite(id, suite) {
  const now = new Date();
  const stamp = now.toISOString().replace(/[:T]/g, "-").replace(/\..+$/, "");
  const outDir = join(ROOT, "FixSummary", "test-reports", id);
  const runDir = join(outDir, "runs", stamp);
  mkdirSync(runDir, { recursive: true });

  console.log(`\n▶ ${suite.title} — running ${suite.files.length} test file(s)`);
  const junitPath = join(runDir, "junit.xml");
  const jsonPath = join(runDir, "results.json");
  const reporter = pathToFileURL(join(ROOT, "scripts", "test-report", "json-reporter.mjs")).href;
  const tsxCli = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");

  const t0 = Date.now();
  const run = spawnSync(
    process.execPath,
    [
      tsxCli,
      "--test",
      "--test-reporter=spec", "--test-reporter-destination=stdout",
      "--test-reporter=junit", `--test-reporter-destination=${junitPath}`,
      `--test-reporter=${reporter}`, `--test-reporter-destination=${jsonPath}`,
      ...suite.files,
    ],
    { cwd: ROOT, stdio: "inherit" },
  );
  const wallMs = Date.now() - t0;

  const results = existsSync(jsonPath)
    ? JSON.parse(readFileSync(jsonPath, "utf8"))
    : { roots: [] };

  const flat = [];
  (function walk(nodes, trail) {
    for (const n of nodes) {
      if (n.type === "test") flat.push({ ...n, trail });
      walk(n.children, n.type === "suite" ? [...trail, n.name] : trail);
    }
  })(results.roots, []);
  const suites = [];
  (function walkSuites(nodes) {
    for (const n of nodes) if (n.type === "suite") { suites.push(n); walkSuites(n.children); }
  })(results.roots);
  const count = (s) => flat.filter((t) => t.status === s).length;

  const summary = {
    runAt: now.toISOString(),
    stamp,
    tests: flat.length,
    passed: count("passed"),
    failed: count("failed"),
    skipped: count("skipped") + count("todo"),
    suites: suites.length,
    durationMs: wallMs,
    ...gitInfo(),
    runBy: runner(),
    node: process.version,
    os: `${os.type()} ${os.release()}`,
  };
  summary.result = summary.failed === 0 && summary.tests > 0 && run.status === 0 ? "passed" : "failed";

  // Requirement coverage
  const requirements = readRequirements(suite);
  for (const t of flat) t.ids = idsFor(t, suite.idPrefixes);
  const coverage = requirements.map((r) => {
    const tests = flat.filter((t) => t.ids.includes(r.id));
    const status = r.dropped
      ? "dropped"
      : tests.length === 0
        ? "none"
        : tests.some((t) => t.status === "failed")
          ? "failed"
          : "passed";
    return { ...r, tests: tests.length, status };
  });
  const inScope = coverage.filter((c) => c.status !== "dropped");
  summary.requirementsTotal = inScope.length;
  summary.requirementsCovered = inScope.filter((c) => c.status === "passed" || c.status === "failed").length;
  summary.requirementsDropped = coverage.length - inScope.length;

  // History
  const historyPath = join(outDir, "history.json");
  const history = existsSync(historyPath) ? JSON.parse(readFileSync(historyPath, "utf8")) : [];
  history.push(summary);
  writeFileSync(historyPath, JSON.stringify(history, null, 2));

  // Report (HTML + PDF)
  const ctx = { suite, summary, coverage, roots: results.roots, history };
  const reportPath = join(runDir, "report.html");
  writeFileSync(reportPath, wrapDocument(renderReport(ctx)));
  copyFileSync(reportPath, join(outDir, "latest.html"));

  let pdfPath = null;
  if (browser) {
    pdfPath = join(runDir, "report.pdf");
    if (printPdf(wrapDocument(renderReport({ ...ctx, forPrint: true }), "light"), pdfPath)) {
      copyFileSync(pdfPath, join(outDir, "latest.pdf"));
    } else {
      pdfPath = null;
    }
  }

  if (fragmentDir) {
    mkdirSync(fragmentDir, { recursive: true });
    writeFileSync(join(fragmentDir, `${id}.html`), renderReport(ctx));
  }
  return { id, summary, reportPath, pdfPath };
}

// ── helpers ─────────────────────────────────────────────────────────────────

function sh(cmd) {
  try {
    return execSync(cmd, { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

function gitInfo() {
  const status = sh("git status --porcelain");
  return {
    commit: sh("git rev-parse --short HEAD") || "unknown",
    commitSubject: sh("git log -1 --pretty=%s"),
    branch: sh("git rev-parse --abbrev-ref HEAD") || "unknown",
    uncommittedChanges: status ? status.split("\n").length : 0,
  };
}

function runner() {
  return sh("git config user.name") || os.userInfo().username;
}

function findBrowser() {
  const candidates = [
    process.env.REPORT_BROWSER,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? null;
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Print an HTML document to PDF with a headless browser. */
function printPdf(html, pdfPath) {
  const tmp = mkdtempSync(join(os.tmpdir(), "cb-report-"));
  try {
    const src = join(tmp, "report.html");
    writeFileSync(src, html);
    spawnSync(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        `--user-data-dir=${join(tmp, "profile")}`,
        "--no-pdf-header-footer",
        "--virtual-time-budget=8000",
        `--print-to-pdf=${pdfPath}`,
        pathToFileURL(src).href,
      ],
      { stdio: "ignore", timeout: 90_000 },
    );
    // Edge's launcher can exit before the PDF is flushed: wait until the file
    // exists and its size has stopped changing (max ~30 s).
    let last = -1;
    for (let i = 0; i < 60; i++) {
      const size = existsSync(pdfPath) ? statSync(pdfPath).size : -1;
      if (size > 0 && size === last) return true;
      last = size;
      sleep(500);
    }
    return existsSync(pdfPath) && statSync(pdfPath).size > 0;
  } finally {
    try {
      rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      /* the browser may still hold its profile folder; the OS temp cleaner removes it */
    }
  }
}

/**
 * Requirement rows from the suite's docs:
 *   | ID | Requirement |               → a requirement (first occurrence wins)
 *   | ID | Old text | **Drop.** … |    → marks that requirement as dropped by a later decision
 */
function readRequirements(suite) {
  const prefix = suite.idPrefixes.join("|");
  const two = new RegExp(`^\\|\\s*((?:${prefix})-\\d+)\\s*\\|\\s*(.+?)\\s*\\|\\s*$`);
  const three = new RegExp(`^\\|\\s*((?:${prefix})-\\d+)\\s*\\|\\s*(.+?)\\s*\\|\\s*(.+?)\\s*\\|\\s*$`);
  const seen = new Map();
  for (const doc of suite.docs) {
    const path = join(ROOT, doc);
    if (!existsSync(path)) {
      console.warn(`⚠ Requirements doc not found: ${doc}`);
      continue;
    }
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const t = three.exec(line);
      // "**Drop.** …" removes the requirement; "**Drop** the X column" only changes it.
      if (t && /\*\*Drop\.\*\*/.test(t[3])) {
        const row = seen.get(t[1]);
        if (row) Object.assign(row, { dropped: true, note: clean(t[3]) });
        continue;
      }
      const m = two.exec(line);
      if (m && !seen.has(m[1])) seen.set(m[1], { id: m[1], text: clean(m[2]), doc: doc.split("/").pop() });
    }
  }
  return [...seen.values()].sort((a, b) => {
    const [pa, na] = a.id.split("-");
    const [pb, nb] = b.id.split("-");
    return suite.idPrefixes.indexOf(pa) - suite.idPrefixes.indexOf(pb) || Number(na) - Number(nb);
  });
}

function clean(s) {
  return s.replace(/`/g, "").replace(/\*\*/g, "").trim();
}

/** GRD-14, GRD-20/21, COST-10..12 → ids. A test with no id inherits its group's. */
function parseIds(text, prefixes) {
  const out = [];
  const re = new RegExp(`\\b(${prefixes.join("|")})-(\\d+)(?:(\\.\\.|\\/)(\\d+))?`, "g");
  let m;
  while ((m = re.exec(text))) {
    const [, p, a, sep, b] = m;
    const width = a.length;
    const push = (n) => out.push(`${p}-${String(n).padStart(width, "0")}`);
    if (sep === "..") for (let n = Number(a); n <= Number(b); n++) push(n);
    else { push(Number(a)); if (sep === "/") push(Number(b)); }
  }
  return out;
}

function idsFor(test, prefixes) {
  const own = parseIds(test.name, prefixes);
  if (own.length) return own;
  for (let i = test.trail.length - 1; i >= 0; i--) {
    const inherited = parseIds(test.trail[i], prefixes);
    if (inherited.length) return inherited;
  }
  return [];
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function fmtMs(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}

function fmtDate(iso) {
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Full standalone document: title, fonts and styles go to <head>, the page to <body>. */
function wrapDocument(fragment, theme) {
  const split = fragment.indexOf('<div class="page">');
  return `<!doctype html>
<html lang="en"${theme ? ` data-theme="${theme}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${fragment.slice(0, split)}</head>
<body>
${fragment.slice(split)}</body>
</html>
`;
}

function statusMark(status) {
  const label = { passed: "Passed", failed: "Failed", skipped: "Skipped", todo: "To do" }[status] ?? status;
  return `<span class="mark mark-${esc(status)}" aria-label="${label}">${status === "passed" ? "✓" : status === "failed" ? "✕" : "–"}</span>`;
}

function renderSuite(node, depth, expandAll) {
  if (node.type === "test") {
    return `<li class="test">
      ${statusMark(node.status)}
      <span class="test-name">${esc(node.name)}</span>
      <span class="dur">${fmtMs(node.durationMs)}</span>
      ${node.error ? `<pre class="err">${esc(node.error)}</pre>` : ""}
    </li>`;
  }
  const tests = [];
  (function all(n) { for (const c of n.children) c.type === "test" ? tests.push(c) : all(c); })(node);
  const failed = tests.filter((t) => t.status === "failed").length;
  return `<details class="suite" ${expandAll || failed || depth === 0 ? "open" : ""}>
    <summary>
      ${statusMark(failed ? "failed" : "passed")}
      <span class="suite-name">${esc(node.name)}</span>
      <span class="suite-count">${tests.length - failed}/${tests.length}</span>
    </summary>
    <ul>${node.children.map((c) => renderSuite(c, depth + 1, expandAll)).join("")}</ul>
  </details>`;
}

function renderReport({ suite, summary: s, coverage, roots, history, forPrint = false }) {
  const passed = s.result === "passed";
  const recent = history.slice(-15).reverse();
  const files = new Map();
  for (const r of roots) {
    const key = r.file ? rel(fileURLToPathSafe(r.file)) : "tests";
    (files.get(key) ?? files.set(key, []).get(key)).push(r);
  }
  const pct = s.requirementsTotal ? Math.round((s.requirementsCovered / s.requirementsTotal) * 100) : 0;
  const docNames = suite.docs.map((d) => d.split("/").pop());

  return `<title>${esc(suite.title)} Test Evidence</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap">
<style>
  :root {
    --ground: #f3f5f8; --surface: #ffffff; --ink: #172033; --muted: #5a6478; --line: #dde3ec;
    --accent: #2450c8; --pass: #1d7f4e; --pass-bg: #e5f3eb; --fail: #b8322b; --fail-bg: #fbe8e6;
    --idle: #6e7890; --idle-bg: #eef1f5; --drop: #8a6a1f; --drop-bg: #f7efd9; --code: #f0f3f8;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      color-scheme: dark;
      --ground: #0f1420; --surface: #161d2b; --ink: #e6eaf2; --muted: #9aa4b8; --line: #2a3344;
      --accent: #86a6ff; --pass: #5bc98c; --pass-bg: #12301f; --fail: #ff8a80; --fail-bg: #3a1614;
      --idle: #8a93a6; --idle-bg: #1e2635; --drop: #e3c275; --drop-bg: #33290f; --code: #1c2433;
    }
  }
  :root[data-theme="dark"] {
    color-scheme: dark;
    --ground: #0f1420; --surface: #161d2b; --ink: #e6eaf2; --muted: #9aa4b8; --line: #2a3344;
    --accent: #86a6ff; --pass: #5bc98c; --pass-bg: #12301f; --fail: #ff8a80; --fail-bg: #3a1614;
    --idle: #8a93a6; --idle-bg: #1e2635; --drop: #e3c275; --drop-bg: #33290f; --code: #1c2433;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--ground); color: var(--ink);
    font: 15px/1.55 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
    padding-inline: 16px; padding-block: 32px 48px;
  }
  .page { max-width: 1040px; margin: 0 auto; display: grid; gap: 28px; }
  .mono, code, .dur, .num { font-family: "IBM Plex Mono", ui-monospace, Consolas, monospace; }
  .num, td, .dur { font-variant-numeric: tabular-nums; }
  h1, h2 { text-wrap: balance; margin: 0; }
  h1 { font-size: 28px; line-height: 1.2; font-weight: 700; letter-spacing: -0.01em; }
  h2 { font-size: 17px; font-weight: 600; }
  .eyebrow { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  .lede { color: var(--muted); max-width: 65ch; margin: 6px 0 0; }

  header.top { display: grid; grid-template-columns: 1fr auto; gap: 20px; align-items: start; }
  .stamp {
    border: 2px solid currentColor; border-radius: 6px; padding: 8px 14px; text-align: center;
    font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; font-size: 14px; transform: rotate(-2deg);
  }
  .stamp small { display: block; font-size: 11px; font-weight: 500; letter-spacing: 0.04em; text-transform: none; }
  .stamp.passed { color: var(--pass); background: var(--pass-bg); }
  .stamp.failed { color: var(--fail); background: var(--fail-bg); }

  .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 1px; background: var(--line);
    border: 1px solid var(--line); border-radius: 8px; overflow: hidden; margin: 0; }
  .meta div { background: var(--surface); padding: 10px 14px; min-width: 0; }
  .meta dt { font-size: 12px; color: var(--muted); }
  .meta dd { margin: 2px 0 0; font-weight: 500; overflow-wrap: anywhere; }

  .figures { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; }
  .figure { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }
  .figure .num { font-size: 26px; font-weight: 500; line-height: 1.1; }
  .figure .num small { font-size: 15px; color: var(--muted); }
  .figure .lbl { font-size: 12px; color: var(--muted); }
  .figure.good .num { color: var(--pass); }
  .figure.bad .num { color: var(--fail); }
  .bar { height: 6px; border-radius: 3px; background: var(--idle-bg); margin-top: 8px; overflow: hidden; }
  .bar span { display: block; height: 100%; background: var(--accent); }

  section { display: grid; gap: 12px; }
  .section-head { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: baseline; justify-content: space-between; }
  .section-head p { margin: 0; color: var(--muted); font-size: 13px; }
  .table-wrap { overflow-x: auto; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font-size: 12px; font-weight: 600; color: var(--muted); letter-spacing: 0.04em; text-transform: uppercase; background: var(--ground); white-space: nowrap; }
  tr:last-child td { border-bottom: 0; }
  td.id { font-family: "IBM Plex Mono", ui-monospace, monospace; white-space: nowrap; font-weight: 500; }
  td.r, th.r { text-align: right; }
  tr.is-dropped td { color: var(--muted); }
  .why { display: block; font-size: 12px; color: var(--drop); margin-top: 2px; }

  .pill { display: inline-block; padding: 1px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
  .pill.passed { color: var(--pass); background: var(--pass-bg); }
  .pill.failed { color: var(--fail); background: var(--fail-bg); }
  .pill.none { color: var(--idle); background: var(--idle-bg); font-weight: 500; }
  .pill.dropped { color: var(--drop); background: var(--drop-bg); font-weight: 500; }

  .file { display: grid; gap: 8px; }
  .file > h3 { margin: 0; font-size: 13px; font-weight: 500; color: var(--muted); font-family: "IBM Plex Mono", ui-monospace, monospace; overflow-wrap: anywhere; }
  details.suite { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; }
  details.suite details.suite { border: 0; border-top: 1px solid var(--line); border-radius: 0; }
  details.suite > summary { list-style: none; cursor: pointer; display: flex; gap: 10px; align-items: center; padding: 10px 14px; font-weight: 600; }
  details.suite > summary::-webkit-details-marker { display: none; }
  details.suite > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .suite-name { flex: 1; min-width: 0; }
  .suite-count { font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 13px; color: var(--muted); font-weight: 400; }
  details.suite ul { list-style: none; margin: 0; padding: 0 14px 10px 14px; }
  li.test { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: baseline; padding: 5px 0; border-top: 1px dashed var(--line); font-size: 14px; }
  .dur { font-size: 12px; color: var(--muted); }
  .mark { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; font-size: 11px; font-weight: 700; flex: none; }
  .mark-passed { color: var(--pass); background: var(--pass-bg); }
  .mark-failed { color: var(--fail); background: var(--fail-bg); }
  .mark-skipped, .mark-todo { color: var(--idle); background: var(--idle-bg); }
  pre.err { grid-column: 2 / -1; margin: 4px 0 0; padding: 8px 10px; background: var(--fail-bg); color: var(--fail); border-radius: 6px; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }

  .note { font-size: 13px; color: var(--muted); max-width: 75ch; margin: 0; }
  footer { border-top: 1px solid var(--line); padding-top: 16px; display: grid; gap: 6px; font-size: 13px; color: var(--muted); }
  code { background: var(--code); padding: 1px 6px; border-radius: 4px; font-size: 12.5px; }

  @media (max-width: 560px) {
    header.top { grid-template-columns: 1fr; }
    .stamp { justify-self: start; }
    h1 { font-size: 23px; }
  }
  @media print {
    @page { size: A4; margin: 14mm 12mm; }
    body { background: #fff; padding: 0; font-size: 12px; }
    .page { gap: 18px; max-width: none; }
    .stamp { transform: none; }
    .figure, .table-wrap, details.suite, .meta { break-inside: avoid; }
    tr, li.test { break-inside: avoid; }
    h2 { break-after: avoid; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>

<div class="page">
  <header class="top">
    <div>
      <div class="eyebrow">${PRODUCT} · Unit test report</div>
      <h1>${esc(suite.title)} Test Evidence</h1>
      <p class="lede">${esc(suite.lede)} Each test is checked against the requirement IDs in the requirements document.</p>
    </div>
    <div class="stamp ${passed ? "passed" : "failed"}">${passed ? "All passed" : "Failures"}<small>${fmtDate(s.runAt)}</small></div>
  </header>

  <dl class="meta">
    <div><dt>Run on</dt><dd>${fmtDate(s.runAt)}</dd></div>
    <div><dt>Run by</dt><dd>${esc(s.runBy)}</dd></div>
    <div><dt>Branch</dt><dd class="mono">${esc(s.branch)}</dd></div>
    <div><dt>Commit</dt><dd><span class="mono">${esc(s.commit)}</span>${s.uncommittedChanges ? ` <span class="pill none">+${s.uncommittedChanges} uncommitted</span>` : ""}</dd></div>
    <div><dt>Environment</dt><dd>Node ${esc(s.node)} · ${esc(s.os)}</dd></div>
  </dl>

  <div class="figures">
    <div class="figure"><div class="num">${s.tests}</div><div class="lbl">Tests run</div></div>
    <div class="figure good"><div class="num">${s.passed}</div><div class="lbl">Passed</div></div>
    <div class="figure ${s.failed ? "bad" : ""}"><div class="num">${s.failed}</div><div class="lbl">Failed</div></div>
    <div class="figure"><div class="num">${s.suites}</div><div class="lbl">Test groups</div></div>
    <div class="figure"><div class="num">${fmtMs(s.durationMs)}</div><div class="lbl">Duration</div></div>
    <div class="figure">
      <div class="num">${s.requirementsCovered}<small> / ${s.requirementsTotal}</small></div>
      <div class="lbl">Requirements with tests${s.requirementsDropped ? ` (${s.requirementsDropped} dropped not counted)` : ""}</div>
      <div class="bar"><span style="width:${pct}%"></span></div>
    </div>
  </div>

  <section>
    <div class="section-head">
      <h2>Requirement coverage</h2>
      <p>From ${docNames.map((d) => `<span class="mono">${esc(d)}</span>`).join(" and ")}</p>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>ID</th><th>Requirement</th><th class="r">Tests</th><th>Result</th></tr></thead>
        <tbody>
          ${coverage.map((c) => `<tr class="${c.status === "dropped" ? "is-dropped" : ""}">
            <td class="id">${esc(c.id)}</td>
            <td>${esc(c.text)}${c.status === "dropped" && c.note ? `<span class="why">${esc(c.note)}</span>` : ""}</td>
            <td class="r num">${c.tests || "—"}</td>
            <td><span class="pill ${c.status}">${PILL[c.status]}</span></td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
    <p class="note">"No unit test" means the requirement is about screen layout or wording, is enforced by the
      TypeScript build, or needs the live backend. These are checked in the running app instead.
      ${s.requirementsDropped ? `"Dropped" requirements were removed by a later decision and are not counted.` : ""}</p>
  </section>

  <section>
    <div class="section-head">
      <h2>Results by test group</h2>
      <p>${s.passed} of ${s.tests} passed</p>
    </div>
    ${[...files].map(([file, nodes]) => `<div class="file"><h3>${esc(file)}</h3>${nodes.map((n) => renderSuite(n, 0, forPrint)).join("")}</div>`).join("")}
  </section>

  <section>
    <div class="section-head">
      <h2>Run history</h2>
      <p>Last ${recent.length} run${recent.length === 1 ? "" : "s"}, newest first</p>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Run on</th><th>By</th><th>Commit</th><th class="r">Tests</th><th class="r">Passed</th><th class="r">Failed</th><th class="r">Duration</th><th>Result</th></tr></thead>
        <tbody>
          ${recent.map((h) => `<tr>
            <td>${fmtDate(h.runAt)}</td>
            <td>${esc(h.runBy)}</td>
            <td class="mono">${esc(h.commit)}${h.uncommittedChanges ? "*" : ""}</td>
            <td class="r num">${h.tests}</td>
            <td class="r num">${h.passed}</td>
            <td class="r num">${h.failed}</td>
            <td class="r num">${fmtMs(h.durationMs)}</td>
            <td><span class="pill ${h.result}">${h.result === "passed" ? "Passed" : "Failed"}</span></td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
    <p class="note">* the run included changes that were not yet committed.</p>
  </section>

  <footer>
    <div>Re-run: <code>npm run test:report</code> in the <span class="mono">frontend</span> folder (all modules), or <code>npm run test:${esc(Object.keys(SUITES).find((k) => SUITES[k] === suite))}:report</code> for this one.</div>
    <div>Each run is kept in <span class="mono">FixSummary/test-reports/</span> as HTML, PDF, JUnit XML and raw JSON.</div>
  </footer>
</div>
`;
}

function fileURLToPathSafe(f) {
  try {
    return f.startsWith("file:") ? fileURLToPath(f) : f;
  } catch {
    return f;
  }
}
