#!/usr/bin/env node
/* Tests de Rango Fit sin dependencias: node tests/run.js
   Extrae los scripts de index.html y los ejecuta con vm (el nucleo expone window.RF / module.exports;
   el script de UI expone normalize() mediante el gancho __RF_TEST__ sin tocar el DOM). */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var scripts = []; html.replace(/<script>([\s\S]*?)<\/script>/g, function (_, c) { scripts.push(c); return ''; });

var results = [], failed = 0;
function test(name, fn) {
  try { fn(); results.push(name); console.log('✓ ' + name); }
  catch (e) { failed++; console.log('✗ ' + name + ': ' + (e && e.message ? e.message : e)); }
}
function skip(name, why) { console.log('- ' + name + ' (se salta: ' + why + ')'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'esperado ' + JSON.stringify(b) + ', obtenido ' + JSON.stringify(a)); }
function ok(c, msg) { if (!c) throw new Error(msg || 'condicion falsa'); }
function near(a, b, msg, tol) { if (!(Math.abs(a - b) <= (tol || 1e-6))) throw new Error((msg ? msg + ': ' : '') + 'esperado ~' + b + ', obtenido ' + a); }
function deepEq(a, b, msg) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((msg ? msg + ': ' : '') + 'esperado ' + y + ', obtenido ' + x); }

/* ---- carga de scripts ---- */
var RF, UI = {};
test('index.html tiene 3 scripts y los 3 compilan; sw.js compila', function () {
  eq(scripts.length, 3, 'numero de scripts');
  scripts.forEach(function (c, i) { new vm.Script(c, { filename: 'index.html#script' + (i + 1) }); });
  new vm.Script(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), { filename: 'sw.js' });
  new Function(scripts[0]); new Function(scripts[1]); new Function(scripts[2]);
});
var ctx = { module: { exports: {} }, console: console, __RF_TEST__: function (o) { UI = o; } };
vm.createContext(ctx);
try {
  vm.runInContext(scripts[0], ctx, { filename: 'nucleo' });
  RF = ctx.module.exports;
  vm.runInContext(scripts[1], ctx, { filename: 'ui' });
} catch (e) { console.log('✗ carga de scripts: ' + e.message); process.exit(1); }
ok(RF && RF.epley, 'nucleo cargado'); ok(UI.normalize, 'gancho de UI cargado');

/* ---- helpers ---- */
function sess(date, exs, extra) {
  var s = { id: 's' + date + (extra && extra.id || ''), date: date, routine: '', bw: 80, exercises: exs.map(function (e) { return { ex: e[0], sets: e[1].map(function (x) { return { w: x[0], r: x[1] }; }) }; }) };
  if (extra) Object.keys(extra).forEach(function (k) { s[k] = extra[k]; });
  return s;
}
function profileState(sessions, extra) {
  var st = { v: 3, profile: { sex: 'H', weight: 80, age: 30, unit: 'kg', goal: 'hipertrofia' }, sessions: sessions || [], routines: [], custom: [], draft: null, bwLog: [{ date: '2025-01-01', kg: 80 }], resets: {}, settings: {} };
  if (extra) Object.keys(extra).forEach(function (k) { st[k] = extra[k]; });
  return st;
}

/* ---- 1RM, rangos ---- */
test('epley: formula, tope de 12 reps y 1 rep', function () {
  near(RF.epley(100, 10), 100 * (1 + 10 / 30), 'epley 100x10');
  near(RF.epley(100, 12), 140, 'epley 100x12');
  near(RF.epley(100, 30), 140, 'tope 12 (30 reps = 12)');
  eq(RF.epley(100, 1), 100, '1 rep');
  eq(RF.epley(0, 5), 0, 'sin peso'); eq(RF.epley(100, 101), 0, 'mas de 100 reps');
});
test('setE1RM: por lado duplica, peso corporal suma el cuerpo', function () {
  var banca = RF.byId.banca, dom = RF.byId.dominadas;
  near(RF.setE1RM(banca, { w: 50, r: 8 }, 80, true), 100 * (1 + 8 / 30), 'side');
  near(RF.setE1RM(banca, { w: 50, r: 8, side: true }, 80), 100 * (1 + 8 / 30), 'side en la serie');
  near(RF.setE1RM(banca, { w: 50, r: 20 }, 80), 50 * (1 + 12 / 30), 'tope 12');
  near(RF.setE1RM(dom, { w: 10, r: 5 }, 80), (80 * dom.bw + 10) * (1 + 5 / 30), 'peso corporal');
  eq(RF.setE1RM(dom, { w: 10, r: 5 }, 80, true), RF.setE1RM(dom, { w: 10, r: 5 }, 80), 'side no aplica a peso corporal');
});
test('scoreFromRatio / rankInfo: nudos, tope y etiquetas', function () {
  var std = RF.byId.banca.stdH;
  eq(RF.scoreFromRatio(0, std), 0); near(RF.scoreFromRatio(std[0], std), 15, 'principiante = 15');
  near(RF.scoreFromRatio(std[2], std), 50, 'intermedio = 50'); near(RF.scoreFromRatio(std[4], std), 85, 'elite = 85');
  eq(RF.scoreFromRatio(std[4] * 5, std), 100, 'tope 100');
  ok(RF.scoreFromRatio(1.0, std) > RF.scoreFromRatio(0.9, std), 'monotona');
  var r0 = RF.rankInfo(0), r100 = RF.rankInfo(100);
  eq(r0.label, RF.RANKS[0].name + ' III', 'rango minimo'); eq(r0.level, 0);
  eq(r100.level, 20, 'nivel maximo'); eq(r100.next, null); eq(r100.label, RF.RANKS[6].name + ' I');
  eq(RF.rankInfo(50).rank, Math.floor(RF.levelOf(50) / 3));
});

/* ---- musculos y general ---- */
function exScoreOf(sessions, id) { return RF.computeAll(sessions, 80, 'H').ex[id].score; }
test('muscleStats: principal = promedio de los 2 mejores ejercicios', function () {
  var S = [sess('2025-02-01', [['banca', [[100, 5]]], ['banca_inc', [[70, 5]]], ['pecho_maq', [[40, 8]]]])];
  var c = RF.computeAll(S, 80, 'H'), pecho = c.muscles.filter(function (m) { return m.id === 'pecho'; })[0];
  var sc = ['banca', 'banca_inc', 'pecho_maq'].map(function (id) { return c.ex[id].score; }).sort(function (a, b) { return b - a; });
  near(pecho.score, (sc[0] + sc[1]) / 2, 'promedio de los 2 mejores');
  eq(pecho.items.filter(function (i) { return i.counts; }).length, 2, 'solo 2 cuentan');
  eq(pecho.sec, false);
});
test('muscleStats: sin principal, el secundario cuenta al 70%', function () {
  var S = [sess('2025-02-01', [['banca', [[100, 5]]]])];
  var c = RF.computeAll(S, 80, 'H'), tri = c.muscles.filter(function (m) { return m.id === 'triceps'; })[0];
  near(tri.score, c.ex.banca.score * 0.7, 'banca (0,5 en triceps) x 0,7');
  eq(tri.sec, true, 'marcado como via secundario');
});
test('muscleStats: solo secundario < 0,5 no da rango', function () {
  var S = [sess('2025-02-01', [['banca', [[100, 5]]]])];
  var c = RF.computeAll(S, 80, 'H'), ho = c.muscles.filter(function (m) { return m.id === 'hombros'; })[0];
  eq(ho.score, null, 'hombros (0,4) sin rango'); eq(ho.only2, true, 'aparece como "solo secundario"');
});
test('computeAll: general = suma de los 12 / 12 y provisional', function () {
  var S = [sess('2025-02-01', [['banca', [[100, 5]]]])];
  var c = RF.computeAll(S, 80, 'H'), sum = 0, n = 0;
  c.muscles.forEach(function (m) { if (m.score !== null) { sum += m.score; n++; } });
  eq(c.overall.total, 12); eq(c.overall.count, n); near(c.overall.score, sum / 12, 'general /12'); near(c.overall.ranked, sum / n, 'promedio de los rankeados');
  eq(c.overall.provisional, true, 'provisional con < 12');
  eq(RF.computeAll([], 80, 'H').overall.score, null, 'sin datos');
});
test('checkJump: salto 1,5x sobre el mejor previo', function () {
  var S = [sess('2025-01-01', [['banca', [[60, 8]]]])], prev = RF.setE1RM(RF.byId.banca, { w: 60, r: 8 }, 80);
  ok(RF.checkJump(S, 'banca', [{ w: 100, r: 8 }], 80, null, false, 'H'), 'salto grande avisa');
  eq(RF.checkJump(S, 'banca', [{ w: 70, r: 8 }], 80, null, false, 'H'), null, 'progreso normal no avisa');
  var j = RF.checkJump(S, 'banca', [{ w: 100, r: 8 }], 80, null, false, 'H'); near(j.prev, prev, 'prev'); ok(!j.first);
});
test('checkJump: primer registro por encima de la elite avisa', function () {
  var j = RF.checkJump([], 'banca', [{ w: 200, r: 5 }], 80, null, false, 'H');
  ok(j && j.first, 'primer registro absurdo avisa');
  eq(RF.checkJump([], 'banca', [{ w: 60, r: 8 }], 80, null, false, 'H'), null, 'primer registro normal no avisa');
});

/* ---- metas ---- */
test('meta por defecto: tope del rango de reps x series', function () {
  deepEq(RF.defaultGoal({ reps: '6-8', series: 4, w: 20 }), { w: 20, reps: [8, 8, 8, 8] });
  deepEq(RF.goalOf({ reps: '6-8', series: 4, w: 20 }), { w: 20, reps: [8, 8, 8, 8] });
  deepEq(RF.goalOf({ reps: '6-8', series: 4, w: 20, goal: { w: 22.5, reps: [8, 8, 7, 6] } }), { w: 22.5, reps: [8, 8, 7, 6] });
  eq(RF.goalOf({ series: 3 }), null, 'sin reps no hay meta');
});
test('meta en notas: "Meta: 8-8-8-8" se extrae y se limpia de las notas', function () {
  var r = RF.extractGoalFromNotes('Peso por lado. Meta: 8-8-8-8. Descanso 2-3 min');
  deepEq(r.reps, [8, 8, 8, 8]); ok(!/meta/i.test(r.notes), 'notas sin "Meta"'); ok(/Peso por lado/.test(r.notes) && /Descanso/.test(r.notes), 'resto de la nota intacto');
  eq(RF.extractGoalFromNotes('solo tecnica').reps, null);
  deepEq(RF.extractGoalFromNotes('meta 10x10x10').reps, [10, 10, 10]);
});
test('evalGoal: 2 de 4 series cumplidas no es meta cumplida', function () {
  var g = { w: 20, reps: [8, 8, 8, 8] };
  var r = RF.evalGoal(g, [{ w: 20, r: 8 }, { w: 20, r: 8 }, { w: 20, r: 6 }, { w: 15, r: 8 }]);
  eq(r.done, 2); eq(r.total, 4); eq(r.met, false);
  eq(RF.evalGoal(g, [{ w: 20, r: 8 }, { w: 22.5, r: 9 }, { w: 20, r: 8 }, { w: 20, r: 8 }]).met, true, 'cumple (peso/reps mayores valen)');
  eq(RF.evalGoal(g, [{ w: 20, r: 8, done: false }, { w: 20, r: 8 }, { w: 20, r: 8 }, { w: 20, r: 8 }]).done, 3, 'serie no marcada no cuenta');
});

/* ---- importar rutinas ---- */
var FIXTURE = JSON.stringify({ rutinas: [
  { nombre: 'Día 1 - Pecho + Espalda A', ejercicios: [
    { ejercicio: 'Press de pecho en máquina', series: 4, reps: '6-8', peso: 20, por_lado: true, rpe: 8, notas: 'Peso por lado. Meta: 8-8-8-8. Descanso 2-3 min' },
    { ejercicio: 'Jalón al pecho en polea', series: 4, reps: '8-10', rpe: 8, notas: 'Meta: 10-10-10-10. Descanso 2 min' },
    { ejercicio: 'Press inclinado en Smith', series: 3, reps: '8-10', peso: 15 },
    { ejercicio: 'Remo en T', series: 3, reps: '8-10', peso: 25 },
    { ejercicio: 'Pec deck', series: 3, reps: '10-12', peso: 25, notas: 'Meta: 12-12-12' } ] },
  { nombre: 'Día 2 - Hombros + Brazos A', ejercicios: [
    { ejercicio: 'Press militar en máquina', series: 3, reps: '8-10', peso: 10 },
    { ejercicio: 'Elevaciones laterales', series: 4, reps: '12-15', peso: 8 },
    { ejercicio: 'Pec deck reverso', series: 3, reps: '12-15', peso: 25 },
    { ejercicio: 'Extensión de tríceps en polea', series: 3, reps: '10-12' },
    { ejercicio: 'Curl martillo en polea', series: 3, reps: '10-12' } ] } ] });
test('parseRoutines/matchRoutines: fixture embebido (2 rutinas, 10 ejercicios, score >= 0,75)', function () {
  var p = RF.matchRoutines(RF.parseRoutines(FIXTURE), RF.all());
  eq(p.routines.length, 2); eq(p.routines[0].ejercicios.length + p.routines[1].ejercicios.length, 10);
  p.routines.forEach(function (r) { r.ejercicios.forEach(function (e) { ok(e.match.score >= 0.75, e.raw + ' score ' + e.match.score); }); });
  var e0 = p.routines[0].ejercicios[0];
  eq(e0.match.id, 'pecho_maq'); eq(e0.side, true); deepEq(e0.goal.reps, [8, 8, 8, 8]); eq(e0.goal.w, 20); ok(!/meta/i.test(e0.notas));
  eq(e0.rest, 120, 'descanso 2-3 min -> 120 s');
});
var maxiPath = path.join(root, 'rutina-maxi.json');
if (fs.existsSync(maxiPath)) {
  test('parseRoutines/matchRoutines: rutina-maxi.json (36 ejercicios, score >= 0,75)', function () {
    var p = RF.matchRoutines(RF.parseRoutines(fs.readFileSync(maxiPath, 'utf8')), RF.all()), n = 0;
    p.routines.forEach(function (r) { r.ejercicios.forEach(function (e) { n++; ok(e.match.score >= 0.75, e.raw + ' score ' + e.match.score); }); });
    eq(n, 36);
  });
} else skip('rutina-maxi.json', 'el archivo no existe (esta en .gitignore)');
test('matchExercise: 15 nombres conocidos', function () {
  var cases = [['Bench press', 'banca'], ['Squat', 'sentadilla'], ['Deadlift', 'muerto'], ['Pull ups', 'dominadas'], ['Lat pulldown', 'jalon'],
    ['Barbell curl', 'curl_barra'], ['Lateral raises', 'lateral'], ['Hip thrust', 'hipthrust'], ['Overhead press', 'militar'], ['Romanian deadlift', 'rumano'],
    ['Sentadilla hack', 'hack'], ['Gemelos de pie', 'gemelo_pie'], ['Press de pecho en máquina', 'pecho_maq'], ['Pec deck', 'pec_deck'], ['Remo en T', 'remo_t']];
  cases.forEach(function (c) { var m = RF.matchExercise(c[0], RF.all()); eq(m.id, c[1], c[0]); ok(m.score >= 0.5, c[0] + ' score ' + m.score); });
});

/* ---- respuesta del entrenador ---- */
var ENTRY = '{"rutina":"Día 1","comentario":"Buen día","ejercicios":[{"ejercicio":"Press de pecho en máquina","meta":{"peso":22.5,"reps":[8,8,8,8]},"por_lado":true,"descanso":"2-3 min","notas":"pausa 1 s"}]}';
test('parseCoach: con envoltura {proxima_sesion:{...}} dentro de texto y fences', function () {
  var p = RF.parseCoach('Muy buena sesión.\n```json\n{"proxima_sesion":' + ENTRY + '}\n```\nFin');
  eq(p.routine, 'Día 1'); eq(p.comment, 'Buen día'); eq(p.ejercicios.length, 1);
  var e = p.ejercicios[0]; eq(e.goal.w, 22.5); deepEq(e.goal.reps, [8, 8, 8, 8]); eq(e.side, true); eq(e.rest, 120); eq(e.has.goal, true);
});
test('parseCoach: sin envoltura', function () {
  var p = RF.parseCoach(ENTRY); eq(p.routine, 'Día 1'); eq(p.ejercicios[0].goal.w, 22.5);
});
test('parseCoach: meta como objeto, como string y como lista', function () {
  function one(meta) { return RF.parseCoach(JSON.stringify({ rutina: 'X', ejercicios: [{ ejercicio: 'Pec deck', meta: meta }] })).ejercicios[0].goal; }
  deepEq(one({ peso: 30, reps: [12, 12, 12] }), { w: 30, reps: [12, 12, 12] });
  deepEq(one('10-10-10-10'), { w: null, reps: [10, 10, 10, 10] }, 'string');
  deepEq(one([8, 8, 8]), { w: null, reps: [8, 8, 8] }, 'lista');
});
test('parseCoachAll: array de proxima_sesion (una por rutina) y objeto', function () {
  var two = '{"proxima_sesion":[' + ENTRY + ',' + ENTRY.replace('Día 1', 'Día 2').replace('Press de pecho en máquina', 'Pec deck') + ']}';
  var all = RF.parseCoachAll('Resumen de la semana\n```json\n' + two + '\n```');
  eq(all.length, 2); eq(all[0].routine, 'Día 1'); eq(all[1].routine, 'Día 2'); eq(all[1].ejercicios[0].raw, 'Pec deck');
  eq(RF.parseCoachAll('{"proxima_sesion":' + ENTRY + '}').length, 1);
  eq(RF.parseCoach(two).routine, 'Día 1', 'parseCoach devuelve la primera');
  eq(RF.parseCoachAll('nada de json por aqui').length, 0); eq(RF.parseCoach('{"a":1}'), null);
});

/* ---- exportaciones ---- */
function exportState(met) {
  var goal = { w: 20, reps: [8, 8, 8, 8] };
  var s = sess('2025-03-03', [['pecho_maq', met ? [[20, 8], [20, 8], [20, 8], [20, 8]] : [[20, 8], [20, 8], [20, 6], [17.5, 8]]]], { routine: 'Día 1' });
  s.exercises[0].goal = goal; s.exercises[0].side = true;
  return profileState([sess('2025-02-24', [['pecho_maq', [[17.5, 8], [17.5, 8], [17.5, 8]]]], { routine: 'Día 1' }), s]);
}
test('buildExport: meta cumplida', function () {
  var r = RF.buildExport(UI.normalize(exportState(true)), '2025-03-03', '', { coach: true }), e = r.obj.ejercicios[0];
  eq(e.meta_cumplida, true); eq(e.series_cumplidas, '4/4'); eq(r.obj.resumen.metas_cumplidas.cumplidas, 1);
  ok(/✅ meta cumplida/.test(r.md), 'md marca la meta cumplida'); ok(/"proxima_sesion"/.test(r.obj.instrucciones_respuesta));
});
test('buildExport: meta no cumplida, y sin coach no trae instrucciones', function () {
  var r = RF.buildExport(UI.normalize(exportState(false)), '2025-03-03', '', { coach: false }), e = r.obj.ejercicios[0];
  eq(e.meta_cumplida, false); eq(e.series_cumplidas, '2/4'); eq(r.obj.resumen.metas_cumplidas.cumplidas, 0);
  ok(/no cumplida/.test(r.md)); eq(r.obj.instrucciones_respuesta, undefined);
  eq(RF.buildExport(UI.normalize(exportState(true)), '2025-03-04', ''), null, 'sin sesiones ese dia');
});
test('buildWeekExport: 2 sesiones en la semana, instrucciones con lista y semana vacia = null', function () {
  var st = UI.normalize(profileState([
    sess('2025-02-24', [['banca', [[60, 8], [60, 8]]]], { routine: 'Día 1' }),
    sess('2025-03-03', [['pecho_maq', [[20, 8], [20, 8], [20, 8], [20, 8]]]], { routine: 'Día 1' }),
    sess('2025-03-05', [['pec_deck', [[25, 12], [25, 12]]]], { routine: 'Día 2' })]));
  st.sessions[1].exercises[0].goal = { w: 20, reps: [8, 8, 8, 8] };
  var r = RF.buildWeekExport(st, '2025-03-05', 'ok?', { coach: true });
  eq(r.obj.semana.desde, '2025-03-03'); eq(r.obj.semana.hasta, '2025-03-09'); eq(r.obj.sesiones.length, 2); eq(r.obj.resumen.sesiones, 2);
  eq(r.obj.resumen.metas_cumplidas.cumplidas, 1); ok(r.obj.resumen.por_musculo.length > 0, 'musculos');
  ok(/"proxima_sesion":\[/.test(r.obj.instrucciones_respuesta), 'lista de proxima_sesion'); ok(/Día 1/.test(r.obj.instrucciones_respuesta) && /Día 2/.test(r.obj.instrucciones_respuesta));
  ok(/Resumen semanal 2025-03-03/.test(r.md)); eq(JSON.parse(r.json).tipo, 'resumen_semanal');
  eq(RF.buildWeekExport(st, '2025-03-17', ''), null, 'semana sin sesiones');
  // la instruccion semanal se puede leer con el propio parser (ida y vuelta)
  var parsed = RF.parseCoachAll(r.obj.instrucciones_respuesta); eq(parsed.length, 2, 'ejemplo de instrucciones parseable: una por rutina');
});

/* ---- normalize (script de UI) ---- */
var V1 = { v: 1, profile: { sex: 'H', weight: 75, age: 28, unit: 'kg', goal: '' },
  sessions: [{ id: 'a', date: '2024-05-01', exercises: [{ ex: 'banca', sets: [{ w: 60, r: 8 }, { w: 60, r: 7 }] }] }],
  routines: [{ id: 'r1', name: 'Empuje', exs: ['banca', 'militar'] }], custom: [], draft: null };
test('normalize: estado v1 antiguo (sin bw, rutinas con exs) se migra', function () {
  var n = UI.normalize(JSON.parse(JSON.stringify(V1)));
  eq(n.v, 3); eq(n.sessions[0].bw, 75, 'sin bw -> el del perfil'); eq(n.sessions[0].exercises[0].sets.length, 2);
  eq(n.routines[0].items.length, 2); eq(n.routines[0].items[0].series, 3); eq(n.routines[0].items[0].ex, 'banca');
  eq(n.bwLog.length, 1); eq(n.bwLog[0].kg, 75); eq(n.bwLog[0].date, '2024-05-01', 'registro de peso en la primera sesion');
  deepEq(n.stepBy, {}); eq(n.gymOn, false);
});
test('normalize: estado actual (round-trip idempotente) conserva pasos y modo gimnasio', function () {
  var cur = profileState([sess('2025-03-03', [['banca', [[60, 8]]]], { routine: 'Día 1' })], {
    routines: [{ id: 'r1', name: 'Día 1', items: [{ ex: 'banca', series: 4, reps: '6-8', w: 60, goal: { w: 60, reps: [8, 8, 8, 8] } }], next: null, lastNext: null }],
    stepBy: { banca: 5, nope: 3, militar: -1 }, lastBackup: '2025-03-01',
    draft: { date: '2025-03-04', routine: 'Día 1', rid: 'r1', sug: null, editId: '', items: [{ ex: 'banca', notes: '', sets: [{ w: '', r: '', pw: '60', pr: '8', done: false }] }] }, gymOn: true });
  var a = UI.normalize(JSON.parse(JSON.stringify(cur)));
  var b = UI.normalize(JSON.parse(JSON.stringify(a)));
  deepEq(b, a, 'idempotente');
  deepEq(a.stepBy, { banca: 5 }, 'pasos invalidos descartados'); eq(a.gymOn, true); eq(a.lastBackup, '2025-03-01'); eq(a.routines[0].items[0].goal.reps.length, 4);
  eq(UI.normalize(Object.assign({}, JSON.parse(JSON.stringify(cur)), { draft: null })).gymOn, false, 'modo gimnasio sin entrenamiento en curso se apaga');
});
test('normalize: basura NO lanza, devuelve un estado vacio valido (el bloqueo por datos ilegibles lo decide load() con JSON.parse/no-objeto)', function () {
  [null, undefined, 5, 'texto', true, [], [1, 2], {}, { sessions: 5, routines: 'x', draft: 7, profile: 'x', settings: 3 },
    { profile: { sex: 'Z', weight: 'abc' }, sessions: [null, { date: 'mal' }, { date: '2025-01-01', exercises: [null, { ex: 'no', sets: 3 }] }], routines: [null, { items: 'x' }] }
  ].forEach(function (g, i) {
    var n; try { n = UI.normalize(g); } catch (e) { throw new Error('caso ' + i + ' lanzo: ' + e.message); }
    eq(n.v, 3, 'caso ' + i + ' v'); ok(Array.isArray(n.sessions) && Array.isArray(n.routines) && Array.isArray(n.bwLog), 'caso ' + i + ' arrays');
    eq(n.sessions.length, 0, 'caso ' + i + ' sesiones'); eq(n.profile, null, 'caso ' + i + ' perfil');
  });
});


/* ---- catalogo nuevo y ejercicios por tiempo ---- */
test('catalogo: ids nuevos existen; sin estandares quedan en null', function () {
  ['hipthrust_maq', 'remo_sent_maq', 'jalon_maq', 'inc_mc', 'patada_pol', 'stepup_mc', 'crunch_bici', 'plancha', 'plancha_lat'].forEach(function (id) { ok(RF.byId[id], 'falta ' + id); });
  deepEq(RF.byId.jalon_maq.stdH, RF.byId.jalon.stdH, 'jalon_maq copia std'); deepEq(RF.byId.jalon_maq.m, RF.byId.jalon.m);
  eq(RF.byId.plancha.stdH, null); eq(RF.byId.plancha.stdM, null); eq(RF.byId.crunch_bici.stdH, null); eq(RF.byId.crunch_bici.time, undefined);
  eq(RF.byId.plancha.time, true); eq(RF.byId.plancha_lat.time, true);
});
test('matchExercise: sinonimos nuevos apuntan al id correcto y no rompen los actuales', function () {
  [['Plancha', 'plancha'], ['Plancha frontal', 'plancha'], ['Plancha lateral (cada lado)', 'plancha_lat'], ['Crunch bicicleta', 'crunch_bici'],
    ['Abdominales bicicleta', 'crunch_bici'], ['Patada de glúteo en polea o máquina', 'patada_pol'], ['Step-ups con mancuernas', 'stepup_mc'],
    ['Subida al cajón', 'stepup_mc'], ['Máquina de hip thrust', 'hipthrust_maq'], ['Remo sentado (disco)', 'remo_sent_maq'], ['Jalón al pecho (disco)', 'jalon_maq'],
    ['Press inclinado con mancuernas', 'inc_mc'], ['Jalón al pecho en polea', 'jalon'], ['Press inclinado con barra', 'banca_inc'], ['Hip thrust', 'hipthrust'],
    ['Remo en polea baja', 'remo_polea']].forEach(function (c) {
    var m = RF.matchExercise(c[0]); eq(m.id, c[1], c[0]); ok(m.score >= 0.5, c[0] + ' score ' + m.score);
  });
});
test('ejercicio por tiempo: sin 1RM, volumen ni rango; expone bestSec', function () {
  var pl = RF.byId.plancha;
  eq(RF.setE1RM(pl, { w: 0, r: 45 }, 80), 0); eq(RF.setVolume(pl, { w: 0, r: 45 }, 80), 0);
  var S = [sess('2025-02-01', [['plancha', [[0, 45], [0, 60], [0, 40]]]])];
  var st = RF.exerciseStats(S, 80, 'H').plancha;
  eq(st.bestSec, 60); eq(st.score, null); eq(st.best, 0);
  eq(RF.checkJump(S, 'plancha', [{ w: 0, r: 600 }], 80, null, false, 'H'), null, 'sin salto de 1RM');
  eq(RF.computeAll(S, 80, 'H').overall.count, 0, 'no da rango a ningun musculo');
});
test('fmtGoal/evalGoal de tiempo: segundos sin kg', function () {
  var g = { w: null, reps: [45, 45, 45] }, t = RF.fmtGoal(g, false, null, true);
  eq(t, '45 s · 45 s · 45 s'); ok(!/kg/.test(t), 'sin kg');
  var ev = RF.evalGoal(g, [{ w: 0, r: 45 }, { w: 0, r: 50 }, { w: 0, r: 40 }], true);
  eq(ev.done, 2); eq(ev.met, false);
});
test('buildExport con plancha muestra segundos', function () {
  var st = UI.normalize(profileState([sess('2025-03-03', [['plancha', [[0, 45], [0, 50], [0, 40]]], ['banca', [[60, 8]]]])]));
  eq(st.sessions[0].exercises.length, 2, 'la plancha sobrevive a normalize');
  var r = RF.buildExport(st, '2025-03-03', '', { coach: true });
  ok(/3 series: 45 s, 50 s, 40 s/.test(r.md), r.md.match(/.*series: 45.*/));
  eq(r.obj.ejercicios[0].mejor_segundos, 50 > 45 ? 50 : 45); ok(r.json.indexOf('"segundos"') > 0);
  var w = RF.buildWeekExport(st, '2025-03-03', '', { coach: false });
  ok(/50 s/.test(w.md), 'semana');
});
test('personalizado type time queda con time:true y normalize lo conserva', function () {
  var st = UI.normalize(profileState([], { custom: [{ id: 'c_abc1', name: 'Hollow hold', muscle: 'abdomen', type: 'time', like: 'banca' }] }));
  eq(st.custom[0].type, 'time');
  var ex = RF.byId.c_abc1; eq(ex.time, true); eq(ex.equip, 'Peso corporal'); eq(ex.stdH, null); eq(ex.bw, 0);
  var n = UI.normalize(profileState([sess('2025-03-03', [['c_abc1', [[0, 30]]]])], { custom: [{ id: 'c_abc1', name: 'Hollow hold', muscle: 'abdomen', type: 'time' }] }));
  eq(n.sessions[0].exercises[0].sets[0].r, 30);
  RF.setCustom([]);
});
test('importPrompt explica los segundos de las planchas', function () { ok(/SEGUNDOS/.test(RF.importPrompt())); });


/* ---- estancamiento, discos, diffs de tiempo, normalize nuevo ---- */
function bancaSess(dates, w) { return dates.map(function (d, i) { return sess(d, [['banca', [[Array.isArray(w) ? w[i] : w, 8]]]]); }); }
test('stagnation: menos de 4 sesiones no alerta', function () {
  var r = RF.stagnation(bancaSess(['2025-03-01', '2025-03-08', '2025-03-15'], 60), 'banca', { bw: 80 });
  eq(r.stalled, false); eq(r.sessions, 3);
});
test('stagnation: 4 sesiones sin mejorar = estancado', function () {
  var r = RF.stagnation(bancaSess(['2025-03-01', '2025-03-08', '2025-03-15', '2025-03-22'], [70, 60, 60, 60]), 'banca', { bw: 80 });
  eq(r.stalled, true); eq(r.sessions, 4); ok(r.best >= r.recentBest, 'mejor previo >= reciente'); eq(r.last, '2025-03-22');
});
test('stagnation: mejora en las 3 ultimas = no estancado; +0,5% de tolerancia', function () {
  eq(RF.stagnation(bancaSess(['2025-03-01', '2025-03-08', '2025-03-15', '2025-03-22'], [60, 60, 60, 65]), 'banca', { bw: 80 }).stalled, false);
  eq(RF.stagnation(bancaSess(['2025-03-01', '2025-03-08', '2025-03-15', '2025-03-22'], [100, 100, 100, 100.3]), 'banca', { bw: 80 }).stalled, true, 'dentro del 0,5%');
});
test('stagnation: hueco de mas de 21 dias entre las dos ultimas = sin alerta', function () {
  eq(RF.stagnation(bancaSess(['2025-02-01', '2025-02-08', '2025-02-15', '2025-03-20'], 60), 'banca', { bw: 80 }).stalled, false);
  eq(RF.stagnation(bancaSess(['2025-02-01', '2025-02-08', '2025-02-15', '2025-03-08'], 60), 'banca', { bw: 80 }).stalled, true, '21 dias exactos si alerta');
});
test('stagnation: ejercicio por tiempo usa los mejores segundos; resets descartan lo anterior', function () {
  var mk = function (d, sec) { return sess(d, [['plancha', [[0, sec]]]]); };
  var ss = [mk('2025-03-01', 60), mk('2025-03-08', 50), mk('2025-03-15', 55), mk('2025-03-22', 60)];
  eq(RF.stagnation(ss, 'plancha', { bw: 80 }).stalled, true);
  ss.push(mk('2025-03-29', 70)); eq(RF.stagnation(ss, 'plancha', { bw: 80 }).stalled, false, 'mejora');
  var r = RF.stagnation(bancaSess(['2025-03-01', '2025-03-08', '2025-03-15', '2025-03-22'], [100, 60, 60, 60]), 'banca', { bw: 80, resets: { banca: '2025-03-08' } });
  eq(r.sessions, 3); eq(r.stalled, false, 'con reset solo cuentan 3 sesiones');
});
test('buildExport / semanal: linea de estancado salvo descartado', function () {
  var st = UI.normalize(profileState(bancaSess(['2025-03-03', '2025-03-10', '2025-03-17', '2025-03-24'], [70, 60, 60, 60])));
  var r = RF.buildExport(st, '2025-03-24', '', { coach: false });
  ok(/Estancado \(3 sesiones sin mejorar\)/.test(r.md), 'aparece'); eq(r.obj.ejercicios[0].estancado, true);
  ok(/Estancado \(3 sesiones sin mejorar\)/.test(RF.buildWeekExport(st, '2025-03-24', '', { coach: false }).md), 'semanal');
  st.stallDismiss = { banca: '2025-03-24' };
  ok(!/Estancado/.test(RF.buildExport(st, '2025-03-24', '', { coach: false }).md), 'descartado');
});
test('platesFor: 60 kg con barra 20 = 20 por lado; restos', function () {
  var P = [25, 20, 15, 10, 5, 2.5, 1.25];
  deepEq(RF.platesFor((60 - 20) / 2, P), { plates: [20], rest: 0 });
  deepEq(RF.platesFor(21.25, P), { plates: [20, 1.25], rest: 0 });
  deepEq(RF.platesFor(21.25, [25, 20, 15, 10, 5, 2.5]), { plates: [20], rest: 1.25 }, 'sin 1,25: resto');
  deepEq(RF.platesFor(1.25, [25, 20, 10, 5, 2.5]), { plates: [], rest: 1.25 }, 'sin disco de 1,25');
  deepEq(RF.platesFor(46.25, P), { plates: [25, 20, 1.25], rest: 0 });
  eq(RF.platesFor(0.1 + 0.2, [0.1, 0.2]).rest, 0, 'enteros en gramos');
});
test('diff de un ejercicio de tiempo habla de segundos y no de reps ni peso', function () {
  var old = { ex: 'plancha', series: 3, reps: '30', w: null, side: false }, nw = { ex: 'plancha', reps: '45', w: 20, side: true, goal: { w: 25, reps: [45, 45, 45] } };
  var f = RF.diffItem(old, nw), txt = f.map(UI.fieldTxt).join(' | ');
  ok(/45 s/.test(txt), txt); ok(!/reps/.test(txt) && !/kg/.test(txt), 'sin reps ni kg: ' + txt);
  eq(f.filter(function (x) { return x.k === 'peso' || x.k === 'lado'; }).length, 0);
  eq(UI.fromTxt(f.filter(function (x) { return x.k === 'reps'; })[0]), '30 s');
  ok(/reps/.test(UI.fieldTxt(RF.diffItem({ ex: 'banca', series: 3, reps: '6' }, { ex: 'banca', reps: '8' })[0])), 'banca sigue con reps');
});
test('normalize conserva settings, plates, barW y stallDismiss (y descarta basura)', function () {
  var n = UI.normalize(profileState([], { settings: { sound: false, vibrate: false, notifAsked: true }, plates: [20, 10, 5, 0, -3, 'x', 2.5, 10], barW: { banca: 15, militar: 7, nope: 20 }, stallDismiss: { banca: '2025-03-24', sentadilla: 'mal', nope: '2025-01-01' } }));
  eq(n.settings.sound, false); eq(n.settings.vibrate, false); eq(n.settings.notifAsked, true);
  deepEq(n.plates, [20, 10, 5, 2.5]); deepEq(n.barW, { banca: 15 }); deepEq(n.stallDismiss, { banca: '2025-03-24' });
  var d = UI.normalize({}); deepEq(d.plates, [25, 20, 15, 10, 5, 2.5, 1.25]); eq(d.settings.sound, true); deepEq(d.barW, {});
  deepEq(UI.normalize(JSON.parse(JSON.stringify(n))), n, 'idempotente');
});

test('normalize conserva font, theme y weekGoal (y vuelve a los valores por defecto con basura)', function () {
  var n = UI.normalize(profileState([], { settings: { font: 'xl', theme: 'light', weekGoal: 5 } }));
  eq(n.settings.font, 'xl'); eq(n.settings.theme, 'light'); eq(n.settings.weekGoal, 5);
  var b = UI.normalize(profileState([], { settings: { font: 'enorme', theme: 'rosa', weekGoal: 9 } }));
  eq(b.settings.font, 'normal'); eq(b.settings.theme, 'auto'); eq(b.settings.weekGoal, null);
  var d = UI.normalize({}); eq(d.settings.font, 'normal'); eq(d.settings.theme, 'auto'); eq(d.settings.weekGoal, null);
  deepEq(UI.normalize(JSON.parse(JSON.stringify(n))), n, 'idempotente');
});
test('streak: 0, 3 semanas y semana actual parcial', function () {
  var today = '2025-03-12'; // miercoles; la semana actual empieza el lunes 2025-03-10
  eq(RF.streak([], 2, today), 0, 'sin datos');
  var prev3 = ['2025-03-03', '2025-03-05', '2025-02-24', '2025-02-26', '2025-02-17', '2025-02-19'];
  eq(RF.streak(prev3.concat(['2025-03-10']), 2, today), 3, 'semana actual parcial (1/2) no suma ni rompe');
  eq(RF.streak(prev3.concat(['2025-03-10', '2025-03-12']), 2, today), 4, 'la actual suma si ya cumple');
  eq(RF.streak(prev3.concat(['2025-03-03']), 2, today), 3, 'dias repetidos no cuentan doble');
  eq(RF.streak(['2025-03-03', '2025-03-05', '2025-02-17', '2025-02-19'], 2, today), 1, 'un hueco corta la racha');
  eq(RF.streak(['2025-03-03', '2025-03-05'], 2, today), 1, 'solo la anterior');
  eq(RF.streak(['2025-03-13'], 1, today), 0, 'un dia futuro no cuenta');
});
test('calendarWeeks: 12 semanas de 7 dias, la ultima contiene hoy', function () {
  var today = '2025-03-12', w = RF.calendarWeeks(['2025-03-10', '2025-03-10', '2025-03-03'], today, 12);
  eq(w.length, 12); w.forEach(function (x) { eq(x.days.length, 7); eq(x.start, RF.weekStart(x.days[0].date)); });
  var last = w[11]; eq(last.start, '2025-03-10'); eq(last.days[0].date, '2025-03-10'); eq(last.days[6].date, '2025-03-16');
  ok(last.days.some(function (d) { return d.today && d.date === today; }), 'contiene hoy');
  eq(last.days[0].n, 2, 'sesiones del dia'); eq(last.count, 1, 'dias entrenados'); eq(last.days[3].future, true); eq(last.days[2].future, false);
  eq(w[10].count, 1); eq(w[0].start, RF.addDays('2025-03-10', -77));
});
test('rankHistory: un punto por fecha distinta, provisional y orden cronologico', function () {
  var ss = [sess('2025-03-10', [['banca', [[80, 6]]]]), sess('2025-03-03', [['banca', [[60, 8]]]]), sess('2025-03-10', [['sentadilla', [[100, 5]]]], { id: 'x' })];
  var h = RF.rankHistory(ss, { sex: 'H', weight: 80 }, [{ date: '2025-01-01', kg: 80 }], {});
  eq(h.length, 2, 'dos fechas distintas'); eq(h[0].date, '2025-03-03'); eq(h[1].date, '2025-03-10');
  eq(h[0].provisional, true); eq(h[1].provisional, true); ok(h[0].count < 12 && h[1].count < 12);
  ok(h[0].score > 0 && h[1].score > h[0].score, 'sube con mas cargas'); eq(Object.keys(h[0].muscles).length, 12, '12 musculos por punto');
  eq(h[0].muscles.cuadriceps, null, 'sin rango en esa fecha: hueco');
  eq(RF.rankHistory([], { sex: 'H', weight: 80 }, [], {}).length, 0);
  var s2 = [sess('2025-03-03', [['banca', [[100, 6]]]]), sess('2025-03-10', [['sentadilla', [[100, 5]]]], { id: 'x' })], P = { sex: 'H', weight: 80 };
  var a = RF.rankHistory(s2, P, [], {}), b = RF.rankHistory(s2, P, [], { banca: '2025-03-08' });
  near(b[0].score, a[0].score, 'antes del reset igual', 1e-9); ok(b[1].score < a[1].score, 'tras el reset no cuenta la banca anterior');
});
test('el token de la nube no entra en el respaldo (backupJson no lee rangofit:gist)', function () {
  var reads = [], TOKEN = 'ghp_SECRETO_DE_PRUEBA_123';
  ctx.localStorage = { getItem: function (k) { reads.push(k); return k === UI.GKEY ? JSON.stringify({ token: TOKEN, id: 'abc' }) : null; }, setItem: function () { }, removeItem: function () { } };
  var st = UI.normalize(profileState([sess('2025-03-03', [['banca', [[60, 8]]]])]));
  var out = UI.backupJson(st), o = JSON.parse(out);
  eq(reads.length, 0, 'no lee localStorage'); eq(out.indexOf(TOKEN), -1, 'sin token'); eq(out.indexOf('"token"'), -1);
  eq(o.meta.sessions, 1); ok(typeof o.meta.savedAt === 'string'); eq(o.sessions.length, 1);
  eq(/localStorage|rangofit:gist|GKEY/.test(UI.backupJson.toString()), false, 'la funcion no referencia el almacenamiento');
  eq(UI.normalize(o).sessions.length, 1, 'se puede restaurar con normalize'); delete ctx.localStorage;
});

/* ---- resumen ---- */
console.log('\n' + (results.length) + ' pruebas correctas, ' + failed + ' fallidas');
process.exit(failed ? 1 : 0);
