export interface EmailConfig {
  enabled: boolean;
  to: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  notifyOnSuccess: boolean;
  notifyOnFailure: boolean;
}

export interface BackupConfig {
  /** Datos que identifican la empresa y forman el prefijo del archivo de backup. */
  companyName: string;
  nit: string;
  verificationDigit: string;
  companyId: number;
  branchId: number;
  /** Una o varias carpetas origen (pueden estar en C:, D:, Z: de red, etc.) */
  sourcePaths: string[];
  /** Carpeta donde se guardan los .rar */
  destinationPath: string;
  /** Hora diaria en formato "HH:mm" (24h) */
  scheduleTime: string;
  runAsService: boolean;
  retentionDays: number;
  winrarPath: string;
  /** Nivel de compresión de rar.exe: m0 (sin comprimir) ... m5 (máximo) */
  compressionLevel: string;
  lockFilePath: string;
  logFilePath: string;
  email: EmailConfig;
  /** Espacio libre extra que debe sobrar en destino además del tamaño del origen */
  minFreeSpaceMarginMB: number;
}

export interface ConfigValidationResult {
  ok: boolean;
  errors: string[];
}
