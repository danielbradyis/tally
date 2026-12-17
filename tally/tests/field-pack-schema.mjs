// The field pack format (source/web/field.js, PACK_SPEC) written out as a JSON Schema (draft 2020-12), for people and
// tools outside Tally: source/web/field-pack.schema.json. tests/field-packs.test.mjs fails when the two differ.
// To write the file again after the format changes, from tally/: node tests/field-pack-schema.mjs --write
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
export const FILE = path.join(web, 'field-pack.schema.json');
export function fieldJs() {
  const c = vm.createContext({ console }); c.globalThis = c;
  vm.runInContext(fs.readFileSync(path.join(web, 'field.js'), 'utf8'), c, { filename: 'field.js' });
  return c.TallyField;
}
export function schema(F = fieldJs()) {
  const S = JSON.parse(JSON.stringify(F.PACK_SPEC));
  const NEVER = ['prototype'].concat(Object.getOwnPropertyNames(Object.prototype));
  const text = { type: 'string', minLength: 1, maxLength: 2000, pattern: '^[^\\u0000-\\u001f\\u007f]*[^\\s\\u0000-\\u001f\\u007f][^\\u0000-\\u001f\\u007f]*$' };
  const line = Object.assign({}, text, { maxLength: 200 });
  const name = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$', not: { enum: NEVER } };
  const names = { pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$', not: { enum: NEVER } };
  const count = { type: 'integer', minimum: 1, maximum: 1000000000 };
  const list = (items, min) => Object.assign({ type: 'array', maxItems: 50, items }, min ? { minItems: min } : {});
  const T = {
    text, line, name, count, flag: { type: 'boolean' }, format: { const: F.PACK_FORMAT },
    packid: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,39}$', not: { enum: NEVER } },
    kind: { enum: S.measure.kinds }, texts: list(line),
    labels: { type: 'object', propertyNames: names, additionalProperties: line },
    usual: { type: 'object', required: ['text', 'source'], properties: { text, source: text } },
  };
  const record = shape => ({ type: 'object', propertyNames: names, required: Object.keys(shape.need || {}),
    properties: Object.fromEntries(Object.entries(Object.assign({}, shape.need, shape.may)).map(([k, t]) => [k, T[t]])) });
  const words = (need, known) => ({ type: 'object', propertyNames: names, required: need, properties: Object.fromEntries(known.map(k => [k, line])), additionalProperties: line });
  T.options = list(record(S.option)); T.measures = list(record(S.measure), 1); T.forms = list(record(S.form), 1);
  T.words = words(S.words.need, S.words.need.concat(S.words.may));
  T.addedwords = Object.assign(words(['subject', 'subjects'], S.subjectWords), { additionalProperties: false });
  T.features = { type: 'object', propertyNames: names, required: S.features.need,
    properties: Object.fromEntries(S.features.need.concat(S.features.may).map(k => [k, k === 'housing' ? { enum: S.features.housing } : { type: 'boolean' }])), additionalProperties: { type: 'boolean' } };
  T.overrides = { type: 'object', propertyNames: names, additionalProperties: record(S.override) };
  T.added = Object.assign(list(record(S.added)), { maxItems: 12 });
  return Object.assign({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Tally field pack, format ' + F.PACK_FORMAT,
    description: 'The words and answer lists Tally\'s questions use for one kind of study. "format" is the version of this format; "version" is the pack\'s own version, raised whenever any of its words changes. "added" holds other species or subjects of the study, each with its own words. Ids in one list are never repeated. A key this format does not name is ignored. MIT License, Copyright (c) 2026 Daniel Brady.',
  }, record({ need: S.need, may: S.may }));
}
if (process.argv.includes('--write')) { fs.writeFileSync(FILE, JSON.stringify(schema(), null, 1) + '\n'); console.log('wrote', FILE); }
