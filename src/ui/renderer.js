const state = { config: null, busy: false, validated: false, lastBackupPath: null };

const settingsDialog = document.querySelector('#settings-dialog');
document.querySelector('#open-settings').addEventListener('click', () => {
  if (!state.busy) settingsDialog.showModal();
});
document.querySelector('#close-settings').addEventListener('click', () => settingsDialog.close());
document.querySelector('#save-settings').addEventListener('click', async () => {
  const feedback = document.querySelector('#settings-feedback');
  try {
    await saveCurrentConfig();
    feedback.textContent = '';
    settingsDialog.close();
  } catch (error) {
    feedback.textContent = error.message;
  }
});

const elements = {
  companyName: document.querySelector('#company-name'),
  nit: document.querySelector('#nit'),
  verificationDigit: document.querySelector('#verification-digit'),
  companyId: document.querySelector('#company-id'),
  branchId: document.querySelector('#branch-id'),
  sourceList: document.querySelector('#source-list'),
  sourceEmpty: document.querySelector('#source-empty'),
  destination: document.querySelector('#destination'),
  winrarPath: document.querySelector('#winrar-path'),
  compressionLevel: document.querySelector('#compression-level'),
  spaceMargin: document.querySelector('#space-margin'),
  addSource: document.querySelector('#add-source'),
  selectDestination: document.querySelector('#select-destination'),
  validate: document.querySelector('#validate'),
  runBackup: document.querySelector('#run-backup'),
  uploadCloud: document.querySelector('#upload-cloud'),
  uploadCloudLabel: document.querySelector('#upload-cloud-label'),
  saveStatus: document.querySelector('#save-status'),
  activityStatus: document.querySelector('#activity-status'),
  activityLog: document.querySelector('#activity-log'),
  resultPanel: document.querySelector('#result-panel'),
  resultIcon: document.querySelector('#result-icon'),
  resultTitle: document.querySelector('#result-title'),
  resultMessage: document.querySelector('#result-message'),
  resultDetails: document.querySelector('#result-details'),
  resultDetailText: document.querySelector('#result-detail-text'),
  progressPanel: document.querySelector('#progress-panel'),
  progressStage: document.querySelector('#progress-stage'),
  progressPercent: document.querySelector('#progress-percent'),
  progressBar: document.querySelector('#progress-bar'),
  progressFill: document.querySelector('#progress-fill'),
};

function uniquePaths(paths) {
  const seen = new Set();
  return paths.filter((value) => {
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderSources() {
  elements.sourceList.replaceChildren();
  elements.sourceEmpty.classList.toggle('hidden', state.config.sourcePaths.length > 0);
  state.config.sourcePaths.forEach((source, index) => {
    const row = document.createElement('div');
    row.className = 'source-row';
    const icon = document.createElement('span');
    icon.className = 'folder-icon';
    icon.textContent = '▰';
    const text = document.createElement('span');
    text.className = 'source-path';
    text.textContent = source;
    text.title = source;
    const remove = document.createElement('button');
    remove.className = 'remove-source';
    remove.type = 'button';
    remove.title = 'Eliminar carpeta';
    remove.setAttribute('aria-label', `Eliminar ${source}`);
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      state.config.sourcePaths.splice(index, 1);
      renderSources();
      markChanged();
    });
    row.append(icon, text, remove);
    elements.sourceList.append(row);
  });
}

function readForm() {
  return {
    ...state.config,
    companyName: elements.companyName.value.trim(),
    nit: elements.nit.value.trim(),
    verificationDigit: elements.verificationDigit.value.trim(),
    companyId: Number(elements.companyId.value),
    branchId: Number(elements.branchId.value),
    destinationPath: elements.destination.value.trim(),
    winrarPath: elements.winrarPath.value.trim(),
    compressionLevel: elements.compressionLevel.value,
    minFreeSpaceMarginMB: Number(elements.spaceMargin.value),
  };
}

function renderConfig() {
  renderSources();
  elements.companyName.value = state.config.companyName || '';
  elements.nit.value = state.config.nit || '';
  elements.verificationDigit.value = state.config.verificationDigit || '';
  elements.companyId.value = state.config.companyId > 0 ? String(state.config.companyId) : '';
  elements.branchId.value = state.config.branchId > 0 ? String(state.config.branchId) : '';
  elements.destination.value = state.config.destinationPath || '';
  elements.winrarPath.value = state.config.winrarPath || '';
  elements.compressionLevel.value = state.config.compressionLevel || 'm3';
  elements.spaceMargin.value = String(state.config.minFreeSpaceMarginMB ?? 500);
}

function markChanged() {
  state.validated = false;
  state.lastBackupPath = null;
  elements.runBackup.disabled = true;
  elements.uploadCloud.disabled = true;
  elements.saveStatus.textContent = 'Cambios pendientes de validar';
  hideResult();
}

function setBusy(busy, status = 'Listo') {
  state.busy = busy;
  [elements.addSource, elements.selectDestination, elements.validate, elements.runBackup, elements.uploadCloud].forEach(
    (button) => (button.disabled = busy)
  );
  elements.runBackup.disabled = busy || !state.validated;
  elements.uploadCloud.disabled = busy || !state.lastBackupPath;
  elements.activityStatus.textContent = status;
  elements.runBackup.textContent = busy ? 'Procesando…' : 'Crear backup ahora';
}

function clearLog() { elements.activityLog.replaceChildren(); }
function addLog(message) {
  const line = document.createElement('p');
  line.textContent = `${new Date().toLocaleTimeString()}  ${message}`;
  elements.activityLog.append(line);
  elements.activityLog.scrollTop = elements.activityLog.scrollHeight;
}

function hideResult() { elements.resultPanel.className = 'result-panel hidden'; }
function setProgress(percent, stage, stateClass = 'running') {
  const safePercent = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  elements.progressPanel.className = `progress-panel card ${stateClass}`;
  elements.progressStage.textContent = stage;
  elements.progressPercent.textContent = `${safePercent}%`;
  elements.progressFill.style.width = `${safePercent}%`;
  elements.progressBar.setAttribute('aria-valuenow', String(safePercent));
}
function showResult(kind, title, message, details = '') {
  elements.resultPanel.className = `result-panel ${kind}`;
  elements.resultIcon.textContent = kind === 'success' ? '✓' : kind === 'warning' ? '!' : '×';
  elements.resultTitle.textContent = title;
  elements.resultMessage.textContent = message;
  elements.resultDetails.classList.toggle('hidden', !details);
  elements.resultDetailText.textContent = details;
}

async function saveCurrentConfig() {
  const config = readForm();
  const missingSources = !config.sourcePaths.length;
  const missingDestination = !config.destinationPath;
  if (missingSources || missingDestination) {
    const missing = missingSources && missingDestination
      ? 'las carpetas de origen y la carpeta de destino'
      : missingSources ? 'las carpetas de origen' : 'la carpeta de destino';
    throw new Error(`Falta configurar ${missing}. Abre Configuración, selecciona las carpetas y vuelve a validar.`);
  }
  try {
    state.config = await window.backupApp.saveConfig(config);
  } catch (error) {
    const message = String(error.message || '').replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
    throw new Error(message || 'No se pudo guardar la configuración. Revisa las opciones e inténtalo de nuevo.');
  }
  elements.saveStatus.textContent = 'Configuración guardada';
}

elements.addSource.addEventListener('click', async () => {
  const selected = await window.backupApp.selectSources();
  if (selected.length) {
    state.config.sourcePaths = uniquePaths([...state.config.sourcePaths, ...selected]);
    renderSources();
    markChanged();
  }
});

elements.selectDestination.addEventListener('click', async () => {
  const selected = await window.backupApp.selectDestination();
  if (selected) {
    elements.destination.value = selected;
    markChanged();
  }
});

[
  elements.companyName,
  elements.nit,
  elements.verificationDigit,
  elements.companyId,
  elements.branchId,
  elements.compressionLevel,
  elements.spaceMargin,
].forEach((control) =>
  control.addEventListener('input', markChanged)
);

elements.validate.addEventListener('click', async () => {
  state.validated = false;
  setBusy(true, 'Validando');
  clearLog();
  hideResult();
  try {
    await saveCurrentConfig();
    addLog('Validando orígenes, destino, espacio y WinRAR…');
    const result = await window.backupApp.validate(state.config);
    if (!result.ok) {
      const errors = result.errors || ['La configuración no es válida'];
      errors.forEach(addLog);
      showResult('error', 'Hay problemas por corregir', errors.join('\n'));
      return;
    }
    state.validated = true;
    const size = formatBytes(result.totalSourceBytes);
    addLog(`Validación terminada. Tamaño total: ${size}`);
    showResult('success', 'Configuración válida', `Los orígenes ocupan ${size} y el destino tiene espacio suficiente.`);
  } catch (error) {
    showResult('error', 'No se pudo validar', error.message);
    addLog(error.message);
  } finally {
    setBusy(false);
  }
});

elements.runBackup.addEventListener('click', async () => {
  if (state.busy || !state.validated) return;
  state.lastBackupPath = null;
  elements.uploadCloud.disabled = true;
  setBusy(true, 'Preparando backup');
  setProgress(0, 'Preparando el proceso');
  clearLog();
  hideResult();
  try {
    await saveCurrentConfig();
    const result = await window.backupApp.runBackup(state.config);
    if (result.status === 'open-files') {
      elements.progressPanel.classList.add('failed');
      showResult(
        'warning',
        'Hay archivos abiertos',
        'Cierra Zoe o la aplicación que está usando estos archivos y vuelve a pulsar “Crear backup ahora”.',
        (result.openFiles || []).join('\n')
      );
    } else if (result.ok) {
      state.lastBackupPath = result.archivePath || null;
      setProgress(100, 'Backup completado', 'complete');
      showResult(
        result.status === 'warning' ? 'warning' : 'success',
        result.status === 'warning' ? 'Backup creado con advertencias' : 'Backup completado',
        result.message,
        result.archivePath || ''
      );
    } else {
      elements.progressPanel.classList.add('failed');
      showResult('error', 'No se pudo crear el backup', result.message);
    }
  } catch (error) {
    elements.progressPanel.classList.add('failed');
    showResult('error', 'No se pudo iniciar el backup', error.message);
    addLog(error.message);
  } finally {
    setBusy(false);
  }
});

elements.uploadCloud.addEventListener('click', async () => {
  if (state.busy || !state.lastBackupPath) return;
  setBusy(true, 'Subiendo a la nube');
  setProgress(0, 'Preparando subida a la nube', 'running');
  elements.uploadCloud.classList.add('uploading');
  elements.uploadCloudLabel.textContent = 'Subiendo…';
  hideResult();
  addLog(`Solicitando acceso de subida para ${state.lastBackupPath.split(/[\\/]/).pop()}…`);
  try {
    const result = await window.backupApp.uploadLastBackup();
    if (result.ok) {
      state.lastBackupPath = null;
      setProgress(100, 'Subida a la nube completada', 'complete');
      addLog(result.message);
      showResult('success', 'Backup almacenado en la nube', result.message, result.etag || '');
    } else {
      elements.progressPanel.classList.add('failed');
      addLog(result.message);
      showResult('error', 'No se pudo subir el backup', result.message);
    }
  } catch (error) {
    elements.progressPanel.classList.add('failed');
    addLog(error.message);
    showResult('error', 'No se pudo subir el backup', error.message);
  } finally {
    elements.uploadCloud.classList.remove('uploading');
    elements.uploadCloudLabel.textContent = 'Subir a la nube';
    setBusy(false);
  }
});

window.backupApp.onUploadProgress((progress) => {
  if (!state.busy) return;
  elements.activityStatus.textContent = progress.message;
  elements.uploadCloudLabel.textContent = `Subiendo ${progress.percent}%`;
  setProgress(progress.percent, progress.message, 'running');
});

window.backupApp.onProgress((progress) => {
  elements.activityStatus.textContent = progress.message;
  setProgress(progress.percent, progress.message, progress.stage === 'completed' ? 'complete' : 'running');
  addLog(progress.message);
});

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
  return `${value.toFixed(2)} ${units[index]}`;
}

(async function initialize() {
  try {
    state.config = await window.backupApp.loadConfig();
    renderConfig();
  } catch (error) {
    showResult('error', 'No se pudo cargar la configuración', error.message);
  }
})();
