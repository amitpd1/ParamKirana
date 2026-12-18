import type { NextResponse } from 'next/server';
import { handleStoreManifestGet } from '@/lib/store-manifest';

export async function GET(
  _request: Request,
  context: { params: Promise<{ store: string }> },
): Promise<NextResponse> {
  const { store } = await context.params;
  return handleStoreManifestGet(store);
}
