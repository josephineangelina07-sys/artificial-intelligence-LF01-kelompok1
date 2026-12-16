export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "TOKEN_EXPIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "AI_PROVIDER_ERROR"
  | "FEATURE_UNAVAILABLE"
  | "SUBJECT_REFUSED"
  | "SUBJECT_GUARD_FAILED"
  | "SUBJECTS_UNAVAILABLE"
  | "INTERNAL_ERROR";

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  error: null;
}

export interface ErrorEnvelope {
  success: false;
  data: null;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export function ok<T>(data: T): SuccessEnvelope<T> {
  return {
    success: true,
    data,
    error: null,
  };
}

export function fail(
  code: ErrorCode,
  message: string,
  details?: unknown,
): ErrorEnvelope {
  return {
    success: false,
    data: null,
    error:
      details !== undefined ? { code, message, details } : { code, message },
  };
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
