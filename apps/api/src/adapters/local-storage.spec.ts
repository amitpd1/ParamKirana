import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { LocalStorageProvider } from './local-storage.provider';

describe('LocalStorageProvider (Sharp WebP sanitization)', () => {
  it('accepts valid PNG/JPEG, outputs 200px & 600px WebP, and rejects spoofed files', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'pk-upload-test-'));
    try {
      const storage = new LocalStorageProvider(tempDir, 'http://localhost:4000/uploads');

      const validPng = await sharp({
        create: {
          width: 800,
          height: 800,
          channels: 3,
          background: { r: 15, g: 118, b: 110 },
        },
      })
        .png()
        .toBuffer();

      const saved = await storage.saveSanitizedImage(validPng, 'products');
      expect(saved.thumbUrl).toMatch(/^http:\/\/localhost:4000\/uploads\/products\/.*-200\.webp$/);
      expect(saved.cardUrl).toMatch(/^http:\/\/localhost:4000\/uploads\/products\/.*-600\.webp$/);

      const spoofedText = Buffer.from('not-actually-an-image-payload-123456');
      await expect(storage.saveSanitizedImage(spoofedText, 'products')).rejects.toThrow();
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
