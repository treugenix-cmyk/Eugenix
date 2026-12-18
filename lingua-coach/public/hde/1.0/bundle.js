(() => {
const modules = {};
{
const exports = {};
const require = (id) => {
  if (id !== './engine') throw new Error('Unknown module: ' + id);
  return modules.engine;
};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createEngine = createEngine;
function createEngine(alphabet) {
    const byId = new Map(alphabet.map(c => [c.id, c]));
    if (byId.size !== alphabet.length)
        throw Error('Duplicate component ID');
    const neutral = { baseColor: '#808080', textColorLight: '#595959', textColorDark: '#bdbdbd' };
    function partition(nodes, expected) { const a = nodes.flatMap(n => n.strokes).sort((a, b) => a - b); const b = [...expected].sort((a, b) => a - b); if (a.length !== b.length || a.some((x, i) => !Number.isInteger(x) || x !== b[i]))
        throw Error('Invalid stroke partition'); }
    function validate(nodes, expected, ancestors = new Set()) { partition(nodes, expected); for (const n of nodes) {
        if (ancestors.has(n))
            throw Error('Cyclic tree');
        if (n.children?.length)
            validate(n.children, n.strokes, new Set([...ancestors, n]));
    } }
    function decompose(record, options = {}) {
        const { variant = 'mnemonic', depth = Infinity, theme = 'light' } = options;
        if (!(depth === Infinity || Number.isInteger(depth) && depth >= 0))
            throw Error('Invalid depth');
        if (theme !== 'light' && theme !== 'dark')
            throw Error('Invalid theme');
        const v = record.variants.find(x => x.id === variant);
        if (!v)
            throw Error('Unknown variant');
        const indices = record.graphics.strokes.map((_, i) => i);
        if (record.graphics.medians.length !== indices.length)
            throw Error('Invalid medians');
        validate(v.nodes, indices);
        const groups = [];
        function visit(n, key, level) {
            if (level < depth && n.children?.length) {
                n.children.forEach((c, i) => visit(c, `${key}.${i}`, level + 1));
                return;
            }
            const ids = n.ids ?? [];
            const c = n.status === 'alphabet' && ids.length === 1 ? byId.get(ids[0]) : undefined;
            if (n.status === 'alphabet' && !c)
                throw Error('Invalid alphabet ID');
            const colors = c ?? neutral;
            groups.push({ key, component: n.component, strokes: [...n.strokes], componentId: c?.id ?? null, candidateIds: [...ids], status: c ? 'recognized' : n.children?.length ? 'collapsed' : n.status ?? 'source_only', label: c?.mnemonicImageRu ?? null, aliases: [...(c?.mnemonicAliasesRu ?? [])], baseColor: colors.baseColor, textColor: theme === 'light' ? colors.textColorLight : colors.textColorDark });
        }
        if (depth === 0)
            visit({ component: record.character, strokes: indices, status: 'whole' }, 'root', 0);
        else
            v.nodes.forEach((n, i) => visit(n, `${i}`, 1));
        const strokes = record.graphics.strokes.map((path, index) => { const group = groups.find(g => g.strokes.includes(index)); if (!group)
            throw Error('Missing stroke'); return { index, path, median: record.graphics.medians[index].map(p => [...p]), groupKey: group.key, componentId: group.componentId, color: group.baseColor }; });
        return { character: record.character, variant, depth, theme, provenance: v.provenance, quality: record.quality, groups, strokes };
    }
    return { decompose };
}

modules.engine = exports;
}
{
const exports = {};
const require = (id) => {
  if (id !== './engine') throw new Error('Unknown module: ' + id);
  return modules.engine;
};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiError = void 0;
exports.createHanziApi = createHanziApi;
exports.fetchReader = fetchReader;
const engine_1 = require("./engine");
class ApiError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'ApiError';
    }
}
exports.ApiError = ApiError;
async function createHanziApi(read, cacheSize = 128) {
    if (!Number.isInteger(cacheSize) || cacheSize < 0)
        throw new ApiError('INVALID_INPUT', 'Invalid cache size');
    const manifest = await read('manifest.json');
    const index = await read('index.json');
    const catalog = await read('catalog.json');
    if (manifest.version !== '1.1-ru-preview' || Object.keys(index).length !== manifest.characters)
        throw new ApiError('DATA_ERROR', 'Incompatible database');
    const engine = (0, engine_1.createEngine)(catalog.alphabet);
    const cache = new Map();
    const pending = new Map();
    function check(c) { if (typeof c !== 'string' || Array.from(c).length !== 1)
        throw new ApiError('INVALID_INPUT', 'Expected one Unicode character'); }
    async function load(c) {
        check(c);
        if (!Object.hasOwn(index, c))
            throw new ApiError('NOT_FOUND', c);
        const hit = cache.get(c);
        if (hit) {
            cache.delete(c);
            cache.set(c, hit);
            return hit;
        }
        const active = pending.get(c);
        if (active)
            return active;
        const task = (async () => { const file = `characters/${c.codePointAt(0).toString(16).toUpperCase()}.json`; if (index[c].file !== file)
            throw new ApiError('DATA_ERROR', 'Invalid index path'); const r = await read(file); if (r.character !== c || !r.graphics || !r.dictionaryRu || !Array.isArray(r.variants))
            throw new ApiError('DATA_ERROR', 'Invalid record'); if (cacheSize) {
            cache.set(c, r);
            while (cache.size > cacheSize)
                cache.delete(cache.keys().next().value);
        } return r; })();
        pending.set(c, task);
        try {
            return await task;
        }
        finally {
            pending.delete(c);
        }
    }
    async function decompose(c, options = {}) { const r = await load(c); const result = engine.decompose(r, options); return { ...result, depth: result.depth === Infinity ? 'max' : result.depth, colorConflicts: structuredClone(r.colorConflicts) }; }
    return { manifest: () => structuredClone(manifest), has: (c) => { check(c); return Object.hasOwn(index, c); }, list: () => Object.keys(index), getCharacter: async (c) => structuredClone(await load(c)), getDictionary: async (c) => { const r = await load(c); return structuredClone({ pinyin: r.dictionary.pinyin, definitionEn: r.dictionary.definition ?? null, ru: r.dictionaryRu, etymology: r.etymology }); }, getComponents: () => structuredClone(catalog.alphabet), decompose,
        async decomposeText(text, options = {}) { if (typeof text !== 'string' || Array.from(text).length > 128)
            throw new ApiError('INVALID_INPUT', 'Maximum 128 characters'); return Promise.all(Array.from(text).map(async (character, indexInText) => Object.hasOwn(index, character) ? { character, indexInText, status: 'ok', result: await decompose(character, options) } : { character, indexInText, status: 'unsupported' })); } };
}
function fetchReader(base) { return async (path) => { const response = await fetch(`${base.replace(/\/$/, '')}/${path}`); if (!response.ok)
    throw new ApiError('DATA_ERROR', `Read failed: ${response.status}`); return response.json(); }; }

modules.api = exports;
}
window.HDE = modules.api;
})();
