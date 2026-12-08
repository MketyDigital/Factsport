const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const runtimeRoots = ['app', 'lib', 'workers'];

function sourceFiles(directory) {
  const absolute = path.join(root, directory);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap(entry => {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(relative);
    return /\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name) ? [relative] : [];
  });
}

const runtimeFiles = runtimeRoots.flatMap(sourceFiles);
const workerConfigFiles = fs.readdirSync(root)
  .filter(name => /^wrangler\..+\.(?:jsonc|toml)$/.test(name));
const checkedFiles = [...runtimeFiles, ...workerConfigFiles];
const runtimeSource = checkedFiles.map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');

test('active V2 runtime has no direct calls to the archived public live, chat or ratings Workers', () => {
  assert.ok(runtimeFiles.length > 0, 'expected to inspect active runtime source');
  assert.doesNotMatch(runtimeSource, /live-api\.factsport\.com|chat-api\.factsport\.com|fse\.mkpoikankes\.workers\.dev/i);
});

test('active V2 runtime and Worker configs contain no D1 database bindings or client calls', () => {
  assert.ok(workerConfigFiles.length > 0, 'expected to inspect Worker configs');
  assert.doesNotMatch(runtimeSource, /\bD1Database\b|\benv\.DB\b|\bd1_databases\b|\.prepare\s*\(/);
});
