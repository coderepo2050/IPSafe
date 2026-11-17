/**
 * Unit tests — FinOps Costing V1 (COST-xx, LOGS-xx).
 * Run: npm run test:costing
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EMPTY_FILTERS,
  FILTER_SCOPE,
  aggregateByKind,
  appliesTo,
  combineKindDays,
  fillDays,
  filterParams,
  filtersForKind,
  groupedParams,
  parseDays,
  type Filters,
  type GroupedRow,
} from "./api";
import {
  DIM_LABEL,
  categoryLabel,
  dimValueLabel,
  fmtCompact,
  fmtDateRange,
  fmtNum,
  fmtQty,
  isValidDay,
  nextDay,
  nullLabel,
  perUnitView,
  qtyEntries,
} from "./format";
import { distinct, providerModels } from "./options";
import { sortRows } from "./sort";
import { TABS, patchSearch, readUrlState } from "./urlState";
import { BASE_COLUMNS, DEFAULT_COLUMN_WIDTHS, HIDDEN_BY_DEFAULT, presentColumns } from "../../api-logs/logColumns";

const HERE = dirname(fileURLToPath(import.meta.url));
const COSTING_DIR = resolve(HERE, "..");
const ROUTES_FILE = resolve(HERE, "../../../../../server/routes.ts");

const f = (patch: Partial<Filters>): Filters => ({ ...EMPTY_FILTERS, ...patch });

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [p] : [];
  });
}
const costingSource = sourceFiles(COSTING_DIR).map((p) => readFileSync(p, "utf8")).join("\n");

describe("page layout and URL state", () => {
  it("COST-01: only two tabs — Overview and Details", () => {
    assert.deepEqual(TABS.map((t) => t.id), ["overview", "details"]);
  });

  it("COST-02 / COST-50: no Compare, Estimate, Rate-card or money UI left in the page", () => {
    assert.doesNotMatch(costingSource, /CompareTab|EstimateTab|RateCard|rate-cards|<Money\b|billed_total|currency\s*:/);
  });

  it("COST-04 / COST-94: tab and Pipeline/Search switch are read from the URL", () => {
    assert.deepEqual(readUrlState("?tab=details&kind=search"), { tab: "details", kind: "search" });
    assert.deepEqual(readUrlState(""), { tab: "overview", kind: "pipeline" });
    assert.deepEqual(readUrlState("?tab=compare&kind=money"), { tab: "overview", kind: "pipeline" }, "unknown values fall back");
  });

  it("COST-04 / COST-94: defaults are removed from the URL, other keys kept", () => {
    assert.equal(patchSearch("?tab=details&x=1", { tab: null }), "?x=1");
    assert.equal(patchSearch("", { kind: "search" }), "?kind=search");
    assert.equal(patchSearch("?kind=search", { kind: null }), "");
  });
});

describe("filters", () => {
  it("COST-11: Model list is filtered by the chosen Provider", () => {
    const m = providerModels([
      { provider_name: "bedrock", model: "nova-pro" },
      { provider_name: "bedrock", model: "claude" },
      { provider_name: "openai", model: "gpt" },
      { provider_name: "bedrock", model: "claude" },
      { provider_name: null, model: "orphan" },
    ]);
    assert.deepEqual(m, { bedrock: ["claude", "nova-pro"], openai: ["gpt"] });
  });

  it("COST-17: dropdown options come from the data — distinct, sorted, no blanks", () => {
    assert.deepEqual(distinct([{ p: "b" }, { p: "a" }, { p: null }, { p: "" }, { p: "b" }], "p"), ["a", "b"]);
    assert.deepEqual(distinct(undefined, "p"), []);
  });

  it("COST-79: the Pipeline filter sends `pipeline`", () => {
    assert.deepEqual(filterParams(f({ pipeline: "claims-ingest" }), "pipeline"), { pipeline: "claims-ingest" });
  });

  it("COST-78: the Run name filter sends `process_name` (pipeline view only)", () => {
    assert.deepEqual(filterParams(f({ process_name: "nightly" }), "pipeline"), { process_name: "nightly" });
    assert.deepEqual(filterParams(f({ process_name: "nightly" }), "search"), {});
  });

  it("COST-75 / COST-93: search-only filters are hidden and never sent in the pipeline view", () => {
    for (const k of ["search_api", "principal", "principal_type", "user_subject"] as const) {
      assert.equal(FILTER_SCOPE[k], "search", k);
      assert.equal(appliesTo(k, "pipeline"), false, k);
      assert.equal(appliesTo(k, "search"), true, k);
    }
    const kept = filtersForKind(f({ search_api: "claims", provider_name: "bedrock" }), "pipeline");
    assert.equal(kept.search_api, "");
    assert.equal(kept.provider_name, "bedrock");
  });

  it("COST-14: `To` is sent as the next day (the backend end date is exclusive)", () => {
    assert.deepEqual(filterParams(f({ date_from: "2026-09-01", date_to: "2026-09-24" }), "pipeline"), {
      date_from: "2026-09-01",
      date_to: "2026-09-25",
    });
  });

  it("COST-14: `To` before `From` is dropped; half-typed dates are never sent (the backend 500s)", () => {
    assert.deepEqual(filterParams(f({ date_from: "2026-09-10", date_to: "2026-09-01" }), "pipeline"), {
      date_from: "2026-09-10",
    });
    assert.deepEqual(filterParams(f({ date_from: "2026-09-3", date_to: "2026-02-30" }), "pipeline"), {});
  });

  it("date helpers", () => {
    assert.equal(isValidDay("2026-02-28"), true);
    assert.equal(isValidDay("2026-02-29"), false);
    assert.equal(isValidDay("2026-9-1"), false);
    assert.equal(nextDay("2026-12-31"), "2027-01-01");
  });
});

describe("usage only — no money", () => {
  it("COST-65: units are listed one per line in a fixed order and never summed", () => {
    assert.deepEqual(qtyEntries({ vectors: 10, output_tokens: 5, input_tokens: 7, zero: 0 }), [
      ["input_tokens", 7],
      ["output_tokens", 5],
      ["vectors", 10],
    ]);
    assert.equal(fmtQty({ input_tokens: 1200, vectors: 3 }), `${fmtNum(1200)} input tokens · 3 vectors`);
  });

  it("COST-64: an empty per-unit object shows n/a, never 0", () => {
    assert.equal(perUnitView({}), "na");
    assert.equal(perUnitView({ input_tokens: 0 }), "na");
    assert.equal(perUnitView(undefined), "none");
    assert.deepEqual(perUnitView({ vectors: 11.76 }), [["vectors", 11.76]]);
  });

  it("COST-43: number formatting helpers", () => {
    assert.equal(fmtNum(null), "—");
    assert.equal(fmtNum(Number.NaN), "—");
    assert.equal(fmtCompact(undefined), "—");
    assert.match(fmtCompact(3_688_462), /3\.69\s?M/);
    assert.equal(fmtDateRange(null, null), "—");
  });
});

describe("labels", () => {
  it("COST-72: every new dimension has a label", () => {
    for (const d of ["search_api", "principal", "principal_type", "user_subject", "process_name", "pipeline"]) {
      assert.ok(DIM_LABEL[d], d);
    }
    assert.equal(dimValueLabel("step_name", "query_embedding"), "Query embedding");
    assert.equal(dimValueLabel("principal_type", "consumer"), "Consumer app");
    assert.equal(categoryLabel("llm"), "LLM");
  });

  it("COST-73 / COST-34: empty groups get a readable label, never a blank cell", () => {
    assert.equal(dimValueLabel("connection_profile_name", null), "Unattributed");
    assert.equal(dimValueLabel("principal", ""), "Not identified");
    assert.equal(dimValueLabel("user_subject", undefined), "Not stated");
    assert.equal(nullLabel("search_api"), "No search API");
  });
});

describe("Pipeline / Search split", () => {
  const rows: GroupedRow[] = [
    { pipeline: "ingest", principal_type: null, events: 5, quantities: { vectors: 50 }, first_seen: "2026-09-02", last_seen: "2026-09-05" },
    { pipeline: "ingest", principal_type: null, events: 3, quantities: { vectors: 30 }, first_seen: "2026-09-01", last_seen: "2026-09-03" },
    { pipeline: "ingest", principal_type: "consumer", events: 7, quantities: { input_tokens: 70 } },
    { pipeline: null, principal_type: "session", events: 2, quantities: { input_tokens: 20 } },
  ];

  it("COST-74: group_by is sent as one comma-joined string", () => {
    assert.deepEqual(groupedParams(["search_api", "principal"], { date_from: "2026-09-01" }), {
      date_from: "2026-09-01",
      group_by: "search_api,principal",
    });
  });

  it("COST-91: pipeline view keeps only rows without a caller type, re-summed per group", () => {
    const { rows: out, split } = aggregateByKind(rows, ["pipeline"], "pipeline");
    assert.equal(split, true);
    assert.equal(out.length, 1);
    assert.equal(out[0].events, 8);
    assert.deepEqual(out[0].quantities, { vectors: 80 });
    assert.equal(out[0].first_seen, "2026-09-01");
    assert.equal(out[0].last_seen, "2026-09-05");
  });

  it("COST-91: search view keeps only rows with a caller type, largest first", () => {
    const { rows: out } = aggregateByKind(rows, ["pipeline"], "search");
    assert.deepEqual(out.map((r) => [r.pipeline, r.events]), [["ingest", 7], [null, 2]]);
  });

  it("COST-71: drilling into an empty group narrows client-side", () => {
    const { rows: out } = aggregateByKind(rows, [], "search", ["pipeline"]);
    assert.equal(out.length, 1);
    assert.equal(out[0].events, 2);
  });

  it("without a caller-type column the rows are not split (older backend)", () => {
    const { rows: out, split } = aggregateByKind([{ pipeline: "x", events: 4, quantities: {} }], ["pipeline"], "search");
    assert.equal(split, false);
    assert.equal(out[0].events, 4);
  });

  it("COST-35: sorting — numbers by value, empty groups always last", () => {
    const sorted = sortRows(
      [
        { principal: null, events: 9, quantities: {} },
        { principal: "b-app", events: 1, quantities: {} },
        { principal: "a-app", events: 5, quantities: {} },
      ],
      { key: "principal", dir: "desc" },
    );
    assert.deepEqual(sorted.map((r) => r.principal), ["b-app", "a-app", null]);
    assert.deepEqual(
      sortRows(sorted, { key: "events", dir: "asc" }).map((r) => r.events),
      [1, 5, 9],
    );
  });
});

describe("usage over time", () => {
  it("COST-80: reads the per-day array from /cost/breakdown", () => {
    assert.deepEqual(parseDays({ by_date: [{ date: "2026-09-01T00:00:00Z", events: 3, quantities: { vectors: 9 } }] }), [
      { day: "2026-09-01", events: 3, quantities: { vectors: 9 } },
    ]);
    assert.equal(parseDays({ totals: {} }), null, "no per-day rows → the chart says so");
    assert.equal(parseDays(null), null);
  });

  it("COST-83: days with no usage show as 0 — no gaps", () => {
    const filled = fillDays([{ day: "2026-09-01", events: 2, quantities: {} }, { day: "2026-09-04", events: 1, quantities: {} }]);
    assert.deepEqual(filled.map((d) => [d.day, d.events]), [
      ["2026-09-01", 2],
      ["2026-09-02", 0],
      ["2026-09-03", 0],
      ["2026-09-04", 1],
    ]);
  });

  it("COST-81 / COST-83: the range follows the From/To filter (To exclusive)", () => {
    const filled = fillDays([], "2026-09-01", "2026-09-04");
    assert.deepEqual(filled.map((d) => d.day), ["2026-09-01", "2026-09-02", "2026-09-03"]);
  });

  it("COST-91: pipeline per day = total − search caller types; negatives clamp to 0", () => {
    const total = [{ day: "2026-09-01", events: 10, quantities: { input_tokens: 100 } }];
    const consumer = [{ day: "2026-09-01", events: 4, quantities: { input_tokens: 60 } }];
    const session = [{ day: "2026-09-01", events: 7, quantities: { input_tokens: 10 } }];
    assert.deepEqual(combineKindDays([total, consumer, session], true), [
      { day: "2026-09-01", events: 0, quantities: { input_tokens: 30 } },
    ]);
  });

  it("COST-91: search per day = sum of caller types", () => {
    const a = [{ day: "2026-09-02", events: 1, quantities: {} }];
    const b = [{ day: "2026-09-01", events: 2, quantities: {} }, { day: "2026-09-02", events: 3, quantities: {} }];
    assert.deepEqual(combineKindDays([a, b], false)?.map((d) => [d.day, d.events]), [
      ["2026-09-01", 2],
      ["2026-09-02", 4],
    ]);
  });

  it("any series without per-day rows → null; no series → empty", () => {
    assert.equal(combineKindDays([[], null], false), null);
    assert.deepEqual(combineKindDays([], false), []);
  });
});

describe("BFF clean-up", () => {
  it("COST-85: the compare, estimate and rate-card proxy routes are gone", () => {
    const routes = readFileSync(ROUTES_FILE, "utf8");
    assert.doesNotMatch(routes, /["'`]\/api\/cost\/(compare|estimate|rate-cards?)/);
    assert.match(routes, /\/api\/cost\//, "the remaining cost routes are still there");
  });
});

describe("API Logs columns", () => {
  const keys = BASE_COLUMNS.map((c) => c.key);

  it("LOGS-01: Caller comes right after API Name", () => {
    assert.equal(keys.indexOf("principal"), keys.indexOf("api_name") + 1);
    assert.equal(BASE_COLUMNS.find((c) => c.key === "principal")?.label, "Caller");
  });

  it("LOGS-02 / LOGS-03: Results, Caller IP and Source columns exist", () => {
    assert.ok(keys.includes("num_results"));
    assert.ok(keys.includes("caller_ip"));
    assert.ok(keys.includes("source"));
  });

  it("LOGS-04: every column has a resize width; new text columns are filterable and searchable", () => {
    for (const k of keys) assert.ok(DEFAULT_COLUMN_WIDTHS[k] > 0, k);
    for (const k of ["principal", "caller_ip", "source"]) {
      const c = BASE_COLUMNS.find((x) => x.key === k)!;
      assert.equal(c.filterable, true, k);
      assert.equal(c.searchable, true, k);
    }
    assert.deepEqual(HIDDEN_BY_DEFAULT, ["caller_ip", "source"]);
  });

  it("new columns appear only when the logs API returns those fields", () => {
    const old = presentColumns([{ api_name: "a", query_text: "q" }]).map((c) => c.key);
    assert.equal(old.includes("principal"), false);
    assert.equal(old.includes("num_results"), false);
    const fresh = presentColumns([{ api_name: "a", principal: "app-1", num_results: 3 }]).map((c) => c.key);
    assert.equal(fresh.includes("principal"), true);
    assert.equal(fresh.includes("num_results"), true);
    assert.equal(fresh.includes("caller_ip"), false);
  });
});
