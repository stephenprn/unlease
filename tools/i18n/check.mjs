/**
 * The French dictionaries' check: every English sentence the code translates (`t('…')`, `tx('…')`,
 * `tc('context', '…')` as `… [context]`, and the nouns of `plural(n, '…', '…')`) is English, and has
 * its French in a dictionary its code can count on: the core's for the core, the core's or the design
 * system's for the design system, and those or the app's own for an app (its package, its phone, its
 * web). An app installed alone then never shows English in a French interface for want of another
 * app's dictionary. From the repository root:
 *
 *   node tools/i18n/check.mjs                    French keys, missing French, then entries no code uses
 *   node tools/i18n/check.mjs --unwrapped <path>  French-looking text left in the code under <path>
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
/** Each package's dictionary (a file, or a folder of parts). */
const DICTIONARIES = { core: 'packages/core/src/i18n/fr', design: 'packages/design/src/i18n/fr.ts', notes: 'packages/notes/src/i18n/fr', contacts: 'packages/contacts/src/i18n/fr', calendar: 'packages/calendar/src/i18n/fr', pages: 'packages/pages/src/i18n/fr', clock: 'packages/clock/src/i18n/fr', wallet: 'packages/wallet/src/i18n/fr', radar: 'packages/radar/src/i18n/fr', tasks: 'packages/tasks/src/i18n/fr' };
/** Where `--move` puts a sentence it moves into a package's dictionary. */
const HOMES = { core: 'packages/core/src/i18n/fr/shell.ts', design: 'packages/design/src/i18n/fr.ts', notes: 'packages/notes/src/i18n/fr/shared.ts', contacts: 'packages/contacts/src/i18n/fr/shared.ts', calendar: 'packages/calendar/src/i18n/fr/shared.ts', pages: 'packages/pages/src/i18n/fr/shared.ts', clock: 'packages/clock/src/i18n/fr/shared.ts', wallet: 'packages/wallet/src/i18n/fr/shared.ts', radar: 'packages/radar/src/i18n/fr/shared.ts', tasks: 'packages/tasks/src/i18n/fr/shared.ts' };
/**
 * What each tree translates, and the dictionaries it may count on. The shell (the web apps'
 * shared shell, the phones' shared code) serves every app, so it counts on no app's dictionary; Agenda
 * shows contacts' birthdays and Tasks' dated tasks, and names Carnet's notes, so it counts on Carnet's,
 * Contacts' and Tasks'; Pages
 * shows Carnet's collections and mentions contacts and events, so it counts on theirs and Agenda's;
 * Clock shows Agenda's events as an alarm rings, so it counts on Agenda's and what Agenda counts on;
 * Wallet names contacts and writes Agenda's days, so it counts on the same. Radar shows none of the
 * others' records: it counts on its own alone; so does Tasks.
 */
const GROUPS = [
  { sources: ['packages/core/src'], uses: ['core'] },
  { sources: ['packages/design/src'], uses: ['core', 'design'] },
  { sources: ['web/shared/src', 'mobile/shared/src'], uses: ['core', 'design'] },
  { sources: ['packages/notes/src', 'mobile/notes/src', 'web/notes/src'], uses: ['core', 'design', 'notes'] },
  { sources: ['packages/contacts/src', 'mobile/contacts/src', 'web/contacts/src'], uses: ['core', 'design', 'contacts'] },
  { sources: ['packages/calendar/src', 'mobile/calendar/src', 'web/calendar/src'], uses: ['core', 'design', 'notes', 'contacts', 'tasks', 'calendar'] },
  { sources: ['packages/pages/src', 'mobile/pages/src', 'web/pages/src'], uses: ['core', 'design', 'notes', 'contacts', 'tasks', 'calendar', 'pages'] },
  { sources: ['packages/clock/src', 'mobile/clock/src', 'web/clock/src'], uses: ['core', 'design', 'notes', 'contacts', 'tasks', 'calendar', 'clock'] },
  { sources: ['packages/wallet/src', 'mobile/wallet/src', 'web/wallet/src'], uses: ['core', 'design', 'notes', 'contacts', 'tasks', 'calendar', 'wallet'] },
  { sources: ['packages/radar/src', 'mobile/radar/src', 'web/radar/src'], uses: ['core', 'design', 'radar'] },
  { sources: ['packages/tasks/src', 'mobile/tasks/src', 'web/tasks/src'], uses: ['core', 'design', 'tasks'] },
];
const SOURCES = GROUPS.flatMap(group => group.sources);
const SKIP = /(__tests__|node_modules|\/i18n\/fr\/|\/i18n\/fr\.ts$|\.d\.ts$|emojiCatalogue)/;

function walk(path, out = []) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (SKIP.test(full)) continue;
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

/** The JS string literal opening at `at` (a quote or a backtick): its value, or null for a template with slots. */
function readLiteral(source, at) {
  const quote = source[at];
  let value = '';
  for (let index = at + 1; index < source.length; index += 1) {
    const char = source[index];
    if (char === '\\') {
      const next = source[index + 1];
      value += next === 'n' ? '\n' : next === 'u' ? String.fromCharCode(parseInt(source.slice(index + 2, index + 6), 16)) : next;
      index += next === 'u' ? 5 : 1;
      continue;
    }
    if (quote === '`' && char === '$' && source[index + 1] === '{') return { value: null, end: index };
    if (char === quote) return { value, end: index + 1 };
    value += char;
  }
  return { value: null, end: source.length };
}

const lineOf = (source, at) => source.slice(0, at).split('\n').length;

/** The English sentences a file translates, with their lines. */
function usedIn(file) {
  const source = readFileSync(file, 'utf8');
  const found = [];
  const call = /\b(t|tx|tc|plural)\(\s*/g;
  for (let match = call.exec(source); match; match = call.exec(source)) {
    let at = match.index + match[0].length;
    if (match[1] === 'plural') {
      // Past the count: up to the first comma at this depth.
      let depth = 0;
      for (; at < source.length; at += 1) {
        const char = source[at];
        if ('([{'.includes(char)) depth += 1;
        else if (')]}'.includes(char)) {
          if (depth === 0) break;
          depth -= 1;
        } else if (char === ',' && depth === 0) break;
      }
      if (source[at] !== ',') continue;
      at += 1;
      while (/\s/.test(source[at])) at += 1;
      if (!`'"\``.includes(source[at])) continue;
      const singular = readLiteral(source, at);
      if (singular.value === null) continue;
      at = singular.end;
      while (/\s/.test(source[at])) at += 1;
      let pluralForm = `${singular.value}s`;
      if (source[at] === ',') {
        at += 1;
        while (/\s/.test(source[at])) at += 1;
        if (`'"\``.includes(source[at])) pluralForm = readLiteral(source, at).value ?? pluralForm;
      }
      found.push({ text: singular.value, line: lineOf(source, match.index) }, { text: pluralForm, line: lineOf(source, match.index) });
      continue;
    }
    if (!`'"\``.includes(source[at])) continue;
    const literal = readLiteral(source, at);
    if (literal.value === null) continue;
    if (match[1] === 'tc') {
      at = literal.end;
      while (/[\s,]/.test(source[at])) at += 1;
      if (!`'"\``.includes(source[at])) continue;
      const sentence = readLiteral(source, at);
      if (sentence.value !== null) found.push({ text: `${sentence.value} [${literal.value}]`, line: lineOf(source, match.index) });
      continue;
    }
    found.push({ text: literal.value, line: lineOf(source, match.index) });
  }
  return found;
}

/** A package's dictionary: each key and the file it is in. */
function dictionary(path) {
  const keys = new Map();
  const files = statSync(path).isDirectory() ? readdirSync(path).filter(name => name !== 'index.ts').map(name => join(path, name)) : [path];
  for (const file of files) {
    const name = relative(ROOT, file);
    const source = readFileSync(file, 'utf8');
    const entry = /^\s*(['"])/gm;
    for (let match = entry.exec(source); match; match = entry.exec(source)) {
      const key = readLiteral(source, match.index + match[0].length - 1);
      if (key.value === null) continue;
      if (!/^\s*:/.test(source.slice(key.end))) continue;
      if (keys.has(key.value) && keys.get(key.value) !== name) continue;
      keys.set(key.value, name);
    }
  }
  return keys;
}

const FRENCH = /[éèàêçùôîûâëïœÉÈÀ’«»]|\b(le|la|les|des|une|un|du|pour|dans|avec|sur|par|vos|votre|aucun|aucune|cette|ce|ces|est|sont|pas|plus|nouvelle|nouveau|ajouter|supprimer|annuler|fermer|ouvrir|enregistrer|rechercher|modifier|choisir|retour|réglages|corbeille|notes?|pages?|liens?)\b/i;

/** French-looking text outside t(): string literals and JSX text, comments and imports aside. */
function unwrapped(file) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const out = [];
  let inComment = false;
  lines.forEach((raw, index) => {
    let line = raw;
    if (inComment) {
      if (!line.includes('*/')) return;
      line = line.slice(line.indexOf('*/') + 2);
      inComment = false;
    }
    if (/^\s*(\/\/|\*|import |export \* )/.test(line)) return;
    if (line.includes('/*') && !line.includes('*/')) inComment = true;
    const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    const literal = /(['"`])((?:\\.|(?!\1).)*)\1/g;
    for (let match = literal.exec(code); match; match = literal.exec(code)) {
      const text = match[2];
      const before = code.slice(0, match.index);
      if (/\b(t|tx|tc|plural)\(\s*$/.test(before) || /\b(plural|tc)\([^)]*,\s*$/.test(before)) continue;
      if (/(import|from|require)\s*\(?\s*$/.test(before) || /(testID|key|name|icon|kind|variant|className|style|accessibilityRole|type)=\{?\s*$/.test(before)) continue;
      if (/^[a-z][a-zA-Z0-9_.:/-]*$/.test(text) || !/[A-Za-zÀ-ÿ]{3}/.test(text) || !FRENCH.test(text)) continue;
      out.push({ line: index + 1, text });
    }
    const jsx = />([^<>{}`]*[A-Za-zÀ-ÿ]{2}[^<>{}`]*)</g;
    for (let match = jsx.exec(code); match; match = jsx.exec(code)) {
      const text = match[1].trim();
      if (text && FRENCH.test(text) && !/^[\w.]+$/.test(text) && !/=>|&&|\|\||===/.test(text)) out.push({ line: index + 1, text });
    }
    // JSX text alone on its line, between tags on the lines around it.
    const alone = code.trim();
    if (alone && !/[<>{}();=`'"]/.test(alone) && /[A-Za-zÀ-ÿ]{2}/.test(alone) && FRENCH.test(alone) && /\s/.test(alone)) out.push({ line: index + 1, text: alone });
  });
  return out;
}

const args = process.argv.slice(2);
if (args[0] === '--unwrapped') {
  const targets = args.slice(1).length > 0 ? args.slice(1) : SOURCES;
  let count = 0;
  for (const target of targets) {
    const files = statSync(target).isDirectory() ? walk(target) : [target];
    for (const file of files) {
      for (const { line, text } of unwrapped(file)) {
        count += 1;
        console.log(`${relative(ROOT, file)}:${line}  ${JSON.stringify(text)}`);
      }
    }
  }
  console.log(`\n${count} French-looking text${count === 1 ? '' : 's'} in the code: write what the interface shows in English inside t() (its French in the dictionary), leave content and comments.`);
  process.exit(0);
}

const dictionaries = Object.fromEntries(Object.entries(DICTIONARIES).map(([owner, path]) => [owner, existsSync(path) ? dictionary(path) : new Map()]));
const allKeys = new Map(Object.values(dictionaries).flatMap(keys => [...keys]));
const used = new Map();
/** A key's context (`Labels [notes]`): read as the sentence alone when the dictionary has no entry of its own for it. */
const CONTEXT = / \[[a-z]\w*\]$/;
/** A key that reads as French: the source is English. */
const FRENCH_KEY = /[éèàêçùôîûâëïœÉÈÀÇ«»]|\b(le|la|les|des|une|du|pour|dans|avec|vos|votre|aucun|aucune|cette|ces|est|sont|pas|nouvelle|nouveau|ajouter|supprimer|annuler|fermer|ouvrir|enregistrer|rechercher|modifier|choisir|réglages|corbeille|liens?)\b/i;
/** Names that read French in English too (a paper, a word English borrowed, French words given as a search's example). */
const NAMES = /\b(Seyès|cafés?)\b|soleil, cœur/g;
const french = [];
/** The groups each sentence is translated in. */
const usedBy = new Map();
const missing = [];
for (const group of GROUPS) {
  for (const source of group.sources) {
    if (!existsSync(source)) continue;
    for (const file of walk(source)) {
      for (const { text, line } of usedIn(file)) {
        const where = `${relative(ROOT, file)}:${line}`;
        if (!used.has(text)) used.set(text, where);
        if (!usedBy.has(text)) usedBy.set(text, new Set());
        usedBy.get(text).add(group);
        if (FRENCH_KEY.test(text.replace(NAMES, ''))) french.push({ text, where });
        const bare = text.replace(CONTEXT, '');
        if (group.uses.some(owner => dictionaries[owner].has(text) || dictionaries[owner].has(bare))) continue;
        const elsewhere = allKeys.get(text);
        missing.push({ text, where, note: elsewhere ? ` (only in ${elsewhere}: move it to ${group.uses.map(owner => DICTIONARIES[owner]).join(' or ')})` : '' });
      }
    }
  }
}
const seen = new Set();
const reported = missing.filter(entry => (seen.has(entry.text) ? false : (seen.add(entry.text), true)));

/** An entry's whole text in its file (its key, its value, its comma), from the start of its line. */
function entrySpan(source, key) {
  const entry = /^[ \t]*(['"])/gm;
  for (let match = entry.exec(source); match; match = entry.exec(source)) {
    const found = readLiteral(source, match.index + match[0].length - 1);
    if (found.value !== key) continue;
    let at = found.end;
    const colon = /^\s*:\s*/.exec(source.slice(at));
    if (!colon) continue;
    at += colon[0].length;
    const value = readLiteral(source, at);
    if (value.value === null) return null;
    at = value.end;
    if (source[at] === ',') at += 1;
    if (source[at] === '\n') at += 1;
    return { start: match.index, end: at };
  }
  return null;
}

if (args.includes('--move')) {
  const order = ['core', 'design', 'notes', 'pages'];
  const only = args.slice(args.indexOf('--move') + 1).filter(arg => !arg.startsWith('--'));
  let moved = 0;
  for (const entry of reported) {
    if (only.length > 0 && !only.some(prefix => entry.where.startsWith(prefix))) continue;
    const from = allKeys.get(entry.text);
    if (!from) continue;
    const groups = [...(usedBy.get(entry.text) ?? [])];
    const common = order.filter(owner => groups.every(group => group.uses.includes(owner)));
    // The design system's dictionary holds its own words only.
    const owner = [...common].reverse().find(each => each !== 'design' || groups.every(group => group.sources.includes('packages/design/src')));
    if (!owner) continue;
    const home = HOMES[owner];
    if (!existsSync(home)) {
      console.log(`no ${home}: create it (an empty part registered in its index) and run again`);
      continue;
    }
    const source = readFileSync(join(ROOT, from), 'utf8');
    const span = entrySpan(source, entry.text);
    if (!span) continue;
    const text = source.slice(span.start, span.end).replace(/^[ \t]*/, '  ');
    writeFileSync(join(ROOT, from), source.slice(0, span.start) + source.slice(span.end));
    const target = readFileSync(home, 'utf8');
    const close = target.lastIndexOf('};');
    writeFileSync(home, `${target.slice(0, close)}${text.endsWith('\n') ? text : `${text}\n`}${target.slice(close)}`);
    moved += 1;
    console.log(`moved    ${JSON.stringify(entry.text)}  ${from} -> ${home}`);
  }
  console.log(`\n${moved} moved: run the check again.`);
  process.exit(0);
}
const unused = [...allKeys.keys()].filter(text => !used.has(text) && ![...used.keys()].some(key => key.replace(CONTEXT, '') === text));
const frenchSeen = new Set();
for (const { text, where } of french) if (!frenchSeen.has(text) && frenchSeen.add(text)) console.log(`french   ${where}  ${JSON.stringify(text)}: keys are English`);
for (const { text, where, note } of reported) console.log(`missing  ${where}  ${JSON.stringify(text)}${note}`);
if (args.includes('--unused')) for (const text of unused) console.log(`unused   ${allKeys.get(text)}  ${JSON.stringify(text)}`);
console.log(`\n${used.size} sentences translated in code, ${allKeys.size} in the dictionaries: ${frenchSeen.size} French keys, ${reported.length} missing, ${unused.length} unused${args.includes('--unused') ? '' : ' (--unused lists them)'}.`);
process.exit(reported.length > 0 || frenchSeen.size > 0 ? 1 : 0);
