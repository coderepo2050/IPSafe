/**
 * Unit tests — guardrails grids: paging, Guardrail Feed columns/query, Catalog Admin.
 * Run: npm run test:guardrails
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACTION_FILTERS,
  FEED_COLUMNS,
  FEED_MIN_WIDTH,
  GUARDRAILS_PAGE_SIZE,
  actionTone,
  activeFilterCount,
  buildEventsQuery,
  clampPage,
  humanize,
  isRegistryRowDirty,
  pageSlice,
  pagerState,
  readEventsPage,
  rowsWaitingAfterSync,
  summarizeDetails,
} from "./guardrailsTable";

describe("paging", () => {
  it("defaults to 15 rows per page", () => {
    assert.equal(GUARDRAILS_PAGE_SIZE, 15);
  });

  it("known total: range, page count and nav buttons", () => {
    assert.deepEqual(pagerState({ page: 1, pageSize: 15, rowsOnPage: 15, total: 42 }), {
      start: 1, end: 15, totalPages: 3, canPrev: false, canNext: true, canLast: true,
    });
    assert.deepEqual(pagerState({ page: 3, pageSize: 15, rowsOnPage: 12, total: 42 }), {
      start: 31, end: 42, totalPages: 3, canPrev: true, canNext: false, canLast: false,
    });
  });

  it("unknown total: next follows hasNext, last is unavailable", () => {
    const s = pagerState({ page: 2, pageSize: 15, rowsOnPage: 15, total: null, hasNext: true });
    assert.equal(s.totalPages, null);
    assert.equal(s.canNext, true);
    assert.equal(s.canLast, false);
    assert.equal(s.start, 16);
    assert.equal(pagerState({ page: 2, pageSize: 15, rowsOnPage: 4, total: null, hasNext: false }).canNext, false);
  });

  it("empty page shows start 0 and one page", () => {
    const s = pagerState({ page: 1, pageSize: 15, rowsOnPage: 0, total: 0 });
    assert.equal(s.start, 0);
    assert.equal(s.totalPages, 1);
    assert.equal(s.canNext, false);
  });

  it("pageSlice and clampPage", () => {
    const rows = Array.from({ length: 20 }, (_, i) => i);
    assert.deepEqual(pageSlice(rows, 2, 15), [15, 16, 17, 18, 19]);
    assert.equal(clampPage(3, 20, 15), 2); // after a delete the last page vanished
    assert.equal(clampPage(0, 20, 15), 1);
    assert.equal(clampPage(2, 0, 15), 1);
  });
});

describe("Guardrail Feed columns", () => {
  it("has a fixed, unique column order starting with time", () => {
    const keys = FEED_COLUMNS.map((c) => c.key);
    assert.equal(new Set(keys).size, keys.length);
    assert.deepEqual(keys, [
      "time", "profile", "check", "direction", "action", "score",
      "point", "caller", "run", "trace", "details",
    ]);
  });

  it("every column has a pixel width, and the minimum width is their sum", () => {
    for (const c of FEED_COLUMNS) assert.match(c.width, /^\d+px$/);
    const sum = FEED_COLUMNS.reduce((n, c) => n + parseInt(c.width, 10), 0);
    assert.equal(FEED_MIN_WIDTH, `${sum}px`);
  });
});

describe("buildEventsQuery", () => {
  it("asks for one extra row and the right offset", () => {
    assert.deepEqual(buildEventsQuery({}, 3, 15), { limit: "16", offset: "30" });
  });

  it("keeps filters, trims them, drops empty ones", () => {
    const q = buildEventsQuery({ action: " block ", profile_name: "", run_id: "r1" }, 1, 15);
    assert.deepEqual(q, { action: "block", run_id: "r1", limit: "16", offset: "0" });
  });

  it("does not send a half-typed regex", () => {
    const q = buildEventsQuery({ enforcement_point: "search.(" }, 1, 15);
    assert.equal(q.enforcement_point, undefined);
    assert.equal(buildEventsQuery({ enforcement_point: "search.*" }, 1, 15).enforcement_point, "search.*");
  });
});

describe("readEventsPage", () => {
  const ev = (id: number) => ({ id, occurred_at: "2026-09-24T10:00:00Z" });

  it("detects a next page from the extra row and trims it", () => {
    const res = readEventsPage({ events: Array.from({ length: 16 }, (_, i) => ev(i)) }, 15);
    assert.equal(res.rows.length, 15);
    assert.equal(res.hasNext, true);
    assert.equal(res.total, null);
  });

  it("uses the backend total when present", () => {
    const res = readEventsPage({ events: [ev(1)], total: 31 }, 15);
    assert.equal(res.hasNext, false);
    assert.equal(res.total, 31);
  });

  it("tolerates a missing events list", () => {
    assert.deepEqual(readEventsPage({}, 15), { rows: [], hasNext: false, total: null });
  });
});

describe("actions", () => {
  it("GRD-22: default filter list is block and redact only", () => {
    assert.deepEqual(DEFAULT_ACTION_FILTERS, ["block", "redact"]);
  });

  it("GRD-23: old flag / error_fail_open events keep their colours", () => {
    assert.match(actionTone("flag"), /amber/);
    assert.match(actionTone("error_fail_open"), /red/);
  });

  it("an outage never shares the block colour", () => {
    assert.notEqual(actionTone("service_unavailable"), actionTone("block"));
    assert.match(actionTone("service_unavailable"), /slate/);
    assert.match(actionTone("block"), /red/);
    assert.match(actionTone("redact"), /orange/);
    assert.match(actionTone("something_new"), /muted/);
  });

  it("humanize", () => {
    assert.equal(humanize("service_unavailable"), "Service unavailable");
    assert.equal(humanize("guardrail_policy_invalid"), "Policy invalid");
    assert.equal(humanize(null), "—");
  });
});

describe("summarizeDetails / activeFilterCount", () => {
  it("summarises nested details on one line", () => {
    assert.equal(summarizeDetails({ entities: { EMAIL: 2 }, count: 3 }), "entities: EMAIL 2 · count: 3");
    assert.equal(summarizeDetails({ types: ["A", "B"] }), "types: A, B");
    assert.equal(summarizeDetails(null), "—");
    assert.equal(summarizeDetails({}), "—");
  });

  it("counts only non-empty filters", () => {
    assert.equal(activeFilterCount({ a: "x", b: "", c: "  " }), 1);
  });
});

describe("Catalog Admin", () => {
  const base = { check_type: "pii", enabled: false, label: "PII" };

  it("marks a row dirty only when an editable field changed", () => {
    assert.equal(isRegistryRowDirty({ ...base }, base), false);
    assert.equal(isRegistryRowDirty({ ...base, enabled: true }, base), true);
    assert.equal(isRegistryRowDirty({ ...base, help: "x" }, base), true);
    assert.equal(isRegistryRowDirty({ ...base, label: undefined }, { ...base, label: undefined }), false);
    assert.equal(isRegistryRowDirty(base, undefined), false);
  });

  it("GRD-03: highlights the checks the sync listed", () => {
    const rows = [{ check_type: "a", enabled: false }, { check_type: "b", enabled: true }];
    assert.deepEqual(rowsWaitingAfterSync({ waiting: ["a"], waitingCount: 1 }, rows), ["a"]);
  });

  it("GRD-03: with only a count, highlights every row that is off", () => {
    const rows = [{ check_type: "a", enabled: false }, { check_type: "b", enabled: true }];
    assert.deepEqual(rowsWaitingAfterSync({ waiting: [], waitingCount: 1 }, rows), ["a"]);
    assert.deepEqual(rowsWaitingAfterSync({ waiting: [], waitingCount: 0 }, rows), []);
  });
});
