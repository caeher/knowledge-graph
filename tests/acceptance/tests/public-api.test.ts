import path from 'node:path';

import ts from 'typescript';
import { expect, it } from 'vitest';

import { assertBuilt, listPackages } from '../src/workspace-packages.js';

const packages = listPackages();

/** Nombres exportados según TypeScript, también los que llegan por `export *`. */
function exportedNames(program: ts.Program, file: string) {
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(file);
  const symbol = source && checker.getSymbolAtLocation(source);
  if (symbol === undefined) {
    throw new Error(`${file} is not a module.`);
  }
  const values: string[] = [];
  const types: string[] = [];
  for (const item of checker.getExportsOfModule(symbol)) {
    const target =
      item.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(item) : item;
    (target.flags & ts.SymbolFlags.Value ? values : types).push(item.name);
  }
  return { values: values.sort(), types: types.sort() };
}

it('la API pública solo cambia a propósito', async () => {
  assertBuilt(packages);
  const files = packages.flatMap(({ entries }) =>
    entries.map(({ types }) => types),
  );
  const program = ts.createProgram(files, {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    skipLibCheck: true,
    noEmit: true,
  });
  const sections = packages.flatMap(({ name, entries }) =>
    entries.map((entry) => {
      const { values, types } = exportedNames(program, entry.types);
      const list = (title: string, names: readonly string[]) =>
        names.length === 0
          ? []
          : [`${title}:`, ...names.map((item) => `- ${item}`)];
      return [
        `## ${path.posix.join(name, entry.path)}`,
        ...list('Valores', values),
        ...list('Tipos', types),
      ].join('\n\n');
    }),
  );
  await expect(
    `# API pública\n\n${sections.join('\n\n').replaceAll('\n\n- ', '\n- ')}\n`,
  ).toMatchFileSnapshot('../public-api.md');
});
