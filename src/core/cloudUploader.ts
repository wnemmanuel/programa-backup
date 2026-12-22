import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { BackupConfig } from '../config/types';

const PRESIGNED_URL_ENDPOINT = 'https://backend.zoenube.com/api/empresas/backups/presigned-url';

export interface CloudUploadResult {
  ok: boolean;
  message: string;
  fileName?: string;
  etag?: string;
}

export interface CloudUploadProgress {
  percent: number;
  uploadedBytes: number;
  totalBytes: number;
  message: string;
}

interface PresignedUpload {
  url: string;
  headers: Record<string, string>;
}

export function cloudFileName(archivePath: string): string {
  return path.basename(archivePath).replace(/\s+/g, '_');
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

function presignedUploadFrom(value: unknown): PresignedUpload | undefined {
  const root = objectValue(value);
  if (!root) return undefined;
  const nested = objectValue(root.data);
  const source = nested ?? root;
  const urlKeys = ['presignedUrl', 'presigned_url', 'uploadUrl', 'upload_url', 'url'];
  const url = urlKeys.map((key) => source[key]).find((item) => typeof item === 'string');
  if (typeof url !== 'string' || !url.startsWith('http')) return undefined;

  const rawHeaders = objectValue(source.headers);
  const headers: Record<string, string> = {};
  for (const [key, headerValue] of Object.entries(rawHeaders ?? {})) {
    if (typeof headerValue === 'string') headers[key] = headerValue;
  }
  return { url, headers };
}

async function requestPresignedUpload(config: BackupConfig, fileName: string): Promise<PresignedUpload> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(PRESIGNED_URL_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nit: config.nit,
        empresa_id: config.companyId,
        sucursal_id: config.branchId,
        fileName,
      }),
      signal: controller.signal,
    });
    const body = await response.text();
    let payload: unknown;
    try {
      payload = body ? JSON.parse(body) : {};
    } catch {
      payload = {};
    }
    if (!response.ok) {
      const detail = objectValue(payload)?.message;
      throw new Error(typeof detail === 'string' ? detail : `El servidor respondió HTTP ${response.status}`);
    }
    const upload = presignedUploadFrom(payload);
    if (!upload) throw new Error('El servidor no devolvió una URL de subida válida');
    return upload;
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new Error('El servidor tardó demasiado en generar la URL de subida');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function putFile(
  filePath: string,
  upload: PresignedUpload,
  onProgress?: (progress: CloudUploadProgress) => void
): Promise<string | undefined> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) throw new Error('El backup generado ya no está disponible');
  const target = new URL(upload.url);
  const transport = target.protocol === 'https:' ? https : http;
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    ...upload.headers,
    'Content-Length': String(stat.size),
  };

  return new Promise((resolve, reject) => {
    let uploadedBytes = 0;
    let lastPercent = -1;
    const reportProgress = (chunkBytes: number) => {
      uploadedBytes += chunkBytes;
      const percent = stat.size === 0 ? 100 : Math.min(100, Math.floor((uploadedBytes / stat.size) * 100));
      if (percent === lastPercent) return;
      lastPercent = percent;
      onProgress?.({
        percent,
        uploadedBytes: Math.min(uploadedBytes, stat.size),
        totalBytes: stat.size,
        message: `Subiendo backup a la nube: ${percent}%`,
      });
    };
    onProgress?.({ percent: 0, uploadedBytes: 0, totalBytes: stat.size, message: 'Iniciando subida a la nube' });
    const request = transport.request(target, { method: 'PUT', headers }, (response) => {
      let responseBody = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        if (responseBody.length < 8_000) responseBody += chunk;
      });
      response.on('end', () => {
        const status = response.statusCode ?? 0;
        if (status >= 200 && status < 300) {
          resolve(typeof response.headers.etag === 'string' ? response.headers.etag : undefined);
        } else {
          reject(new Error(`S3 rechazó la subida (HTTP ${status})${responseBody ? `: ${responseBody}` : ''}`));
        }
      });
    });
    request.setTimeout(300_000, () => request.destroy(new Error('La subida a S3 agotó el tiempo de espera')));
    request.on('error', reject);
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk: string | Buffer) => {
      reportProgress(typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length);
    });
    stream.on('error', (error) => request.destroy(error));
    stream.pipe(request);
  });
}

export async function uploadBackupToCloud(
  archivePath: string,
  config: BackupConfig,
  onProgress?: (progress: CloudUploadProgress) => void
): Promise<CloudUploadResult> {
  try {
    const fileName = cloudFileName(archivePath);
    onProgress?.({ percent: 0, uploadedBytes: 0, totalBytes: 0, message: 'Solicitando enlace seguro de subida' });
    const upload = await requestPresignedUpload(config, fileName);
    const etag = await putFile(archivePath, upload, onProgress);
    return { ok: true, message: `Backup subido correctamente: ${fileName}`, fileName, etag };
  } catch (error) {
    return { ok: false, message: `No se pudo subir el backup: ${(error as Error).message}` };
  }
}
