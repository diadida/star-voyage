// Use the browser's import map for real ES module imports in Node tests.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const page = new URL('../星河漫游.html', import.meta.url);
const html = readFileSync(page, 'utf8');
const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]+?)<\/script>/)[1]);
const prefixes = Object.keys(imports).filter(k => k.endsWith('/')).sort((a,b) => b.length - a.length);
registerHooks({
  resolve(specifier, context, nextResolve) {
    const key = Object.hasOwn(imports, specifier)
      ? specifier : prefixes.find(prefix => specifier.startsWith(prefix));
    if (!key) return nextResolve(specifier, context);
    const url = new URL(imports[key] + specifier.slice(key.length), page);
    return nextResolve(url.href, context);
  },
});
