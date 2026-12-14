const { spawn } = require('child_process');
const path = require('path');

const environment = { ...process.env };
delete environment.ELECTRON_RUN_AS_NODE;

const electronPath = require('electron');
const mainPath = path.join(__dirname, '..', 'dist', 'electron', 'main.js');
const child = spawn(electronPath, [mainPath], {
  cwd: path.join(__dirname, '..'),
  env: environment,
  stdio: 'inherit',
  windowsHide: false,
});

child.on('error', (error) => {
  console.error(`No se pudo iniciar Electron: ${error.message}`);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
