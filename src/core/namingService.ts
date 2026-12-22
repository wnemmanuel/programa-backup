import fs from 'fs';
import path from 'path';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export interface ArchiveIdentity {
  companyName: string;
  nit: string;
  verificationDigit: string;
  companyId: number;
  branchId: number;
}

/** Convierte un dato de identificación en un segmento válido para un archivo de Windows. */
function safeSegment(value: string | number): string {
  return String(value)
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
}

export function identityPrefix(identity: ArchiveIdentity): string {
  return [
    identity.companyName,
    identity.nit,
    identity.verificationDigit,
    identity.companyId,
    identity.branchId,
  ].map(safeSegment).join('-');
}

/**
 * Nombre base según la fecha, en español y sin depender del idioma del sistema.
 * Ejemplo: 20 de julio de 2026 -> "Julio_20_2026"
 */
export function baseNameForDate(date: Date): string {
  return `${MESES[date.getMonth()]}_${date.getDate()}_${date.getFullYear()}`;
}

/**
 * Devuelve la ruta completa (sin repetir nombres) del archivo .rar a crear.
 * Si el nombre ya existe, agrega "_2", luego "_3", etc.
 */
export function getArchivePath(
  destDir: string,
  date: Date = new Date(),
  identity?: ArchiveIdentity
): string {
  const datedName = baseNameForDate(date);
  const base = identity ? `${identityPrefix(identity)}-${datedName}` : datedName;
  let candidate = path.join(destDir, `${base}.rar`);
  let n = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(destDir, `${base}_${n}.rar`);
    n++;
  }
  return candidate;
}
