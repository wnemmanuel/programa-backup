import { spawn } from 'child_process';

export interface OpenFileScanResult {
  openFiles: string[];
  scanError?: string;
}

function encodedPowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

/**
 * Intenta abrir cada archivo sin permitir acceso compartido. En Windows esto
 * detecta los bloqueos habituales de DBF/CDX y de otras aplicaciones.
 */
export async function detectOpenFiles(sourcePaths: string[]): Promise<OpenFileScanResult> {
  if (process.platform !== 'win32') return { openFiles: [] };

  const pathsBase64 = Buffer.from(JSON.stringify(sourcePaths), 'utf8').toString('base64');
  const script = `
$ErrorActionPreference = 'Stop'
$json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${pathsBase64}'))
$roots = ConvertFrom-Json -InputObject $json
$locked = [System.Collections.Generic.List[string]]::new()
foreach ($root in $roots) {
  $files = Get-ChildItem -LiteralPath $root -File -Recurse -Force -ErrorAction SilentlyContinue
  foreach ($file in $files) {
<<<<<<< HEAD
    if ($file.Extension -ieq '.bak') { continue }
=======
>>>>>>> af738d9310238001d6459ad207db14a6ce47ddd3
    try {
      $stream = [System.IO.File]::Open(
        $file.FullName,
        [System.IO.FileMode]::Open,
        [System.IO.FileAccess]::Read,
        [System.IO.FileShare]::None
      )
      $stream.Dispose()
    } catch [System.IO.IOException] {
      $locked.Add($file.FullName)
    } catch [System.UnauthorizedAccessException] {
      # El validador principal reporta los problemas de permisos por separado.
    }
  }
}
[Console]::Out.Write((ConvertTo-Json -InputObject @($locked) -Compress))
`;

  return new Promise((resolve) => {
    const child = spawn(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encodedPowerShell(script)],
      { windowsHide: true }
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
    child.on('error', (error) => resolve({ openFiles: [], scanError: error.message }));
    child.on('close', (code) => {
      if (code !== 0) {
        resolve({ openFiles: [], scanError: stderr.trim() || `PowerShell terminó con código ${code}` });
        return;
      }
      try {
        const parsed = stdout.trim() ? (JSON.parse(stdout) as unknown) : [];
        resolve({ openFiles: Array.isArray(parsed) ? parsed.map(String) : [] });
      } catch (error) {
        resolve({ openFiles: [], scanError: `Respuesta de detección inválida: ${(error as Error).message}` });
      }
    });
  });
}
