const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const env = require('../../setup/env');

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'video/mp4',
  'video/webm',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

function provider() {
  return env.cms.storageProvider;
}

function localRoot() {
  return env.cms.localDir;
}

function publicBase() {
  return env.cms.publicBaseUrl.replace(/\/+$/, '');
}

function uniqueKey(originalName, visibility) {
  const ext = path.extname(originalName || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8);
  const id = crypto.randomBytes(16).toString('hex');
  const prefix = visibility === 'public' ? 'cms/public' : 'cms/private';
  return `${prefix}/${id}${ext}`;
}

function sniffMime(buffer, declared) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buffer.slice(0, 4).toString() === '%PDF') return 'application/pdf';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) return 'image/gif';
  if (buffer.slice(4, 8).toString() === 'ftyp') return 'video/mp4';
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return 'video/webm';
  }
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && declared === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return declared;
  }
  if (declared && ALLOWED_MIME.has(declared)) return declared;
  return null;
}

async function putObject({ buffer, originalName, mimeType, visibility }) {
  if (buffer.length > env.cms.maxUploadBytes) {
    const error = new Error('File exceeds the configured size limit.');
    error.statusCode = 413;
    throw error;
  }
  const sniffed = sniffMime(buffer, mimeType);
  if (!sniffed || !ALLOWED_MIME.has(sniffed)) {
    const error = new Error('This file type is not allowed in the CMS media library.');
    error.statusCode = 415;
    throw error;
  }
  const key = uniqueKey(originalName, visibility);
  if (provider() === 's3' || provider() === 'r2') {
    const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
    const client = new S3Client({
      region: env.cms.s3.region,
      endpoint: env.cms.s3.endpoint || undefined,
      credentials: {
        accessKeyId: env.cms.s3.accessKeyId,
        secretAccessKey: env.cms.s3.secretAccessKey,
      },
    });
    await client.send(
      new PutObjectCommand({
        Bucket: env.cms.s3.bucket,
        Key: key,
        Body: buffer,
        ContentType: sniffed,
      })
    );
  } else {
    const full = path.join(localRoot(), key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer);
  }
  return { key, mimeType: sniffed, provider: provider() };
}

function publicUrlFor(asset) {
  if (!asset) return null;
  if (asset.visibility !== 'public') return null;
  const providerName = asset.storageProvider || asset.storage_provider;
  const key = asset.storageKey || asset.storage_key;
  if ((providerName === 's3' || providerName === 'r2') && publicBase()) {
    return `${publicBase()}/${key}`;
  }
  return `/api/v1/cms-assets/${asset.id}`;
}

async function readLocal(storageKey) {
  const full = path.join(localRoot(), storageKey);
  const resolved = path.resolve(full);
  if (!resolved.startsWith(path.resolve(localRoot()))) {
    const error = new Error('Invalid storage key.');
    error.statusCode = 400;
    throw error;
  }
  try {
    return await fs.readFile(resolved);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const error = new Error('Asset file was not found.');
      error.statusCode = 404;
      error.code = 'NOT_FOUND';
      throw error;
    }
    throw err;
  }
}

async function readStored(asset) {
  const mediaRepository = require('../../repositories/mediaRepository');
  const blob = await mediaRepository.getBlob(asset.id);
  if (blob) return Buffer.isBuffer(blob) ? blob : Buffer.from(blob);
  const providerName = asset.storageProvider || asset.storage_provider;
  const key = asset.storageKey || asset.storage_key;
  if (providerName === 's3' || providerName === 'r2') {
    const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
    const client = new S3Client({
      region: env.cms.s3.region,
      endpoint: env.cms.s3.endpoint || undefined,
      credentials: {
        accessKeyId: env.cms.s3.accessKeyId,
        secretAccessKey: env.cms.s3.secretAccessKey,
      },
    });
    const out = await client.send(new GetObjectCommand({ Bucket: env.cms.s3.bucket, Key: key }));
    const chunks = [];
    for await (const chunk of out.Body) chunks.push(chunk);
    return Buffer.concat(chunks);
  }
  return readLocal(key);
}

module.exports = {
  ALLOWED_MIME,
  putObject,
  publicUrlFor,
  readLocal,
  readStored,
};
