import { DATABASES, isDatabaseName } from './databases.js';
import { buildAndSearch } from './search.js';

const [name = 'memory', url = ''] = process.argv.slice(2);
if (!isDatabaseName(name)) {
  throw new Error(`Choose one of: ${Object.keys(DATABASES).join(', ')}.`);
}
console.log(
  await buildAndSearch(DATABASES[name](url), 'Los perros necesitan pasear.'),
);
