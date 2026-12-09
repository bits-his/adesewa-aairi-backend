const fs = require('fs');
const path = require('path');
const vm = require('vm');

function tryRequireTypescript() {
  const candidates = [
    path.join(__dirname, '..', 'node_modules', 'typescript'),
    path.join(__dirname, '..', '..', 'node_modules', 'typescript'),
  ];
  for (const candidate of candidates) {
    try {
      // eslint-disable-next-line import/no-dynamic-require, global-require
      return require(candidate);
    } catch {
      // continue
    }
  }
  return null;
}

const ts = tryRequireTypescript();

function transpileTsModule(source, filename) {
  if (ts) {
    const output = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        removeComments: false,
      },
      fileName: filename,
    });
    return output.outputText;
  }

  let code = source;
  code = code.replace(/^export type [\s\S]*?^}/gm, '');
  code = code.replace(/^export type .+$/gm, '');
  code = code.replace(/export const (\w+)/g, 'const $1');
  code = code.replace(/export function /g, 'function ');
  return code;
}

/**
 * Load named `export const` values from a frontend mock TypeScript module.
 */
function loadTsMockExports(relativePathFromRepoRoot, exportNames) {
  const absPath = path.join(__dirname, '..', '..', relativePathFromRepoRoot);
  const source = fs.readFileSync(absPath, 'utf8');
  const js = transpileTsModule(source, path.basename(absPath));

  const sandbox = { exports: {}, module: { exports: {} } };
  const context = vm.createContext({
    exports: sandbox.exports,
    module: sandbox.module,
    require,
    __dirname: path.dirname(absPath),
    __filename: absPath,
    console,
  });

  vm.runInContext(js, context, { filename: absPath });

  const merged = { ...sandbox.exports, ...sandbox.module.exports };
  const picked = {};
  for (const name of exportNames) {
    if (!(name in merged)) {
      throw new Error(`Export "${name}" not found in ${relativePathFromRepoRoot}`);
    }
    picked[name] = merged[name];
  }
  return picked;
}

module.exports = { loadTsMockExports };