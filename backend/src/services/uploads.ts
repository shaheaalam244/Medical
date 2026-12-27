import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { detectDocumentType, detectImageType, isExecutableBuffer } from '../utils/security.js';

if (env.CLOUDINARY_ENABLED) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export type PublicImagePrefix =
  | 'logo'
  | 'favicon'
  | 'pharmacist'
  | 'store'
  | 'category'
  | 'product'
  | 'visit'
  | 'homepage';

export type PrivateDocPrefix = 'licence' | 'pharmacist-doc';

function getCloudinaryFolder(prefix: PublicImagePrefix | PrivateDocPrefix): string {
  const storeId = env.STORE_ID || 'primary';
  switch (prefix) {
    case 'logo':
    case 'favicon':
      return `medical-store/${storeId}/branding`;
    case 'product':
      return `medical-store/${storeId}/medicines`;
    case 'category':
      return `medical-store/${storeId}/categories`;
    case 'pharmacist':
      return `medical-store/${storeId}/pharmacists`;
    case 'store':
    case 'visit':
      return `medical-store/${storeId}/store-photos`;
    case 'homepage':
      return `medical-store/${storeId}/homepage`;
    case 'licence':
      return `medical-store/${storeId}/private/licences`;
    case 'pharmacist-doc':
      return `medical-store/${storeId}/private/certificates`;
  }
}

async function ensureUploadDirs(): Promise<{ publicDir: string; privateDir: string }> {
  const publicDir = path.join(env.UPLOADS_ROOT, 'public');
  const privateDir = path.join(env.UPLOADS_ROOT, 'private');
  await fs.mkdir(publicDir, { recursive: true });
  await fs.mkdir(privateDir, { recursive: true });
  return { publicDir, privateDir };
}

async function uploadPublicImageToCloudinary(
  buffer: Buffer,
  prefix: PublicImagePrefix
): Promise<{ url: string; publicId: string }> {
  const folder = getCloudinaryFolder(prefix);
  const optimized = await sharp(buffer)
    .rotate()
    .resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        format: 'webp',
        transformation: [{ quality: 'auto', fetch_format: 'auto' }],
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error('Cloudinary upload failed'));
          return;
        }
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(optimized);
  });
}

async function uploadPrivateDocToCloudinary(
  buffer: Buffer,
  prefix: PrivateDocPrefix,
  isPdf: boolean
): Promise<{ publicId: string; format: string }> {
  const folder = getCloudinaryFolder(prefix);
  const payload = isPdf
    ? buffer
    : await sharp(buffer)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 88 })
        .toBuffer();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: isPdf ? 'raw' : 'image',
        type: 'authenticated',
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error('Cloudinary private upload failed'));
          return;
        }
        resolve({ publicId: result.public_id, format: result.format || (isPdf ? 'pdf' : 'webp') });
      }
    );
    stream.end(payload);
  });
}

export function getSignedPrivateAssetUrl(
  publicId: string,
  resourceType: 'image' | 'raw' = 'image',
  format?: string
): string {
  if (!env.CLOUDINARY_ENABLED) return '';
  const expiresAt = Math.floor(Date.now() / 1000) + 60; // 60s short-lived URL
  const inferredFormat = format || (resourceType === 'raw' ? 'pdf' : 'webp');
  return cloudinary.utils.private_download_url(publicId, inferredFormat, {
    resource_type: resourceType,
    type: 'authenticated',
    expires_at: expiresAt,
  });
}

export function resolvePublicImageUrl(storedValue: string | undefined | null): string {
  if (!storedValue) return '';
  if (storedValue.startsWith('http://') || storedValue.startsWith('https://') || storedValue.startsWith('/')) {
    return storedValue;
  }
  return `/api/v1/public/uploads/${storedValue}`;
}

export async function savePublicImage(
  buffer: Buffer,
  prefix: PublicImagePrefix
): Promise<string> {
  if (isExecutableBuffer(buffer)) {
    throw new Error('Active or executable content is not permitted');
  }
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error('Invalid image format. Only PNG, JPEG, and WEBP are allowed.');
  }

  if (env.CLOUDINARY_ENABLED) {
    const uploaded = await uploadPublicImageToCloudinary(buffer, prefix);
    return uploaded.url;
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('Cloudinary is required in production for image uploads');
  }

  const { publicDir } = await ensureUploadDirs();
  const filename = `${prefix}-${crypto.randomUUID()}.webp`;
  const targetPath = path.join(publicDir, filename);

  // Re-encode with sharp to strip metadata and neutralize any polyglot payloads
  await sharp(buffer)
    .rotate()
    .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86 })
    .toFile(targetPath);

  return filename;
}

export async function savePrivateDocument(buffer: Buffer, prefix: PrivateDocPrefix): Promise<string> {
  if (isExecutableBuffer(buffer)) {
    throw new Error('Active or executable content is not permitted');
  }
  const detected = detectDocumentType(buffer);
  if (!detected) {
    throw new Error('Invalid document format. Only PDF, JPG, JPEG, PNG, and WEBP are allowed.');
  }

  if (env.CLOUDINARY_ENABLED) {
    const isPdf = detected === 'pdf';
    const uploaded = await uploadPrivateDocToCloudinary(buffer, prefix, isPdf);
    return `cld:${isPdf ? 'raw' : 'image'}:${uploaded.format}:${uploaded.publicId}`;
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('Cloudinary is required in production for private document uploads');
  }

  const { privateDir } = await ensureUploadDirs();
  const ext = detected === 'pdf' ? 'pdf' : 'webp';
  const filename = `${prefix}-${crypto.randomUUID()}.${ext}`;
  const targetPath = path.join(privateDir, filename);

  if (detected === 'pdf') {
    await fs.writeFile(targetPath, buffer);
  } else {
    await sharp(buffer)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toFile(targetPath);
  }

  return filename;
}

export function resolveSafeUploadPath(scope: 'public' | 'private', filename: string): string | null {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const dir = path.join(env.UPLOADS_ROOT, scope);
  const full = path.resolve(dir, filename);
  if (!full.startsWith(path.resolve(dir) + path.sep)) return null;
  return full;
}
