import fs from 'fs';
import path from 'path';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/**
 * Nombre base según la fecha, en español y sin depender del idioma del sistema.
 * Ejemplo: 20 de julio de 2026 -> "Julio_20_2026"
 */
export function baseNameForDate(date: Date): string {
  return `${MESES[date.getMonth()]}_${date.getDate()}_${date.getFullYear()}`;
}

/**
 * Devuelve la ruta completa (sin repetir nombres) del archivo .rar a crear.
 * Si "Julio_20_2026.rar" ya existe, devuelve "Julio_20_2026_2.rar", luego "_3", etc.
 */
export function getArchivePath(destDir: string, date: Date = new Date()): string {
  const base = baseNameForDate(date);
  let candidate = path.join(destDir, `${base}.rar`);
  let n = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(destDir, `${base}_${n}.rar`);
    n++;
  }
  return candidate;
}
