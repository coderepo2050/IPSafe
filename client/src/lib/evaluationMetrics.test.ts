/**
 * Unit tests — retrieval-evaluation contract readers (Retrieval evaluation screens).
 * Keys follow backend-copy `evaluation_aggregation_helper.py` / `evaluation_read_formatters.py`
 * (2026-10-05), checked against live /openapi.json on 2026-10-07.
 * Run: npm run test:handover
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  HEADLINE_METRICS,
  RANKING_METRICS,
  aggregateKeyLabel,
  describeRetrievedResult,
  evaluationTypeLabel,
  formatMetric,
  isJudgeRun,
  isRunFinished,
  ndcgBasisNote,
  parseMaybeJson,
  runAggregate,
} from "../pages/evaluation-metrics-new/evaluationMetrics";

describe("HO-8: evaluation n/a formatting", () => {
  it("null / missing = not applicable → 'n/a', never 0%", () => {
    assert.equal(formatMetric(null), "n/a");
    assert.equal(formatMetric(undefined), "n/a");
    assert.equal(formatMetric(Number.NaN), "n/a");
  });
  it("0–1 values as a percentage with one decimal; real zeros stay 0%", () => {
    assert.equal(formatMetric(0), "0%");
    assert.equal(formatMetric(0.8333), "83.3%");
    assert.equal(formatMetric(1), "100%");
  });
});

describe("HO-8: evaluation metric keys", () => {
  it("headline metrics are exactly the backend METRIC_KEYS", () => {
    assert.deepEqual(HEADLINE_METRICS.map((m) => m.key), ["precision", "recall", "mrr", "coverage"]);
  });
  it("ranking metrics are exactly the backend RANKING_KEYS", () => {
    assert.deepEqual(RANKING_METRICS.map((m) => m.key), [
      "hit_at_1", "hit_at_3", "hit_at_5", "hit_at_10",
      "recall_at_1", "recall_at_3", "recall_at_5", "recall_at_10",
      "ndcg", "r_precision",
    ]);
  });
  it("labels aggregate and winner keys, completed-only marked", () => {
    assert.equal(aggregateKeyLabel("final_avg_precision"), "Precision");
    assert.equal(aggregateKeyLabel("final_completed_avg_hit_at_3"), "Hit@3 (completed only)");
    assert.equal(aggregateKeyLabel("final_no_answer_pass_rate"), "Unanswerable pass rate");
  });
  it("no label anywhere says 'accuracy'", () => {
    for (const m of [...HEADLINE_METRICS, ...RANKING_METRICS]) assert.ok(!/accuracy/i.test(m.label));
  });
});

describe("HO-9: evaluation run readers", () => {
  it("aggregated_metrics_json may be an object or a JSON string", () => {
    const agg = { final_avg_precision: 0.5, final_completed_avg_precision: null };
    assert.deepEqual(runAggregate({ aggregated_metrics_json: agg }), agg);
    assert.deepEqual(runAggregate({ aggregated_metrics_json: JSON.stringify(agg) }), agg);
    assert.deepEqual(runAggregate({ aggregated_metrics_json: null }), {});
    assert.deepEqual(runAggregate(null), {});
    assert.equal(parseMaybeJson("{not json"), null);
  });

  it("judge detection follows the backend rule (any 'llm' or 'judge')", () => {
    assert.ok(isJudgeRun("llm judge"));
    assert.ok(isJudgeRun("llm_judge"));
    assert.ok(!isJudgeRun("vector similarity"));
    assert.ok(!isJudgeRun(null));
    assert.equal(evaluationTypeLabel("vector_similarity"), "Vector similarity");
    assert.equal(evaluationTypeLabel("LLM Judge"), "LLM as Judge");
  });

  it("finished = COMPLETED or FAILED, any case", () => {
    assert.ok(isRunFinished("COMPLETED"));
    assert.ok(isRunFinished("failed"));
    assert.ok(!isRunFinished("RUNNING"));
    assert.ok(!isRunFinished(undefined));
  });

  it("ndcg_basis 'ordering_only' warns that 1.0 is not 'perfect'", () => {
    assert.match(ndcgBasisNote("ordering_only") ?? "", /does not mean "perfect"/);
    assert.ok(ndcgBasisNote("answer_key"));
    assert.equal(ndcgBasisNote(null), null);
  });

  it("reads a retrieved chunk whatever field names the search API used", () => {
    const r = describeRetrievedResult({
      chunk_id: "c1",
      chunk_text: "Leave policy text",
      score: 0.91,
      document_metadata: { document_name: "hr.pdf" },
    });
    assert.deepEqual(r, { documentName: "hr.pdf", text: "Leave policy text", score: 0.91, chunkId: "c1" });
    assert.equal(describeRetrievedResult({ score: "x" }).score, null);
    assert.equal(describeRetrievedResult({}).documentName, "—");
  });
});
