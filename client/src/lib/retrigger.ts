/**
 * Retrigger / recovery helpers (`retry-downstream-recovery`).
 *
 * Refusals are HTTP 409 (or 502 `scheduler_unavailable`) with
 * `detail = {reason, message}`; validation errors are 422 with a list `detail`;
 * older errors carry a string. Never show an object as text ("[object Object]").
 */
export function describeRetriggerError(data: any, status: number): { reason?: string; message: string } {
  const d = data?.detail;
  if (d && typeof d === "object" && !Array.isArray(d) && typeof d.message === "string") {
    return { reason: d.reason, message: d.message };
  }
  if (Array.isArray(d)) {
    const msgs = d.map((i: any) => i?.msg).filter((m: unknown) => typeof m === "string");
    if (msgs.length) return { message: msgs.join(". ") };
  }
  if (typeof d === "string") return { message: d };
  if (typeof data?.message === "string") return { message: data.message };
  return { message: `Request failed (${status})` };
}

/**
 * The backend lists `affected_steps` alphabetically; show them in pipeline
 * order. Steps the page does not know go last, in their given order.
 */
export function sortByPipelineOrder(steps: string[], pipelineOrder: string[]): string[] {
  const rank = (name: string) => {
    const i = pipelineOrder.indexOf(name);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...steps].sort((a, b) => rank(a) - rank(b));
}
