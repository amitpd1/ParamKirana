import pino, { type Logger } from 'pino';

export function createAppLogger(name = 'paramkirana-api'): Logger {
  return pino({
    name,
    level: process.env['LOG_LEVEL'] ?? 'info',
    redact: {
      paths: [
        'phone',
        '*.phone',
        'otp',
        '*.otp',
        'code',
        '*.code',
        'address',
        '*.address',
        'addressLine',
        '*.addressLine',
        'token',
        '*.token',
        'accessToken',
        'refreshToken',
        'req.headers.authorization',
        'headers.authorization',
      ],
      censor: '[REDACTED]',
    },
  });
}

export const appLogger = createAppLogger();
