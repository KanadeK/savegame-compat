export class CompatError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "CompatError";
    this.code = code;
    this.details = details;
  }
}

export function asCompatError(error, fallbackCode = "UNEXPECTED_ERROR") {
  if (error instanceof CompatError) {
    return error;
  }

  const message = error instanceof Error ? error.message : String(error);
  return new CompatError(fallbackCode, message, {
    cause: error instanceof Error ? error.name : typeof error
  });
}

export function invariant(condition, code, message, details = {}) {
  if (!condition) {
    throw new CompatError(code, message, details);
  }
}
