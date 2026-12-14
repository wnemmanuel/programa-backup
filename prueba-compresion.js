// Prueba REAL de backup con WinRAR usando tu config.json.
// Uso (después de "npm run build"):  node prueba-compresion.js
// OJO: crea un .rar de verdad en la carpeta destino (con el nombre de hoy).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { validateAll, formatBytes } = require('./dist/core/validator.js');
const { getArchivePath } = require('./dist/core/namingService.js');
const { compress } = require('./dist/core/compressor.js');

(async () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

  console.log('1) Validando...');
  const v = await validateAll(config);
  if (!v.ok) {
    console.log('Hay problemas, no se continúa:');
    v.errors.forEach((e) => console.log('  - ' + e));
    process.exit(1);
  }
  console.log('   OK\n');

  const archivePath = getArchivePath(config.destinationPath);
  console.log('2) Comprimiendo hacia: ' + archivePath);
  let lastLog = 0;
  const r = await compress({
    winrarPath: config.winrarPath,
    compressionLevel: config.compressionLevel,
    sourcePaths: config.sourcePaths,
    archivePath,
    onOutput: (line) => {
      // Mostrar como máximo una línea por segundo para no inundar la pantalla
      if (Date.now() - lastLog > 1000) {
        console.log('   ' + line.slice(0, 100));
        lastLog = Date.now();
      }
    },
  });

  console.log('\n3) Resultado:');
  if (!r.ok) {
    console.log('   FALLÓ: ' + r.error);
    process.exit(1);
  }
  console.log(`   OK${r.warning ? ' (con advertencias: algún archivo pudo omitirse)' : ''}`);
  console.log(`   Tamaño del .rar: ${formatBytes(r.sizeBytes)}`);
  console.log(`   Duración: ${(r.durationMs / 1000).toFixed(1)} s`);

  console.log('\n4) Contenido del .rar por carpeta de primer nivel:');
  const list = spawnSync(config.winrarPath, ['lb', archivePath], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const entries = (list.stdout || '').split(/\r?\n/).filter(Boolean);
  const counts = {};
  for (const e of entries) {
    const top = e.split('\\')[0];
    counts[top] = (counts[top] || 0) + 1;
  }
  Object.entries(counts).forEach(([carpeta, n]) => console.log(`   ${carpeta}: ${n} entradas`));
  console.log(`   Total: ${entries.length} entradas`);
})();