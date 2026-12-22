import fs from 'fs';
import path from 'path';
import { BackupConfig } from '../config/types';
import { validateConfig } from '../config/configService';
import { compress } from './compressor';
import { getArchivePath } from './namingService';
import { detectOpenFiles } from './openFileDetector';
import { formatBytes, validateAll, ValidationResult } from './validator';

export type BackupStage =
  | 'starting'
  | 'validating'
  | 'checking-open-files'
  | 'compressing'
  | 'testing'
  | 'completed'
  | 'failed';

export interface BackupProgress {
  stage: BackupStage;
  message: string;
  percent: number;
}

export interface BackupRuntimeOptions {
  lockFilePath: string;
  logFilePath: string;
  onProgress?: (progress: BackupProgress) => void;
}

export interface BackupRunResult {
  ok: boolean;
  status: 'success' | 'warning' | 'busy' | 'validation-failed' | 'open-files' | 'failed';
  message: string;
  archivePath?: string;
  sizeBytes?: number;
  durationMs?: number;
  openFiles?: string[];
  validation?: ValidationResult;
}

interface LockHandle {
  release(): Promise<void>;
}

async function acquireLock(lockFilePath: string): Promise<LockHandle | null> {
  await fs.promises.mkdir(path.dirname(lockFilePath), { recursive: true });

  const create = async (): Promise<LockHandle> => {
    const handle = await fs.promises.open(lockFilePath, 'wx');
    await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
    return {
      async release() {
        await handle.close().catch(() => undefined);
        await fs.promises.unlink(lockFilePath).catch(() => undefined);
      },
    };
  };

  try {
    return await create();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }

  // Recupera un lock abandonado solamente cuando su proceso ya no existe.
  try {
    const lock = JSON.parse(await fs.promises.readFile(lockFilePath, 'utf8')) as { pid?: number };
    if (typeof lock.pid === 'number') {
      try {
        process.kill(lock.pid, 0);
        return null;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'ESRCH') return null;
      }
    }
    await fs.promises.unlink(lockFilePath);
    return await create();
  } catch {
    return null;
  }
}

async function appendLog(logFilePath: string, level: string, message: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(logFilePath), { recursive: true });
  const line = `${new Date().toISOString()} [${level}] ${message}\n`;
  await fs.promises.appendFile(logFilePath, line, 'utf8').catch(() => undefined);
}

export async function runBackup(
  config: BackupConfig,
  runtime: BackupRuntimeOptions
): Promise<BackupRunResult> {
  const started = Date.now();
  let lastPercent = 0;
  const report = (stage: BackupStage, message: string, percent = lastPercent) => {
    lastPercent = Math.max(lastPercent, Math.min(100, percent));
    runtime.onProgress?.({ stage, message, percent: lastPercent });
    void appendLog(runtime.logFilePath, stage === 'failed' ? 'ERROR' : 'INFO', message);
  };

  report('starting', 'Iniciando el proceso de backup', 1);
  const lock = await acquireLock(runtime.lockFilePath);
  if (!lock) {
    return { ok: false, status: 'busy', message: 'Ya hay otro backup en ejecución' };
  }

  let partialPath: string | undefined;
  try {
    const shape = validateConfig(config);
    if (!shape.ok) {
      const message = shape.errors.join('\n');
      report('failed', message);
      return { ok: false, status: 'validation-failed', message };
    }

    report('validating', 'Validando carpetas, WinRAR y espacio disponible', 5);
    const validation = await validateAll(config);
    if (!validation.ok) {
      const message = validation.errors.join('\n');
      report('failed', message);
      return { ok: false, status: 'validation-failed', message, validation };
    }
    report(
      'validating',
      `Orígenes validados: ${formatBytes(validation.totalSourceBytes)}; espacio suficiente`,
      15
    );

    report('checking-open-files', 'Comprobando si hay archivos abiertos', 18);
    const scan = await detectOpenFiles(config.sourcePaths);
    if (scan.scanError) {
      const message = `No fue posible comprobar los archivos abiertos: ${scan.scanError}`;
      report('failed', message);
      return { ok: false, status: 'failed', message, validation };
    }
    if (scan.openFiles.length > 0) {
      const message = `Se encontraron ${scan.openFiles.length} archivos abiertos. Cierra la aplicación que los utiliza y vuelve a intentarlo.`;
      report('failed', message);
      return {
        ok: false,
        status: 'open-files',
        message,
        openFiles: scan.openFiles,
        validation,
      };
    }

    const archivePath = getArchivePath(config.destinationPath, new Date(), config);
    partialPath = archivePath.replace(/\.rar$/i, '.partial.rar');
    report('compressing', `Creando ${path.basename(archivePath)}`, 20);
    const result = await compress({
      winrarPath: config.winrarPath,
      compressionLevel: config.compressionLevel,
      sourcePaths: config.sourcePaths,
      archivePath: partialPath,
      onOutput: (line) => report('compressing', line),
      onProgress: (percent) =>
        report('compressing', `Comprimiendo archivos: ${percent}%`, 20 + Math.round(percent * 0.7)),
      onVerifying: () => report('testing', 'Verificando la integridad del archivo', 92),
    });

    if (!result.ok) {
      const message = result.error ?? 'WinRAR no pudo crear el backup';
      report('failed', message);
      return { ok: false, status: 'failed', message, durationMs: Date.now() - started, validation };
    }

    report('testing', 'La prueba de integridad terminó correctamente', 98);
    await fs.promises.rename(partialPath, archivePath);
    partialPath = undefined;
    const message = `Backup creado correctamente: ${path.basename(archivePath)} (${formatBytes(result.sizeBytes)})`;
    report('completed', message, 100);
    return {
      ok: true,
      status: result.warning ? 'warning' : 'success',
      message,
      archivePath,
      sizeBytes: result.sizeBytes,
      durationMs: Date.now() - started,
      validation,
    };
  } catch (error) {
    const message = `El backup falló: ${(error as Error).message}`;
    report('failed', message);
    return { ok: false, status: 'failed', message, durationMs: Date.now() - started };
  } finally {
    if (partialPath) await fs.promises.unlink(partialPath).catch(() => undefined);
    await lock.release();
  }
}
