import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const DELIVERY_LINK_TTL_MS = 24 * 60 * 60 * 1000;

export interface SignedDeliveryLink {
  token: string;
  tokenHash: string;
  path: string;
  expiresAt: Date;
}

function resolveSigningSecret(explicitSecret?: string): string {
  return (
    explicitSecret ??
    process.env['DELIVERY_LINK_SECRET'] ??
    process.env['JWT_SECRET'] ??
    'dev-only-paramkirana-delivery-link-secret'
  );
}

function signPayload(orderId: string, nonce: string, expiresAtMs: number, secret: string): string {
  return createHmac('sha256', secret)
    .update(`${orderId}.${nonce}.${expiresAtMs}`)
    .digest('base64url');
}

export function hashDeliveryToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function createSignedDeliveryToken(
  orderId: string,
  now: Date = new Date(),
  secret?: string,
): SignedDeliveryLink {
  const nonce = randomBytes(24).toString('base64url');
  const expiresAt = new Date(now.getTime() + DELIVERY_LINK_TTL_MS);
  const sig = signPayload(orderId, nonce, expiresAt.getTime(), resolveSigningSecret(secret));
  const token = `${nonce}.${sig}`;

  return {
    token,
    tokenHash: hashDeliveryToken(token),
    path: `/d/${token}`,
    expiresAt,
  };
}

export function verifySignedDeliveryToken(
  rawToken: string,
  orderId: string,
  expiresAt: Date | null,
  secret?: string,
): boolean {
  if (!expiresAt) {
    return false;
  }

  const parts = rawToken.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [nonce, providedSig] = parts;
  if (!nonce || !providedSig) {
    return false;
  }

  const expectedSig = signPayload(
    orderId,
    nonce,
    expiresAt.getTime(),
    resolveSigningSecret(secret),
  );

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}
