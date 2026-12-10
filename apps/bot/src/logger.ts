import { pino, type DestinationStream, type Logger } from "pino";

export const REDACTED_PATHS = [
  "text",
  "caption",
  "body",
  "draft",
  "email",
  "phone",
  "*.text",
  "*.caption",
  "*.body",
  "*.draft",
  "*.email",
  "*.phone",
  "*.first_name",
  "*.last_name",
  "*.username",
  "update.message",
  "update.edited_message",
  "update.callback_query",
  "req.headers.authorization",
  'req.headers["x-telegram-bot-api-secret-token"]',
];

export interface LoggerOptions {
  level: string;
  pretty?: boolean;
  destination?: DestinationStream;
}

export function createLogger({ level, pretty = false, destination }: LoggerOptions): Logger {
  const options = {
    level,
    redact: { paths: REDACTED_PATHS, censor: "[redacted]" },
    base: null,
    timestamp: pino.stdTimeFunctions.isoTime,
  };
  if (destination) return pino(options, destination);
  if (pretty) {
    return pino({ ...options, transport: { target: "pino-pretty", options: { colorize: true } } });
  }
  return pino(options);
}
