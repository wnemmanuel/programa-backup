const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');

const { validateConfig } = require('../dist/config/configService.js');
const { baseNameForDate, getArchivePath, identityPrefix, randomFileId } = require('../dist/core/namingService.js');
const { detectOpenFiles } = require('../dist/core/openFileDetector.js');
const { compress } = require('../dist/core/compressor.js');
const { cloudFileName } = require('../dist/core/cloudUploader.js');
const { getFolderSize } = require('../dist/core/validator.js');
const { execFileSync } = require('node:child_process');

test('el calculo de espacio excluye .bak y .BAK en subcarpetas', async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zoe-exclude-'));
  context.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  await fs.promises.mkdir(path.join(directory, 'sub'));
  await fs.promises.writeFile(path.join(directory, 'datos.dbf'), '12345');
  await fs.promises.writeFile(path.join(directory, 'datos.bak'), 'ignorar');
  await fs.promises.writeFile(path.join(directory, 'sub', 'datos.BAK'), 'ignorar');
  assert.equal((await getFolderSize(directory)).bytes, 5);
});

test('valida los campos esenciales de configuración', () => {
  const result = validateConfig({
    sourcePaths: [],
    destinationPath: '',
    scheduleTime: '25:90',
    retentionDays: 0,
    compressionLevel: 'm9',
    minFreeSpaceMarginMB: -1,
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 6);
});

test('genera nombres españoles con identificadores aleatorios', async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zoe-name-'));
  context.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const date = new Date(2026, 6, 20, 12, 0, 0);
  assert.equal(baseNameForDate(date), 'Julio_20_2026');
  const first = getArchivePath(directory, date);
  const second = getArchivePath(directory, date);
  assert.match(path.basename(first), /^Julio_20_2026-[A-F0-9]{16}\.rar$/);
  assert.match(randomFileId(), /^[A-F0-9]{16}$/);
  assert.notEqual(first, second);
});

test('agrega la identificación empresarial al nombre del backup', async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zoe-company-name-'));
  context.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const identity = {
    companyName: 'Empresa: Ejemplo SAS',
    nit: '900123456',
    verificationDigit: '7',
    companyId: 123,
    branchId: 4,
  };
  const date = new Date(2026, 11, 22, 12, 0, 0);
  assert.equal(identityPrefix(identity), 'Empresa-Ejemplo-SAS-900123456-7-123-4');
  assert.match(
    path.basename(getArchivePath(directory, date, identity)),
    /^Empresa-Ejemplo-SAS-900123456-7-123-4-Diciembre_22_2026-[A-F0-9]{16}\.rar$/
  );
});

test('prepara el nombre del archivo para la solicitud de subida', () => {
  assert.equal(
    cloudFileName('C:\\Backups\\Empresa Ejemplo-900123456-7-123-4.rar'),
    'Empresa_Ejemplo-900123456-7-123-4.rar'
  );
});

test('valida la identificación empresarial', () => {
  const result = validateConfig({
    companyName: '',
    nit: '123456789012345678901',
    verificationDigit: '12',
    companyId: 0,
    branchId: 1.5,
    sourcePaths: ['C:\\Datos'],
    destinationPath: 'D:\\Backups',
    scheduleTime: '23:30',
    retentionDays: 30,
    compressionLevel: 'm3',
    minFreeSpaceMarginMB: 500,
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('nombre de la empresa')));
  assert.ok(result.errors.some((error) => error.includes('20 caracteres')));
  assert.ok(result.errors.some((error) => error.includes('dígito de verificación')));
  assert.ok(result.errors.some((error) => error.includes('ID de empresa')));
  assert.ok(result.errors.some((error) => error.includes('ID de sucursal')));
});

test('detecta un archivo bloqueado por otra aplicación en Windows', { skip: process.platform !== 'win32' }, async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zoe-lock-'));
  const lockedFile = path.join(directory, 'tabla.dbf');
  await fs.promises.writeFile(lockedFile, 'datos de prueba');

  const script = [
    "$stream = [IO.File]::Open($env:LOCK_TEST_FILE, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)",
    "[Console]::Out.WriteLine('ready')",
    '[Console]::In.ReadLine() | Out-Null',
    '$stream.Dispose()',
  ].join('; ');
  const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    env: { ...process.env, LOCK_TEST_FILE: lockedFile },
  });
  context.after(async () => {
    child.stdin.write('\n');
    await new Promise((resolve) => child.once('close', resolve));
    await fs.promises.rm(directory, { recursive: true, force: true });
  });

  await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.stdout.once('data', (chunk) => chunk.toString().includes('ready') && resolve());
  });
  const result = await detectOpenFiles([directory]);
  assert.equal(result.scanError, undefined);
  assert.deepEqual(result.openFiles, [lockedFile]);
});

test('WinRAR informa progreso global hasta 100%', {
  skip: process.platform !== 'win32' || !fs.existsSync('C:\\Program Files\\WinRAR\\rar.exe'),
}, async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zoe-progress-'));
  const source = path.join(directory, 'origen');
  const archive = path.join(directory, 'prueba.rar');
  await fs.promises.mkdir(source);
  await fs.promises.writeFile(path.join(source, 'datos.dbf'), Buffer.alloc(1024 * 1024, 65));
  await fs.promises.mkdir(path.join(source, 'sub'));
  await fs.promises.writeFile(path.join(source, 'excluido.bak'), 'ignorar');
  await fs.promises.writeFile(path.join(source, 'sub', 'excluido.BAK'), 'ignorar');
  context.after(() => fs.promises.rm(directory, { recursive: true, force: true }));

  const percentages = [];
  const result = await compress({
    winrarPath: 'C:\\Program Files\\WinRAR\\rar.exe',
    compressionLevel: 'm0',
    sourcePaths: [source],
    archivePath: archive,
    onProgress: (percent) => percentages.push(percent),
  });

  assert.equal(result.ok, true);
  const entries = execFileSync('C:\\Program Files\\WinRAR\\rar.exe', ['lb', archive], { encoding: 'utf8' });
  assert.match(entries, /datos\.dbf/i);
  assert.doesNotMatch(entries, /\.bak/i);
  assert.ok(percentages.length > 0);
  assert.equal(percentages.at(-1), 100);
  assert.deepEqual(percentages, [...percentages].sort((a, b) => a - b));
});
