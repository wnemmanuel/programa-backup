const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');

const { validateConfig } = require('../dist/config/configService.js');
const { baseNameForDate, getArchivePath } = require('../dist/core/namingService.js');
const { detectOpenFiles } = require('../dist/core/openFileDetector.js');
const { compress } = require('../dist/core/compressor.js');
<<<<<<< HEAD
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
=======
>>>>>>> af738d9310238001d6459ad207db14a6ce47ddd3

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

test('genera nombres españoles y evita repetirlos', async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zoe-name-'));
  context.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const date = new Date(2026, 6, 20, 12, 0, 0);
  assert.equal(baseNameForDate(date), 'Julio_20_2026');
  const first = getArchivePath(directory, date);
  await fs.promises.writeFile(first, 'test');
  assert.equal(path.basename(getArchivePath(directory, date)), 'Julio_20_2026_2.rar');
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
<<<<<<< HEAD
  await fs.promises.mkdir(path.join(source, 'sub'));
  await fs.promises.writeFile(path.join(source, 'excluido.bak'), 'ignorar');
  await fs.promises.writeFile(path.join(source, 'sub', 'excluido.BAK'), 'ignorar');
=======
>>>>>>> af738d9310238001d6459ad207db14a6ce47ddd3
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
<<<<<<< HEAD
  const entries = execFileSync('C:\\Program Files\\WinRAR\\rar.exe', ['lb', archive], { encoding: 'utf8' });
  assert.match(entries, /datos\.dbf/i);
  assert.doesNotMatch(entries, /\.bak/i);
=======
>>>>>>> af738d9310238001d6459ad207db14a6ce47ddd3
  assert.ok(percentages.length > 0);
  assert.equal(percentages.at(-1), 100);
  assert.deepEqual(percentages, [...percentages].sort((a, b) => a - b));
});
