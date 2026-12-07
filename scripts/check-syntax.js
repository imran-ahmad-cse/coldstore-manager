// Dependency-free syntax check of every .js file and every EJS template (scriptlets are compiled to JS and parsed).
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const root = path.join(__dirname, '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', 'backups'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
let bad = 0; let n = 0;
for (const f of walk(root)) {
  const rel = path.relative(root, f);
  try {
    if (f.endsWith('.js')) { new vm.Script(fs.readFileSync(f, 'utf8'), { filename: rel }); n++; }
    else if (f.endsWith('.ejs')) {
      const src = fs.readFileSync(f, 'utf8'); let code = ''; let i = 0;
      while (i < src.length) {
        const s = src.indexOf('<%', i);
        if (s < 0) { code += `__o+=${JSON.stringify(src.slice(i))};`; break; }
        code += `__o+=${JSON.stringify(src.slice(i, s))};`;
        const e = src.indexOf('%>', s); if (e < 0) throw new Error('unclosed <% tag');
        const tag = src[s + 2]; const body = src.slice(s + (/[=\-#]/.test(tag) ? 3 : 2), e);
        if (tag === '=' || tag === '-') code += `__o+=(${body});`; else if (tag !== '#') code += body + '\n';
        i = e + 2;
      }
      new Function('locals', 'include', `with(locals){var __o='';${code}}`); n++;
    }
  } catch (e) { bad++; console.error(`SYNTAX ERROR in ${rel}: ${e.message}`); }
}
console.log(`${n} files checked, ${bad} errors`); process.exit(bad ? 1 : 0);
