const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');

const projectRoot = path.join(__dirname, '..');
const outputPath = process.argv[2] || path.join(projectRoot, 'tmp', 'ui-preview.png');

ipcMain.handle('config:load', () => ({
  sourcePaths: [
    'C:\\Programas_optimun\\Zoe\\Datos',
    'C:\\Programas_optimun\\Zoe\\Memory',
  ],
  destinationPath: 'D:\\Backups\\Zoe',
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
}));
ipcMain.handle('config:save', (_event, config) => config);
ipcMain.handle('dialog:sources', () => []);
ipcMain.handle('dialog:destination', () => null);
ipcMain.handle('backup:validate', () => ({ ok: true, totalSourceBytes: 0 }));
ipcMain.handle('backup:run', () => ({ ok: false, status: 'failed', message: 'Vista previa' }));

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 1040,
    height: 760,
    show: false,
    backgroundColor: '#f7f9fd',
    webPreferences: {
      preload: path.join(projectRoot, 'dist', 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  await window.loadFile(path.join(projectRoot, 'dist', 'ui', 'index.html'));
  await window.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
  const image = await window.webContents.capturePage();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, image.toPNG());
  console.log(outputPath);
  app.quit();
});
