import { contextBridge, ipcRenderer } from 'electron';
import { BackupConfig } from '../config/types';
import { BackupProgress } from '../core/backupRunner';
import { CloudUploadProgress } from '../core/cloudUploader';

contextBridge.exposeInMainWorld('backupApp', {
  loadConfig: (): Promise<BackupConfig> => ipcRenderer.invoke('config:load'),
  saveConfig: (config: BackupConfig): Promise<BackupConfig> => ipcRenderer.invoke('config:save', config),
  selectSources: (): Promise<string[]> => ipcRenderer.invoke('dialog:sources'),
  selectDestination: (): Promise<string | null> => ipcRenderer.invoke('dialog:destination'),
  validate: (config: BackupConfig) => ipcRenderer.invoke('backup:validate', config),
  runBackup: (config: BackupConfig) => ipcRenderer.invoke('backup:run', config),
  uploadLastBackup: () => ipcRenderer.invoke('cloud:upload-last-backup'),
  onUploadProgress: (listener: (progress: CloudUploadProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: CloudUploadProgress) => listener(progress);
    ipcRenderer.on('cloud:upload-progress', handler);
    return () => ipcRenderer.removeListener('cloud:upload-progress', handler);
  },
  onProgress: (listener: (progress: BackupProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: BackupProgress) => listener(progress);
    ipcRenderer.on('backup:progress', handler);
    return () => ipcRenderer.removeListener('backup:progress', handler);
  },
});
