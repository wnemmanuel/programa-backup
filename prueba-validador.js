// Prueba rápida del validador con tu config.json.
// Uso (después de "npm run build"):  node prueba-validador.js
const fs = require('fs');
const path = require('path');
const { validateAll, formatBytes } = require('./dist/core/validator.js');

(async () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

  console.log('Validando con la configuración actual...\n');
  const r = await validateAll(config);

  for (const s of r.sources) {
    console.log(
      s.ok
        ? `  [OK]    ${s.path}  (${formatBytes(s.sizeBytes)})`
        : `  [ERROR] ${s.path}  -> ${s.error}`
    );
  }
  console.log(`\nTamaño total origen : ${formatBytes(r.totalSourceBytes)}`);
  console.log(`Espacio requerido   : ${formatBytes(r.requiredBytes)}`);
  console.log(`Espacio libre destino: ${r.freeBytes === null ? 'no disponible' : formatBytes(r.freeBytes)}`);

  if (r.ok) {
    console.log('\nRESULTADO: TODO CORRECTO, se podría hacer el backup.');
  } else {
    console.log('\nRESULTADO: HAY PROBLEMAS:');
    r.errors.forEach((e) => console.log('  - ' + e));
    process.exitCode = 1;
  }
})();