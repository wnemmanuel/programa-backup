const fs = require('fs');
const path = require('path');

const source = path.join(__dirname, '..', 'src', 'ui');
const destination = path.join(__dirname, '..', 'dist', 'ui');
fs.mkdirSync(destination, { recursive: true });
for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
  if (entry.isFile()) fs.copyFileSync(path.join(source, entry.name), path.join(destination, entry.name));
}

const fontDirectory = path.join(destination, 'fonts');
fs.mkdirSync(fontDirectory, { recursive: true });
fs.copyFileSync(
  path.join(
    __dirname,
    '..',
    'node_modules',
    '@fontsource-variable',
    'montserrat',
    'files',
    'montserrat-latin-wght-normal.woff2'
  ),
  path.join(fontDirectory, 'montserrat-variable.woff2')
);
