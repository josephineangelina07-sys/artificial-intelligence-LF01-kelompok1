export interface Logger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

function writeLog(
  stream: NodeJS.WriteStream,
  level: "info" | "warn" | "error",
  message: string,
  context?: Record<string, unknown>,
): void {
  const entry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...context,
  };
  stream.write(`${JSON.stringify(entry)}\n`);
}

export function createLogger(): Logger {
  return {
    info: (message, context) => writeLog(process.stdout, "info", message, context),
    warn: (message, context) => writeLog(process.stderr, "warn", message, context),
    error: (message, context) => writeLog(process.stderr, "error", message, context),
  };
}
