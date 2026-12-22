import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'fs';
import path from 'path';
import { BackupConfig } from '../config/types';
import { loadConfig, saveConfig, validateConfig } from '../config/configService';
import { runBackup } from '../core/backupRunner';
import { uploadBackupToCloud } from '../core/cloudUploader';
import { validateAll } from '../core/validator';

let mainWindow: BrowserWindow | null = null;
let lastGeneratedArchivePath: string | undefined;

const hasSingleInstanceLock = app.requestSingleInstanceLock();

function showMainWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function configPath(): string {
  return app.isPackaged
    ? path.join(app.getPath('userData'), 'config.json')
    : path.join(process.cwd(), 'config.json');
}

function runtimePath(fileName: string): string {
  const base = app.isPackaged ? app.getPath('userData') : path.join(process.cwd(), '.runtime');
  return path.join(base, fileName);
}

async function detectWinRar(config: BackupConfig): Promise<BackupConfig> {
  if (config.winrarPath && fs.existsSync(config.winrarPath)) return config;
  const candidates = [
    path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'WinRAR', 'rar.exe'),
    path.join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'WinRAR', 'rar.exe'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  return found ? { ...config, winrarPath: found } : config;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 640,
    height: 760,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    minWidth: 480,
    minHeight: 560,
    show: false,
    backgroundColor: '#f5f7fb',
    title: 'Zoe Backup',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.removeMenu();
  void mainWindow.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => (mainWindow = null));
}

ipcMain.handle('config:load', async () => detectWinRar(await loadConfig(configPath())));
ipcMain.handle('config:save', async (_event, config: BackupConfig) => saveConfig(configPath(), config));
ipcMain.handle('dialog:sources', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Selecciona una o varias carpetas origen',
    properties: ['openDirectory', 'multiSelections'],
  });
  return result.canceled ? [] : result.filePaths;
});
ipcMain.handle('dialog:destination', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Selecciona la carpeta destino',
    properties: ['openDirectory', 'createDirectory'],
  });
  return result.canceled ? null : result.filePaths[0];
});
ipcMain.handle('backup:validate', async (_event, config: BackupConfig) => {
  const shape = validateConfig(config);
  if (!shape.ok) return { ok: false, errors: shape.errors };
  return validateAll(config);
});
ipcMain.handle('backup:run', async (_event, config: BackupConfig) => {
  lastGeneratedArchivePath = undefined;
  const result = await runBackup(config, {
    lockFilePath: runtimePath('backup.lock'),
    logFilePath: runtimePath(path.join('logs', 'backup.log')),
    onProgress: (progress) => mainWindow?.webContents.send('backup:progress', progress),
  });
  if (result.ok && result.archivePath) lastGeneratedArchivePath = result.archivePath;
  return result;
});
ipcMain.handle('cloud:upload-last-backup', async () => {
  if (!lastGeneratedArchivePath) {
    return { ok: false, message: 'Primero debes generar un backup correctamente' };
  }
  const config = await loadConfig(configPath());
  const result = await uploadBackupToCloud(lastGeneratedArchivePath, config, (progress) => {
    mainWindow?.webContents.send('cloud:upload-progress', progress);
  });
  if (result.ok) lastGeneratedArchivePath = undefined;
  return result;
});

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());
  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showMainWindow();
    });
  });
}

app.on('window-all-closed', () => app.quit());
