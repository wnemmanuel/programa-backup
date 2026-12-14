import fs from 'fs';
import path from 'path';
import { BackupConfig, ConfigValidationResult } from './types';

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const COMPRESSION_LEVELS = new Set(['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);

export const DEFAULT_CONFIG: BackupConfig = {
  sourcePaths: [],
  destinationPath: '',
  scheduleTime: '23:30',
  runAsService: false,
  retentionDays: 30,
  winrarPath: 'C:\\Program Files\\WinRAR\\rar.exe',
  compressionLevel: 'm3',
  lockFilePath: '',
  logFilePath: '',
  email: {
    enabled: false,
    to: '',
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    notifyOnSuccess: false,
    notifyOnFailure: true,
  },
  minFreeSpaceMarginMB: 500,
};

export function validateConfig(config: BackupConfig): ConfigValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(config.sourcePaths) || config.sourcePaths.length === 0) {
    errors.push('Agrega al menos una carpeta origen');
  } else {
    const normalized = new Set<string>();
    for (const source of config.sourcePaths) {
      if (typeof source !== 'string' || !source.trim()) {
        errors.push('Todas las rutas origen deben ser válidas');
        continue;
      }
      const key = path.normalize(source).toLocaleLowerCase('es');
      if (normalized.has(key)) errors.push(`La carpeta origen está repetida: ${source}`);
      normalized.add(key);
    }
  }
  if (typeof config.destinationPath !== 'string' || !config.destinationPath.trim()) {
    errors.push('Selecciona una carpeta destino');
  }
  if (!TIME_PATTERN.test(config.scheduleTime)) errors.push('La hora debe tener el formato HH:mm');
  if (!Number.isInteger(config.retentionDays) || config.retentionDays < 1) {
    errors.push('Los días de retención deben ser un entero mayor que cero');
  }
  if (!COMPRESSION_LEVELS.has(config.compressionLevel)) {
    errors.push('El nivel de compresión debe estar entre m0 y m5');
  }
  if (!Number.isFinite(config.minFreeSpaceMarginMB) || config.minFreeSpaceMarginMB < 0) {
    errors.push('El margen de espacio libre no puede ser negativo');
  }
  return { ok: errors.length === 0, errors };
}

function mergeConfig(value: Partial<BackupConfig>): BackupConfig {
  return {
    ...DEFAULT_CONFIG,
    ...value,
    sourcePaths: Array.isArray(value.sourcePaths) ? value.sourcePaths : [],
    email: { ...DEFAULT_CONFIG.email, ...(value.email ?? {}) },
  };
}

export async function loadConfig(configPath: string): Promise<BackupConfig> {
  try {
    const raw = await fs.promises.readFile(configPath, 'utf8');
    return mergeConfig(JSON.parse(raw) as Partial<BackupConfig>);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...DEFAULT_CONFIG };
    throw new Error(`No se pudo leer la configuración: ${(error as Error).message}`);
  }
}

export async function saveConfig(configPath: string, value: BackupConfig): Promise<BackupConfig> {
  const config = mergeConfig(value);
  const validation = validateConfig(config);
  if (!validation.ok) throw new Error(validation.errors.join('\n'));
  await fs.promises.mkdir(path.dirname(configPath), { recursive: true });
  const temporary = `${configPath}.tmp`;
  await fs.promises.writeFile(temporary, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  await fs.promises.rename(temporary, configPath);
  return config;
}
