export const MIN_SECRET_LENGTH = 32;

const DEV_OR_TEST_ENVS = new Set(['development', 'test']);

const INSECURE_PLACEHOLDER_PATTERNS = [
  'dev-only-',
  'change-me',
  'change_me',
  'replace-me',
  'replace_me',
  'replace-with',
  'replace_with',
  'placeholder',
  'example-secret',
  'your-secret',
  'your_secret',
];

export function isLocalDevOrTest(env: NodeJS.ProcessEnv = process.env): boolean {
  const appEnv = env['APP_ENV']?.trim().toLowerCase();
  if (appEnv) {
    return DEV_OR_TEST_ENVS.has(appEnv);
  }
  const nodeEnv = env['NODE_ENV'];
  return typeof nodeEnv === 'string' && DEV_OR_TEST_ENVS.has(nodeEnv);
}

export function isStagingEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  const appEnv = env['APP_ENV']?.trim().toLowerCase();
  if (appEnv) {
    return appEnv === 'staging';
  }
  return env['NODE_ENV']?.trim().toLowerCase() === 'staging';
}

function isInsecurePlaceholder(secret: string): boolean {
  const normalized = secret.trim().toLowerCase();
  return INSECURE_PLACEHOLDER_PATTERNS.some((pattern) => normalized.includes(pattern));
}

function assertStrongSecret(
  secret: string | undefined,
  envVarName: string,
  env: NodeJS.ProcessEnv,
): string {
  const trimmed = secret?.trim() ?? '';
  if (trimmed.length === 0) {
    throw new Error(
      `${envVarName} is required and has no default fallback. Set a random secret of at least ${MIN_SECRET_LENGTH} characters.`,
    );
  }
  if (trimmed.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `${envVarName} must be at least ${MIN_SECRET_LENGTH} characters long (received ${trimmed.length}).`,
    );
  }
  if (!isLocalDevOrTest(env) && isInsecurePlaceholder(trimmed)) {
    throw new Error(
      `${envVarName} cannot use a placeholder/dev-only value outside development or test environments.`,
    );
  }
  return trimmed;
}

export function resolveJwtSecret(
  explicitSecret?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const candidate = explicitSecret ?? env['JWT_SECRET'];
  return assertStrongSecret(candidate, 'JWT_SECRET', env);
}

export function resolveDeliveryLinkSecret(
  explicitSecret?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (explicitSecret !== undefined) {
    return assertStrongSecret(explicitSecret, 'DELIVERY_LINK_SECRET', env);
  }
  const deliverySecret = env['DELIVERY_LINK_SECRET']?.trim();
  if (deliverySecret) {
    return assertStrongSecret(deliverySecret, 'DELIVERY_LINK_SECRET', env);
  }
  return assertStrongSecret(env['JWT_SECRET'], 'DELIVERY_LINK_SECRET (or JWT_SECRET)', env);
}

/**
 * Dev tools (including /api/v1/dev/last-otp and order simulators) are strictly opt-in.
 * They are enabled ONLY when runtime is development or test (not staging/production)
 * AND ENABLE_DEV_TOOLS is explicitly 'true'.
 */
export function isDevToolsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isLocalDevOrTest(env) && env['ENABLE_DEV_TOOLS'] === 'true';
}

/**
 * Swagger UI (/api/docs) is enabled in local dev/test, opt-in only on staging,
 * and always disabled in production.
 */
export function isSwaggerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isLocalDevOrTest(env)) {
    return true;
  }
  return isStagingEnv(env) && env['ENABLE_SWAGGER'] === 'true';
}

/**
 * Resolves explicit CORS allowlist origins from CORS_ORIGIN (comma-separated) or APP_BASE_URL.
 * Normalizes each entry via URL.origin and rejects wildcards or malformed values.
 * Allows permissive origin matching only in local development/test when unset.
 */
export function resolveAllowedCorsOrigins(
  env: NodeJS.ProcessEnv = process.env,
): true | string[] {
  const rawList = env['CORS_ORIGIN']?.trim() || env['APP_BASE_URL']?.trim() || '';
  const origins: string[] = [];
  for (const entry of rawList.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed || trimmed === '*') {
      continue;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.push(parsed.origin);
      }
    } catch {
      // Ignore malformed CORS origin entries (fail closed)
    }
  }

  const uniqueOrigins = Array.from(new Set(origins));
  if (uniqueOrigins.length > 0) {
    return uniqueOrigins;
  }
  return isLocalDevOrTest(env) ? true : [];
}

export type ExternalProviderKind =
  | 'SMS_PROVIDER'
  | 'FCM_PROVIDER'
  | 'WHATSAPP_PROVIDER'
  | 'VOICE_CALL_PROVIDER';

const EXTERNAL_PROVIDER_ENV_VARS: readonly ExternalProviderKind[] = [
  'SMS_PROVIDER',
  'FCM_PROVIDER',
  'WHATSAPP_PROVIDER',
  'VOICE_CALL_PROVIDER',
];

const OPTIONAL_FALLBACK_PROVIDERS: ReadonlySet<ExternalProviderKind> = new Set([
  'WHATSAPP_PROVIDER',
  'VOICE_CALL_PROVIDER',
]);

/**
 * Resolves a pluggable provider name from env and blocks 'mock' providers outside
 * development/test so staging/production can never silently pretend delivery succeeded.
 * Optional fallback channels (WhatsApp, Voice Call) may be explicitly set to 'disabled'
 * in staging/production; core channels (SMS, FCM) may be 'disabled' only in staging.
 */
export function resolveExternalProviderName(
  envVarName: ExternalProviderKind,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env[envVarName]?.trim().toLowerCase() ?? '';
  if (isLocalDevOrTest(env)) {
    return raw.length > 0 ? raw : 'mock';
  }
  if (raw.length === 0 || raw === 'mock') {
    throw new Error(
      `${envVarName} cannot be unset or "mock" outside development/test environments. Configure a production provider adapter before deploying.`,
    );
  }
  if (raw === 'disabled' && !OPTIONAL_FALLBACK_PROVIDERS.has(envVarName) && !isStagingEnv(env)) {
    throw new Error(
      `${envVarName} cannot be "disabled" in production. Configure a real provider adapter before deploying.`,
    );
  }
  return raw;
}

export function validateExternalProvidersConfig(env: NodeJS.ProcessEnv = process.env): void {
  for (const key of EXTERNAL_PROVIDER_ENV_VARS) {
    resolveExternalProviderName(key, env);
  }
}

export function validateRuntimeSecurityConfig(env: NodeJS.ProcessEnv = process.env): void {
  resolveJwtSecret(undefined, env);
  resolveDeliveryLinkSecret(undefined, env);
  validateExternalProvidersConfig(env);
}
