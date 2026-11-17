/**
 * Node test-runner reporter that writes every result as one JSON tree.
 * Used by scripts/test-report/run-report.mjs; not meant to be run directly.
 *
 * The runner reports a test when it finishes, children before their suite, so
 * results are grouped by nesting level: when a suite (level n) finishes, the
 * tests collected at level n+1 are its children.
 */
export default async function* jsonReporter(source) {
  /** @type {Record<number, object[]>} */
  const pending = {};
  const started = Date.now();

  for await (const event of source) {
    if (event.type !== "test:pass" && event.type !== "test:fail") continue;
    const { data } = event;
    const n = data.nesting ?? 0;
    const details = data.details ?? {};
    const error = details.error;
    const node = {
      name: data.name,
      type: details.type === "suite" ? "suite" : "test",
      status: event.type === "test:pass" ? (data.skip ? "skipped" : data.todo ? "todo" : "passed") : "failed",
      durationMs: typeof details.duration_ms === "number" ? details.duration_ms : 0,
      file: data.file ?? null,
      error: error ? String(error.cause?.message ?? error.message ?? error) : null,
      children: pending[n + 1] ?? [],
    };
    pending[n + 1] = [];
    (pending[n] ??= []).push(node);
  }

  yield JSON.stringify({ startedAt: new Date(started).toISOString(), roots: pending[0] ?? [] }, null, 2);
}
