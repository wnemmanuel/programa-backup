import { spawn } from 'child_process';
import fs from 'fs';

export interface CompressOptions {
  winrarPath: string;
  /** m0 (sin comprimir) ... m5 (máximo) */
  compressionLevel: string;
  sourcePaths: string[];
  archivePath: string;
  /** Recibe cada línea de salida de WinRAR (para el log). */
  onOutput?: (line: string) => void;
  /** Porcentaje global informado por WinRAR durante la creación (0..100). */
  onProgress?: (percent: number) => void;
  /** Se invoca justo antes de probar la integridad del archivo. */
  onVerifying?: () => void;
}

export interface CompressResult {
  ok: boolean;
  exitCode: number | null;
  /** true si WinRAR terminó con advertencias (código 1), p. ej. archivos en uso omitidos */
  warning: boolean;
  sizeBytes: number;
  durationMs: number;
  error?: string;
}

/** Significado de los códigos de salida de rar.exe. */
const RAR_EXIT_MESSAGES: Record<number, string> = {
  1: 'Advertencia: algún archivo no se pudo leer o procesar',
  2: 'Error fatal',
  3: 'Error de CRC (datos corruptos)',
  4: 'Se intentó modificar un archivo bloqueado',
  5: 'Error de escritura en disco',
  6: 'Error al abrir un archivo',
  7: 'Parámetro de línea de comandos incorrecto',
  8: 'Memoria insuficiente',
  9: 'Error al crear el archivo .rar',
  10: 'No hay archivos que coincidan con lo solicitado',
  255: 'Operación cancelada por el usuario',
};

/**
 * Ejecuta rar.exe sin bloquear Node (spawn asíncrono, apto para varios GB).
 * Devuelve el código de salida y la salida por líneas; nunca carga todo en memoria.
 */
function runRar(
  exe: string,
  args: string[],
  onOutput?: (line: string) => void,
  onProgress?: (percent: number) => void
): Promise<{ code: number | null; spawnError?: string }> {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(exe, args, { windowsHide: true });
    } catch (err) {
      resolve({ code: null, spawnError: (err as Error).message });
      return;
    }

    let buffer = '';
    let progressBuffer = '';
    let lastProgress = -1;
    const handle = (chunk: Buffer) => {
      const text = chunk.toString();
      buffer += text;
      // WinRAR actualiza el porcentaje usando retrocesos, no líneas nuevas.
      progressBuffer = `${progressBuffer}${text}`.slice(-256);
      const matches = [...progressBuffer.matchAll(/(?:^|[^\d])(\d{1,3})%/g)];
      const latest = matches.at(-1);
      if (latest && onProgress) {
        const percent = Math.min(100, Number(latest[1]));
        if (percent > lastProgress) {
          lastProgress = percent;
          onProgress(percent);
        }
      }
      const lines = buffer.split(/\r?\n|\r/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const clean = line.trim();
        if (clean && onOutput) onOutput(clean);
      }
    };
    child.stdout.on('data', handle);
    child.stderr.on('data', handle);
    child.on('error', (err) => resolve({ code: null, spawnError: err.message }));
    child.on('close', (code) => {
      if (buffer.trim() && onOutput) onOutput(buffer.trim());
      resolve({ code });
    });
  });
}

/** Elimina un .rar incompleto o dañado (si existe). */
async function removePartial(archivePath: string): Promise<void> {
  try {
    await fs.promises.unlink(archivePath);
  } catch {
    /* no existe, nada que borrar */
  }
}

/**
 * Crea el .rar con todas las carpetas origen y luego verifica su integridad.
 * Si algo falla, borra el archivo parcial para no dejar copias corruptas.
 */
export async function compress(opts: CompressOptions): Promise<CompressResult> {
  const started = Date.now();
  const fail = (error: string, exitCode: number | null = null): CompressResult => ({
    ok: false,
    exitCode,
    warning: false,
    sizeBytes: 0,
    durationMs: Date.now() - started,
    error,
  });

  const args = [
    'a',          // agregar al archivo
    '-r',         // incluir subcarpetas
<<<<<<< HEAD
    '-x*.bak',    // excluir archivos .bak en todos los niveles
=======
>>>>>>> af738d9310238001d6459ad207db14a6ce47ddd3
    '-ep1',       // no guardar la ruta base completa
    '-y',         // responder "sí" a cualquier pregunta (nunca esperar al usuario)
    '-idn',       // oculta nombres, pero conserva el porcentaje global
    `-${opts.compressionLevel}`,
    opts.archivePath,
    ...opts.sourcePaths,
  ];

  const created = await runRar(opts.winrarPath, args, opts.onOutput, opts.onProgress);
  if (created.spawnError) {
    await removePartial(opts.archivePath);
    return fail(`No se pudo ejecutar WinRAR: ${created.spawnError}`);
  }
  const code = created.code;
  if (code !== 0 && code !== 1) {
    await removePartial(opts.archivePath);
    const msg = RAR_EXIT_MESSAGES[code ?? -1] ?? 'Error desconocido';
    return fail(`WinRAR terminó con código ${code}: ${msg}`, code);
  }

  // Verificación de integridad del archivo recién creado
  opts.onVerifying?.();
  const tested = await runRar(opts.winrarPath, ['t', '-y', opts.archivePath], opts.onOutput);
  if (tested.spawnError || tested.code !== 0) {
    await removePartial(opts.archivePath);
    return fail(
      `El archivo creado no pasó la prueba de integridad (código ${tested.code ?? 'n/a'}); se eliminó`,
      tested.code
    );
  }

  const size = (await fs.promises.stat(opts.archivePath)).size;
  return {
    ok: true,
    exitCode: code,
    warning: code === 1,
    sizeBytes: size,
    durationMs: Date.now() - started,
  };
}
