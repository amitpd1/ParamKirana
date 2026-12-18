import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import sharp from 'sharp';
import type { StorageProvider, StoredImageResult } from './interfaces';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function hasAllowedImageMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly baseDir: string;
  private readonly baseUrl: string;

  constructor(@Optional() baseDir?: string, @Optional() baseUrl?: string) {
    this.baseDir = resolve(baseDir ?? process.env['STORAGE_DIR'] ?? './uploads');
    this.baseUrl = (baseUrl ?? process.env['MEDIA_BASE_URL'] ?? 'http://localhost:4000/uploads')
      .replace(/\/+$/, '');
  }

  async saveSanitizedImage(buffer: Buffer, folder: string): Promise<StoredImageResult> {
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image must be between 1 byte and 5 MB');
    }
    if (!hasAllowedImageMagicBytes(buffer)) {
      throw new BadRequestException('Only JPEG, PNG, and WebP images are allowed');
    }

    const safeFolder = folder.replace(/[^a-z0-9-_]/gi, '');
    const targetDir = join(this.baseDir, safeFolder);
    await mkdir(targetDir, { recursive: true });

    const id = randomUUID();
    const thumbFile = `${id}-200.webp`;
    const cardFile = `${id}-600.webp`;

    // sharp strips EXIF metadata by default when withMetadata() is omitted
    const [thumbBuf, cardBuf] = await Promise.all([
      sharp(buffer)
        .rotate()
        .resize(200, 200, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer(),
      sharp(buffer)
        .rotate()
        .resize(600, 600, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer(),
    ]);

    await Promise.all([
      writeFile(join(targetDir, thumbFile), thumbBuf),
      writeFile(join(targetDir, cardFile), cardBuf),
    ]);

    return {
      thumbUrl: `${this.baseUrl}/${safeFolder}/${thumbFile}`,
      cardUrl: `${this.baseUrl}/${safeFolder}/${cardFile}`,
    };
  }
}
