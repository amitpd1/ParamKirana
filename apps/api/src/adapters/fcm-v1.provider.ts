import { createPrivateKey, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { type KeyLike, SignJWT, importPKCS8 } from 'jose';
import { appLogger } from '../common/logger';
import type { FcmDataMessage, FcmProvider, SendMessageResult } from './interfaces';

const GOOGLE_TOKEN_AUDIENCE = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

export interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export type FetchLike = typeof fetch;

interface CachedAccessToken {
  accessToken: string;
  expiresAtMs: number;
}

function parseServiceAccountJson(raw: string): FirebaseServiceAccount {
  let jsonText = raw.trim();
  if (!jsonText.startsWith('{')) {
    jsonText = Buffer.from(jsonText, 'base64').toString('utf-8').trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON or base64-encoded JSON.');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Firebase service account must be a JSON object.');
  }

  const record = parsed as Record<string, unknown>;
  const projectId = typeof record['project_id'] === 'string' ? record['project_id'].trim() : '';
  const clientEmail =
    typeof record['client_email'] === 'string' ? record['client_email'].trim() : '';
  const privateKey =
    typeof record['private_key'] === 'string' ? record['private_key'].replace(/\\n/g, '\n') : '';

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      'Firebase service account JSON must include non-empty project_id, client_email, and private_key.',
    );
  }

  // Validate PEM private key eagerly at startup instead of failing on the first live order.
  try {
    createPrivateKey(privateKey);
  } catch {
    throw new Error('Firebase service account private_key is not a valid PEM private key.');
  }

  return {
    project_id: projectId,
    client_email: clientEmail,
    private_key: privateKey,
  };
}

export function loadFirebaseServiceAccountFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): FirebaseServiceAccount {
  const inlineJson = env['FIREBASE_SERVICE_ACCOUNT_JSON']?.trim();
  if (inlineJson) {
    return parseServiceAccountJson(inlineJson);
  }

  const filePath = env['FIREBASE_SERVICE_ACCOUNT_PATH']?.trim();
  if (filePath) {
    const fileContent = readFileSync(filePath, 'utf-8');
    return parseServiceAccountJson(fileContent);
  }

  throw new Error(
    'FCM_PROVIDER=fcm-v1 requires FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH.',
  );
}

async function extractSafeFcmErrorStatus(response: Response): Promise<string | undefined> {
  try {
    const parsed = (await response.json()) as {
      error?: { status?: unknown; details?: Array<{ errorCode?: unknown }> };
    };
    const detailCode = parsed.error?.details?.find(
      (d) => typeof d.errorCode === 'string' && d.errorCode.length > 0,
    )?.errorCode;
    if (typeof detailCode === 'string') {
      return detailCode;
    }
    return typeof parsed.error?.status === 'string' ? parsed.error.status : undefined;
  } catch {
    await response.body?.cancel().catch(() => undefined);
    return undefined;
  }
}

/**
 * Production & staging Firebase Cloud Messaging HTTP v1 adapter.
 * Uses jose (RS256 service-account JWT) + Node's built-in fetch (zero extra dependencies).
 * Always sends HIGH-priority DATA-ONLY Android payloads so OrderAlarmService wakes even when killed.
 */
@Injectable()
export class FcmHttpV1Provider implements FcmProvider {
  private cachedToken: CachedAccessToken | null = null;
  private inflightTokenPromise: Promise<string> | null = null;
  private signingKeyPromise: Promise<KeyLike> | null = null;

  constructor(
    private readonly serviceAccount: FirebaseServiceAccount,
    private readonly fetchFn: FetchLike = fetch,
    private readonly nowMs: () => number = () => Date.now(),
  ) {
    // Eager PEM validation when constructed directly as well.
    try {
      createPrivateKey(this.serviceAccount.private_key);
    } catch {
      throw new Error('Firebase service account private_key is not a valid PEM private key.');
    }
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): FcmHttpV1Provider {
    return new FcmHttpV1Provider(loadFirebaseServiceAccountFromEnv(env));
  }

  async sendHighPriorityData(message: FcmDataMessage): Promise<SendMessageResult> {
    const uniqueTokens = Array.from(
      new Set(message.tokens.map((t) => t.trim()).filter((t) => t.length > 0)),
    );
    if (uniqueTokens.length === 0) {
      return { providerMessageId: `fcm-v1-empty-${randomUUID()}`, delivered: false };
    }

    const accessToken = await this.getAccessToken(false);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
      this.serviceAccount.project_id,
    )}/messages:send`;

    const stringData: Record<string, string> = {};
    for (const [k, v] of Object.entries(message.data)) {
      stringData[k] = String(v);
    }

    let deliveredCount = 0;
    let firstMessageName: string | null = null;

    await Promise.all(
      uniqueTokens.map(async (token) => {
        const outcome = await this.sendSingleWithAuthRetry(endpoint, token, stringData, accessToken);
        if (outcome.delivered) {
          deliveredCount += 1;
          if (!firstMessageName && outcome.messageName) {
            firstMessageName = outcome.messageName;
          }
        }
      }),
    );

    const providerMessageId = firstMessageName ?? `fcm-v1-batch-${randomUUID()}`;
    appLogger.info(
      {
        tokenCount: uniqueTokens.length,
        deliveredCount,
        type: stringData['type'],
        providerMessageId,
      },
      'FCM HTTP v1 high-priority data-only dispatch finished',
    );

    return {
      providerMessageId,
      delivered: deliveredCount > 0,
    };
  }

  private async sendSingleWithAuthRetry(
    endpoint: string,
    deviceToken: string,
    stringData: Record<string, string>,
    initialAccessToken: string,
  ): Promise<{ delivered: boolean; messageName?: string }> {
    const firstAttempt = await this.dispatchOne(endpoint, deviceToken, stringData, initialAccessToken);
    if (firstAttempt.status !== 401) {
      return firstAttempt;
    }

    // Clear potentially expired/revoked cached OAuth2 token and retry once with a fresh token.
    this.cachedToken = null;
    try {
      const refreshedToken = await this.getAccessToken(true);
      return await this.dispatchOne(endpoint, deviceToken, stringData, refreshedToken);
    } catch (error: unknown) {
      appLogger.warn(
        {
          err: error instanceof Error ? error.message : 'OAuth2 refresh failed',
          type: stringData['type'],
        },
        'FCM HTTP v1 OAuth2 retry after 401 failed',
      );
      return { delivered: false };
    }
  }

  private async dispatchOne(
    endpoint: string,
    deviceToken: string,
    stringData: Record<string, string>,
    accessToken: string,
  ): Promise<{ delivered: boolean; status?: number; messageName?: string }> {
    try {
      const response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token: deviceToken,
            data: stringData,
            android: {
              priority: 'HIGH',
              ttl: '120s',
            },
          },
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (response.ok) {
        const body = (await response.json().catch(() => ({}))) as { name?: unknown };
        const messageName =
          typeof body.name === 'string' && body.name.length > 0 ? body.name : undefined;
        return { delivered: true, status: response.status, ...(messageName ? { messageName } : {}) };
      }

      const fcmErrorCode = await extractSafeFcmErrorStatus(response);
      appLogger.warn(
        {
          status: response.status,
          ...(fcmErrorCode ? { fcmErrorCode } : {}),
          type: stringData['type'],
        },
        'FCM HTTP v1 delivery rejected for one device token',
      );
      return { delivered: false, status: response.status };
    } catch (error: unknown) {
      appLogger.warn(
        {
          err: error instanceof Error ? error.message : 'Unknown FCM transport error',
          type: stringData['type'],
        },
        'FCM HTTP v1 delivery failed for one device token',
      );
      return { delivered: false };
    }
  }

  private async getAccessToken(forceRefresh: boolean): Promise<string> {
    const now = this.nowMs();
    if (
      !forceRefresh &&
      this.cachedToken &&
      now + TOKEN_REFRESH_BUFFER_MS < this.cachedToken.expiresAtMs
    ) {
      return this.cachedToken.accessToken;
    }

    if (!this.inflightTokenPromise) {
      this.inflightTokenPromise = this.fetchFreshAccessToken().finally(() => {
        this.inflightTokenPromise = null;
      });
    }
    return this.inflightTokenPromise;
  }

  private async getSigningKey(): Promise<KeyLike> {
    if (!this.signingKeyPromise) {
      this.signingKeyPromise = importPKCS8(this.serviceAccount.private_key, 'RS256');
    }
    return this.signingKeyPromise;
  }

  private async fetchFreshAccessToken(): Promise<string> {
    const nowSec = Math.floor(this.nowMs() / 1000);
    const privateKey = await this.getSigningKey();
    const assertion = await new SignJWT({ scope: FCM_SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(this.serviceAccount.client_email)
      .setSubject(this.serviceAccount.client_email)
      .setAudience(GOOGLE_TOKEN_AUDIENCE)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 3600)
      .sign(privateKey);

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });

    const response = await this.fetchFn(GOOGLE_TOKEN_AUDIENCE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`Failed to obtain Firebase OAuth2 token (HTTP ${response.status}).`);
    }

    const tokenPayload = (await response.json()) as {
      access_token?: unknown;
      expires_in?: unknown;
    };

    if (typeof tokenPayload.access_token !== 'string' || tokenPayload.access_token.length === 0) {
      throw new Error('Firebase OAuth2 token response missing access_token.');
    }

    const expiresInSec =
      typeof tokenPayload.expires_in === 'number' && tokenPayload.expires_in > 0
        ? tokenPayload.expires_in
        : 3600;

    this.cachedToken = {
      accessToken: tokenPayload.access_token,
      expiresAtMs: this.nowMs() + expiresInSec * 1000,
    };
    return this.cachedToken.accessToken;
  }
}
