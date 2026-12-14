/**
 * Jest transform for ESM-only packages (NestJS 12). Jest can't require() ES
 * modules without --experimental-vm-modules, so compile them to CommonJS.
 * Ported from pb-api (test/utils/esm-to-cjs.transformer.js).
 *
 * They're already JavaScript, so this only transpiles. Two things ESM allows
 * would still break in CommonJS, so they're rewritten first: `import.meta`, and
 * `const require = createRequire(...)`, which clashes with the `require` CommonJS
 * already provides (and that `require` does the same job, so the line just goes).
 */
const ts = require('typescript');

module.exports = {
  process(source, filename) {
    const code = source
      .replace(/const require = createRequire\(import\.meta\.url\);?/g, '')
      .replaceAll('import.meta.url', "('file://' + __filename)");
    const { outputText } = ts.transpileModule(code, {
      fileName: filename,
      compilerOptions: {
        allowJs: true,
        esModuleInterop: true,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2023,
      },
    });
    return { code: outputText };
  },
};
