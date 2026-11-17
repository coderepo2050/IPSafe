/** Backend rule: at least 2 characters after trimming (case and spaces are ignored when checked). */
export const MIN_ANSWER_LENGTH = 2;

/**
 * Client-side checks that mirror the backend's 400s for
 * `PUT /rbac/me/security-questions`. Returns null when all pass.
 */
export function describeSetupProblem(
  firstId: string,
  secondId: string,
  firstAnswer: string,
  secondAnswer: string,
): string | null {
  if (!firstId || !secondId) return "Choose two security questions.";
  if (firstId === secondId) return "Choose two different security questions.";
  if (firstAnswer.trim().length < MIN_ANSWER_LENGTH || secondAnswer.trim().length < MIN_ANSWER_LENGTH) {
    return `Each answer must be at least ${MIN_ANSWER_LENGTH} characters.`;
  }
  return null;
}
