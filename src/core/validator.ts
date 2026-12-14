import fs from 'fs';
import path from 'path';
import checkDiskSpace from 'check-disk-space';
import { BackupConfig } from '../config/types';

export interface SourceCheck {
  path: string;
  ok: boolean;
  /** Tamaño total en bytes (solo si ok) */
  sizeBytes: number;
  error?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  sources: SourceCheck[];
  totalSourceBytes: number;
  requiredBytes: number;
  freeBytes: number | null;
}

const MB = 1024 * 1024;

/** Formatea bytes en una cadena legible (para logs y correos). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(2)} ${units[i]}`;
}

/**
 * En Windows, devuelve la raíz de unidad ("Z:\") de una ruta, o null si no tiene.
 */
function driveRoot(p: string): string | null {
  const match = /^([a-zA-Z]:)[\\/]/.exec(p);
  return match ? `${match[1]}\\` : null;
}

/**
 * Distingue "la unidad no está disponible" (ej. Z: desconectada) de
 * "la carpeta no existe", para dar un mensaje de error útil.
 */
async function pathExistsDetailed(p: string): Promise<{ exists: boolean; error?: string }> {
  if (process.platform === 'win32') {
    const root = driveRoot(p);
    if (root) {
      try {
        await fs.promises.access(root);
      } catch {
        return { exists: false, error: `La unidad ${root} no está disponible (¿unidad de red desconectada?)` };
      }
    }
  }
  try {
    await fs.promises.access(p, fs.constants.R_OK);
    return { exists: true };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { exists: false, error: 'La carpeta no existe' };
    if (code === 'EACCES' || code === 'EPERM') return { exists: false, error: 'Sin permisos de lectura' };
    return { exists: false, error: `No se pudo acceder: ${(err as Error).message}` };
  }
}

/**
 * Suma el tamaño de todos los archivos de una carpeta, recorriéndola de forma
 * asíncrona y sin cargar todo en memoria (apta para carpetas de varios GB).
 * Los archivos/subcarpetas ilegibles se omiten y se cuentan en `skipped`.
 */
export async function getFolderSize(dir: string): Promise<{ bytes: number; skipped: number }> {
  let bytes = 0;
  let skipped = 0;
  const pending: string[] = [dir];

  while (pending.length > 0) {
    const current = pending.pop() as string;
    let handle: fs.Dir;
    try {
      handle = await fs.promises.opendir(current);
    } catch {
      skipped++;
      continue;
    }
    for await (const entry of handle) {
      const full = path.join(current, entry.name);
      try {
        if (entry.isDirectory()) {
          pending.push(full);
<<<<<<< HEAD
        } else if (entry.isFile() && !entry.name.toLowerCase().endsWith('.bak')) {
=======
        } else if (entry.isFile()) {
>>>>>>> af738d9310238001d6459ad207db14a6ce47ddd3
          bytes += (await fs.promises.stat(full)).size;
        }
      } catch {
        skipped++;
      }
    }
  }
  return { bytes, skipped };
}

/** Valida que cada carpeta origen exista, sea carpeta y sea legible; calcula su tamaño. */
export async function validateSources(sourcePaths: string[]): Promise<SourceCheck[]> {
  const results: SourceCheck[] = [];
  for (const p of sourcePaths) {
    const detail = await pathExistsDetailed(p);
    if (!detail.exists) {
      results.push({ path: p, ok: false, sizeBytes: 0, error: detail.error });
      continue;
    }
    const stat = await fs.promises.stat(p);
    if (!stat.isDirectory()) {
      results.push({ path: p, ok: false, sizeBytes: 0, error: 'La ruta existe pero no es una carpeta' });
      continue;
    }
    const { bytes } = await getFolderSize(p);
    results.push({ path: p, ok: true, sizeBytes: bytes });
  }
  return results;
}

/**
 * Crea la carpeta destino si no existe y comprueba que se pueda escribir en ella.
 * Devuelve un mensaje de error, o null si todo está bien.
 */
export async function ensureDestination(dest: string): Promise<string | null> {
  if (process.platform === 'win32') {
    const root = driveRoot(dest);
    if (root) {
      try {
        await fs.promises.access(root);
      } catch {
        return `La unidad destino ${root} no está disponible (¿unidad de red desconectada?)`;
      }
    }
  }
  try {
    await fs.promises.mkdir(dest, { recursive: true });
  } catch (err) {
    return `No se pudo crear la carpeta destino: ${(err as Error).message}`;
  }
  // Prueba real de escritura
  const probe = path.join(dest, `.write-test-${process.pid}`);
  try {
    await fs.promises.writeFile(probe, 'ok');
    await fs.promises.unlink(probe);
  } catch (err) {
    return `No se puede escribir en la carpeta destino: ${(err as Error).message}`;
  }
  return null;
}

/** Valida el ejecutable de WinRAR configurado. */
async function validateWinrar(winrarPath: string): Promise<string | null> {
  try {
    const stat = await fs.promises.stat(winrarPath);
    if (!stat.isFile()) return `La ruta de WinRAR no es un archivo: ${winrarPath}`;
    return null;
  } catch {
    return `No se encontró rar.exe en: ${winrarPath}`;
  }
}

/**
 * Validación completa previa al backup:
 * origen(es), WinRAR, destino (se crea si falta) y espacio en disco.
 * No lanza excepciones: acumula todos los errores para reportarlos juntos.
 */
export async function validateAll(config: BackupConfig): Promise<ValidationResult> {
  const errors: string[] = [];

  if (!config.sourcePaths || config.sourcePaths.length === 0) {
    errors.push('No hay carpetas origen configuradas');
  }

  const sources = await validateSources(config.sourcePaths ?? []);
  for (const s of sources) {
    if (!s.ok) errors.push(`Origen "${s.path}": ${s.error}`);
  }
  const totalSourceBytes = sources.reduce((sum, s) => sum + s.sizeBytes, 0);

  const winrarError = await validateWinrar(config.winrarPath);
  if (winrarError) errors.push(winrarError);

  const destError = await ensureDestination(config.destinationPath);
  if (destError) errors.push(destError);

  // Estimación conservadora: el .rar no suele superar el tamaño del origen.
  const requiredBytes = totalSourceBytes + config.minFreeSpaceMarginMB * MB;
  let freeBytes: number | null = null;

  if (!destError) {
    try {
      const disk = await checkDiskSpace(config.destinationPath);
      freeBytes = disk.free;
      if (freeBytes < requiredBytes) {
        errors.push(
          `Espacio insuficiente en destino: se necesitan ${formatBytes(requiredBytes)} ` +
            `(origen ${formatBytes(totalSourceBytes)} + margen ${config.minFreeSpaceMarginMB} MB) ` +
            `y hay ${formatBytes(freeBytes)} libres`
        );
      }
    } catch (err) {
      errors.push(`No se pudo verificar el espacio en disco: ${(err as Error).message}`);
    }
  }

  return { ok: errors.length === 0, errors, sources, totalSourceBytes, requiredBytes, freeBytes };
}
