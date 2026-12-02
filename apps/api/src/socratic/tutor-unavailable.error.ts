export class TutorUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("tutor_unavailable", { cause });
    this.name = "TutorUnavailableError";
  }
}
