#!/usr/bin/env node
// Pruebas del núcleo del visor (GiftCore) contra tests/casos-gift.json, sin navegador ni dependencias.
// Uso:  node tests/run-tests.mjs            (prueba el index.html del repo)
//       node tests/run-tests.mjs -v         (enseña también los casos que pasan)
//       node tests/run-tests.mjs --viejo    (lector antiguo, desde la etiqueta antes-arreglos-2026-11-28)
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const verbose = args.includes('-v');
const viejo = args.includes('--viejo');
const casos = JSON.parse(readFileSync(join(here, 'casos-gift.json'), 'utf8'));

let pass = 0, fail = 0;
const fallos = [];
function result(section, id, errs) {
    if (errs.length) { fail++; fallos.push(`✗ [${section}] ${id}\n    ${errs.join('\n    ')}`); }
    else { pass++; if (verbose) console.log(`✓ [${section}] ${id}`); }
}
const show = (v) => JSON.stringify(v);

// Compara solo las claves que aparecen en lo esperado.
function compare(exp, got, path, errs) {
    if (Array.isArray(exp)) {
        if (!Array.isArray(got)) { errs.push(`${path}: se esperaba una lista ${show(exp)}, sale ${show(got)}`); return; }
        if (exp.length !== got.length) { errs.push(`${path}: se esperaban ${exp.length} elementos, salen ${got.length} ${show(got)}`); return; }
        exp.forEach((e, i) => compare(e, got[i], `${path}[${i}]`, errs));
    } else if (exp !== null && typeof exp === 'object') {
        if (got === null || typeof got !== 'object') { errs.push(`${path}: se esperaba ${show(exp)}, sale ${show(got)}`); return; }
        for (const k of Object.keys(exp)) compare(exp[k], got[k], `${path}.${k}`, errs);
    } else if (typeof exp === 'number') {
        const n = typeof got === 'string' && got !== '*' && got !== '' ? Number(got) : got;
        if (typeof n !== 'number' || Math.abs(n - exp) > 1e-6) errs.push(`${path}: se esperaba ${show(exp)}, sale ${show(got)}`);
    } else if (exp !== got) {
        errs.push(`${path}: se esperaba ${show(exp)}, sale ${show(got)}`);
    }
}
const giftOf = (c) => Array.isArray(c.gift) ? c.gift.join('\n') : c.gift;

// Vista neutra de una pregunta del núcleo (nombres de campo de Moodle).
function neutral(q) {
    const o = { qtype: q.qtype, warnings: q.warnings.map((w) => w.code).sort() };
    if (q.errors.length) o.error = q.errors[0].code;
    for (const k of ['name', 'questiontext', 'questiontextformat', 'generalfeedback', 'single', 'correctanswer', 'feedbacktrue', 'feedbackfalse', 'idnumber', 'tags', 'category']) {
        if (q[k] !== undefined) o[k] = q[k];
    }
    if (q.answers) o.answers = q.answers.map((a) => q.qtype === 'numerical'
        ? { answer: a.answer, tolerance: a.tolerance, fraction: a.fraction, feedback: a.feedback }
        : { text: a.text, fraction: a.fraction, feedback: a.feedback });
    if (q.subquestions) o.subquestions = q.subquestions.map((s) => ({ text: s.text, answer: s.answer }));
    return o;
}

function loadCore() {
    const html = readFileSync(join(here, '..', 'index.html'), 'utf8');
    const m = html.match(/\/\* GIFT-CORE:BEGIN[\s\S]*?\/\* GIFT-CORE:END \*\//);
    if (!m) throw new Error('No encuentro el bloque GIFT-CORE en index.html');
    const ctx = vm.createContext({ atob, btoa, Blob, Response, TextEncoder, TextDecoder, Uint8Array, CompressionStream, DecompressionStream });
    return vm.runInContext(m[0] + '\n;GiftCore', ctx);
}

// Lector antiguo, solo para comparar: se adapta su salida a la vista neutra.
function loadOld() {
    const html = execSync('git show antes-arreglos-2026-11-28:index.html', { cwd: join(here, '..'), encoding: 'utf8' });
    const names = ['parseGIFTFormat', 'parseQuestion', 'parseMultipleChoiceAnswers', 'parseShortAnswers', 'parseMatchingPairs', 'parseNumericalAnswers', 'parseNumericalLine'];
    // Las funciones del lector van seguidas, de parseGIFTFormat a displayQuestions.
    const code = html.slice(html.indexOf(`function ${names[0]}(`), html.indexOf('function displayQuestions('));
    const ctx = vm.createContext({});
    vm.runInContext(code, ctx);
    const T = { multipleChoice: 'multichoice', multipleResponse: 'multichoice', trueFalse: 'truefalse', shortAnswer: 'shortanswer', matching: 'match', numerical: 'numerical', essay: 'essay' };
    return (src) => ctx.parseGIFTFormat(src).map((q) => {
        let qtype = T[q.type];
        if (q.type === 'missingWord') qtype = q.answers.some((a) => a.weight !== 100) ? 'multichoice' : 'shortanswer';
        const o = { qtype, warnings: [], name: q.title, questiontext: q.textAfter ? `${q.text} _____ ${q.textAfter}` : q.text, correctanswer: q.correctAnswer,
            feedbacktrue: q.correctAnswer ? q.correctFeedback : q.wrongFeedback, feedbackfalse: q.correctAnswer ? q.wrongFeedback : q.correctFeedback };
        if (q.answers && q.type !== 'trueFalse' && q.type !== 'essay') o.answers = q.answers.map((a) => q.type === 'numerical'
            ? { answer: a.value, tolerance: a.margin, fraction: a.weight / 100, feedback: a.feedback || '' }
            : { text: a.text, fraction: a.weight / 100, feedback: a.feedback || '' });
        if (q.pairs) o.subquestions = q.pairs.map((p) => ({ text: p.question, answer: p.answer }));
        return o;
    });
}

if (viejo) {
    const parse = loadOld();
    for (const c of casos.casos) {
        const errs = [];
        try {
            const got = parse(giftOf(c).replace(/\r/g, ''));
            const exp = c.esperado.preguntas.map((p) => ({ warnings: [], ...p, warnings: (p.warnings || []).slice().sort() }));
            compare(exp, got, 'preguntas', errs);
        } catch (e) { errs.push('excepción: ' + e.message); }
        result('casos', c.id, errs);
    }
} else {
    const G = loadCore();
    for (const c of casos.casos) {
        const errs = [];
        const src = giftOf(c);
        try {
            const parsed = G.parseFile(src);
            const qs = parsed.blocks.map((b) => b.q).filter(Boolean);
            const exp = c.esperado.preguntas.map((p) => ({ ...p, warnings: (p.warnings || []).slice().sort() }));
            compare(exp, qs.map(neutral), 'preguntas', errs);
            const outcome = { resultado: parsed.outcome.resultado, importadas: parsed.outcome.importadas };
            compare(c.esperado.importacion, outcome, 'importacion', errs);

            // Exportar sin cambios devuelve el archivo tal cual.
            const same = G.exportFile(parsed);
            const norm = (t) => {
                t = t.replace(/^\uFEFF/, '');
                const eol = /\r\n/.test(t) ? '\r\n' : (/\r/.test(t) && !/\n/.test(t) ? '\r' : '\n');
                return t.endsWith(eol) ? t : t + eol;
            };
            if (same !== norm(src)) errs.push(`exportar sin cambios altera el archivo: ${show(same)}`);

            // Ida y vuelta: escribir cada pregunta y volver a leerla da lo mismo.
            for (const q of qs) {
                if (q.errors.length) continue;
                const text = G.writeQuestion(q);
                const back = G.parseText(text);
                const a = neutral(q), b = back[0] ? neutral(back[0]) : null;
                if (a) delete a.warnings;
                if (b) delete b.warnings;
                const e2 = [];
                if (back.length !== 1) e2.push(`salen ${back.length} preguntas`);
                else compare(a, b, 'pregunta', e2);
                if (q.named === false && /^::/.test(text.split('\n').filter((l) => !l.startsWith('//')).join('\n'))) e2.push('inventa un título');
                if (e2.length) errs.push(`ida y vuelta de ${show(text)}: ${e2.join('; ')}`);
            }
        } catch (e) { errs.push('excepción: ' + (e.stack || e.message)); }
        result('casos', c.id, errs);
    }
    for (const t of casos.mlang) {
        const got = G.mlang.filter(t.texto, t.idioma, t.modo);
        result('mlang', t.id, got === t.resultado ? [] : [`se esperaba ${show(t.resultado)}, sale ${show(got)}`]);
    }
    for (const t of casos.edicion_mlang) {
        const got = G.mlang.replaceLanguage(t.texto, t.idioma, t.nuevo ?? '', t.modo);
        const errs = [];
        if (got !== t.resultado) errs.push(`se esperaba ${show(t.resultado)}, sale ${show(got)}`);
        if (t.resultado !== null && G.mlang.filter(got, t.idioma, t.modo) !== t.nuevo) errs.push(`tras editar, en ${t.idioma} se ve ${show(G.mlang.filter(got, t.idioma, t.modo))}`);
        result('edicion_mlang', t.id, errs);
    }
    for (const t of casos.url) {
        const got = await G.decodeFragment(t.fragmento);
        const errs = got === t.gift ? [] : [`se esperaba ${show(t.gift)}, sale ${show(got)}`];
        const again = await G.decodeFragment(await G.encodeFragment(t.gift));
        if (again !== t.gift) errs.push('codificar y descodificar no devuelve lo mismo');
        result('url', t.id, errs);
    }
}

if (fallos.length) console.log(fallos.join('\n'));
console.log(`\n${viejo ? 'Lector antiguo' : 'Núcleo actual'}: ${pass} pasan, ${fail} fallan.`);
process.exit(fail ? 1 : 0);
