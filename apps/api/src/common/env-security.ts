export const MIN_SECRET_LENGTH = 32;

const DEV_OR_TEST_ENVS = new Set(['development', 'test']);

const INSECURE_PLACEHOLDER_PREFIXES = ['dev-only-', 'change-me', 'replace-me'];

function isLocalDevOrTest(env: NodeJS.ProcessEnv): boolean {
  const nodeEnv = env['NODE_ENV'];
  return typeof nodeEnv === 'string' && DEV_OR_TEST_ENVS.has(nodeEnv);
}

function isInsecurePlaceholder(secret: string): boolean {
  const normalized = secret.trim().toLowerCase();
  return INSECURE_PLACEHOLDER_PREFIXES.some((prefix) => normalized.startsWith(prefix));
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
 * They are enabled ONLY when NODE_ENV is explicitly 'development' or 'test'
 * AND ENABLE_DEV_TOOLS is explicitly 'true'.
 */
export function isDevToolsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isLocalDevOrTest(env) && env['ENABLE_DEV_TOOLS'] === 'true';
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

/**
 * Resolves a pluggable provider name from env and blocks 'mock' providers outside
 * development/test so staging/production can never silently drop OTPs or order alerts.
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
