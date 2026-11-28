// Calcula todas las métricas de la auditoría a partir de raw.json (de recolectar.mjs).
// Solo lee. Deja <dir>/metricas.json (con las gráficas SVG listas) e imprime un resumen.
//
// Uso:
//   node <skill>/scripts/analizar.mjs --dir data/auditorias/asuncion [opciones]
//
// Opciones (todas opcionales; los valores por defecto son los de Capilea):
//   --hoy 2026-11-27           fecha de corte (por defecto, hoy en la zona de la clínica)
//   --mes 2026-11              mes de foco para leads, ventas y gráfica mensual (por defecto, el de --hoy)
//   --tz America/Asuncion      zona horaria (por defecto, la de la subcuenta)
//   --eval "CONSULT|VALORA|EVALUA"   calendarios que son evaluación / primera cita
//   --excluir "CONTROL|CIRUG"        calendarios que no cuentan como tratamiento para el abandono
//   --r48 "Le recordamos su cita"    texto del recordatorio de 48 h
//   --rhoy "día de hoy"              texto del mensaje del día de la cita
//   --reserva "reservada"            texto de la confirmación al agendar
//   --noshow "no pudo asistir"       texto del mensaje a quien no llegó
//   --abandono-dias 35               días sin venir para contar abandono
//   --telefonos                      trae el teléfono de cada paciente del abandono (usa GHL_<SEDE>_TOKEN)
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const args = {}; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; args[k] = v; }
const DIR = args.dir; if (!DIR) { console.error('Falta --dir'); process.exit(1); }
const raw = JSON.parse(fs.readFileSync(path.join(DIR, 'raw.json'), 'utf8'));
const { evs, msgs, opps, pipes } = raw;
const TZ = args.tz || raw.zonaHoraria || 'America/Asuncion';
const RX = (s, d) => new RegExp(s || d, 'i');
const EVAL = RX(args.eval, 'CONSULT|VALORA|EVALUA');
const EXCL = RX(args.excluir, 'CONTROL|CIRUG');
const T48 = RX(args.r48, 'Le recordamos su cita');
const THOY = RX(args.rhoy, 'día de hoy');
const TRES = RX(args.reserva, 'reservada');
const TNS = RX(args.noshow, 'no pudo asistir');
const ABD = +(args['abandono-dias'] || 35);

// ---- Fechas en la zona de la clínica ----
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const L = (ms) => { const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
const lday = (iso) => L(Date.parse(iso)).slice(0, 10);
const lhour = (iso) => +L(Date.parse(iso)).slice(11, 13);
const HOY = args.hoy || L(Date.now()).slice(0, 10);
const NOW = args.hoy ? Date.parse(args.hoy + 'T23:59:00Z') : Date.now();
const MES = args.mes || HOY.slice(0, 7);
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const wday = (ymd) => new Date(ymd + 'T12:00:00Z').getUTCDay();
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['', 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const cuenta = (a, f) => a.reduce((o, x) => { const k = f(x); o[k] = (o[k] || 0) + 1; return o; }, {});
const nombre = (t) => (t || '').replace(/\s*-\s*[^-]*$/, '').trim() || t;
const quien = (s) => (['contactdetails_page', 'calendar_page', 'mobile_app', 'smartlist_page'].includes(s) ? 'Equipo' : s === 'conversations_ai' ? 'Asistente digital' : s === 'third_party' ? 'Integración' : s === 'booking_widget' || s === 'widget' ? 'Página (calendario)' : s || 'Otro');
const fechaEnTexto = (ymd) => new RegExp(`[^0-9]${+ymd.slice(8)} de ${MESES[+ymd.slice(5, 7)]}`, 'i');

const byC = {}; for (const m of msgs) (byC[m.c] ??= []).push(m); for (const k in byC) byC[k].sort((a, b) => a.t.localeCompare(b.t));
const evC = {}; for (const e of evs) (evC[e.contactId] ??= []).push(e);
const isEval = (e) => EVAL.test(e.cal);
const resultado = (e) => (e.status === 'showed' ? 'asistió' : e.status === 'noshow' ? 'no llegó' : e.status === 'cancelled' ? 'canceló' : 'sin marcar');

// ---- 1. Evaluaciones pasadas ----
const evalRows = evs.filter((e) => isEval(e) && Date.parse(e.start) < NOW && lday(e.start) >= raw.desde).map((e) => {
  const d = lday(e.start), dias = Math.round((Date.parse(d) - Date.parse(lday(e.added))) / 864e5);
  const ms = byC[e.contactId] || [];
  const r48 = ms.some((m) => m.src === 'workflow' && T48.test(m.b) && fechaEnTexto(d).test(m.b));
  const rhoy = ms.some((m) => m.src === 'workflow' && THOY.test(m.b) && fechaEnTexto(d).test(m.b));
  const luego = (evC[e.contactId] || []).filter((o) => o.id !== e.id && Date.parse(o.added) > Date.parse(e.start) - 864e5 && o.start > e.start);
  return { id: e.id, c: e.contactId, start: e.start, mes: d.slice(0, 7), dias, espera: (Date.parse(e.start) - Date.parse(e.added)) / 864e5, hora: lhour(e.start), dia: DIAS[wday(d)], cal: e.cal, quien: quien(e.src), r: resultado(e), r48, rhoy, reagendo: luego.length > 0, reagendoAsistio: luego.some((o) => o.status === 'showed'), added: e.added };
});
function tabla(f, orden) {
  const g = {}; for (const r of evalRows) (g[f(r)] ??= []).push(r);
  return (orden || Object.keys(g).sort()).filter((k) => g[k]).map((k) => { const a = g[k]; const c = (x) => a.filter((r) => r.r === x).length; return { grupo: k, citas: a.length, asistio: pct(c('asistió'), a.length), noLlego: pct(c('no llegó'), a.length), cancelo: pct(c('canceló'), a.length), sinMarcar: pct(c('sin marcar'), a.length), esperaMediana: +med(a.map((r) => r.espera)).toFixed(1) }; });
}
const bucket = (r) => (r.dias <= 0 ? 'Mismo día' : r.dias <= 2 ? '1 a 2 días' : r.dias <= 4 ? '3 a 4 días' : r.dias <= 7 ? '5 a 7 días' : r.dias <= 14 ? '8 a 14 días' : '15 días o más');
const perdidas = evalRows.filter((r) => r.r === 'no llegó' || r.r === 'canceló');
const noLlego = evalRows.filter((r) => r.r === 'no llegó');
const segNoShow = noLlego.map((r) => { const st = Date.parse(r.start); const m = (byC[r.c] || []).find((x) => TNS.test(x.b) && Date.parse(x.t) > st - 2 * 36e5 && Date.parse(x.t) < st + 5 * 864e5); return m ? { src: m.src, h: (Date.parse(m.t) - st) / 36e5, r } : null; }).filter(Boolean);
const evaluaciones = {
  total: evalRows.length, pacientes: new Set(evalRows.map((r) => r.c)).size,
  porMes: tabla((r) => r.mes), porEspera: tabla(bucket, ['Mismo día', '1 a 2 días', '3 a 4 días', '5 a 7 días', '8 a 14 días', '15 días o más']),
  porHora: tabla((r) => (r.hora < 10 ? '08-09' : r.hora < 12 ? '10-11' : r.hora < 14 ? '12-13' : r.hora < 16 ? '14-15' : r.hora < 18 ? '16-17' : '18+')),
  porDia: tabla((r) => r.dia, ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']), porCalendario: tabla((r) => r.cal), porQuien: tabla((r) => r.quien),
  recordatorios: Object.entries(cuenta(evalRows, (r) => r.mes)).map(([m]) => { const a = evalRows.filter((r) => r.mes === m); const el = a.filter((r) => r.dias > 2); return { mes: m, conAlguno: pct(a.filter((r) => r.r48 || r.rhoy).length, a.length), aviso48Elegibles: pct(el.filter((r) => r.r48).length, el.length), mensajeDia: pct(a.filter((r) => r.rhoy).length, a.length), marcadas: pct(a.filter((r) => r.r === 'asistió' || r.r === 'no llegó').length, a.filter((r) => r.r !== 'canceló').length) }; }),
  perdidas: perdidas.length, perdidasReagendaron: perdidas.filter((r) => r.reagendo).length, perdidasReagendaronYAsistieron: perdidas.filter((r) => r.reagendoAsistio).length,
  noLlego: noLlego.length, noLlegoConSeguimiento: segNoShow.length, seguimientoPorOrigen: cuenta(segNoShow, (x) => x.src), seguimientoHorasMediana: +med(segNoShow.map((x) => x.h)).toFixed(1), seguimientoReagendaron: segNoShow.filter((x) => x.r.reagendo).length,
};

// ---- 2. Motivos de no llegar o cancelar ----
const cat = (t) => /trabaj|reuni[oó]n|oficina|laburo|clase|examen|facu|retraso/i.test(t) ? 'Trabajo, estudio o un retraso' : /viaj|fuera de la ciudad|interior|no estoy en/i.test(t) ? 'Viaje o fuera de la ciudad' : /enferm|salud|fiebre|m[eé]dic|hij[oa]|familia|duelo|falleci|internad|accident|hospital|cirug/i.test(t) ? 'Salud o familia' : /precio|cost|plata|dinero|caro|pagar|cobr|cu[aá]nto/i.test(t) ? 'Precio o forma de pago' : /lluvia|llueve|tormenta/i.test(t) ? 'Lluvia' : /olvid/i.test(t) ? 'Se olvidó' : /re-?agend|cambiar|otro d[ií]a|otra fecha|postergar|mover|cancel/i.test(t) ? 'Pidió reagendar o cancelar sin motivo' : null;
const motivos = {}; const ejemplos = {}; let escribieron = 0;
for (const r of perdidas) {
  const st = Date.parse(r.start), ad = Date.parse(r.added);
  const inb = (byC[r.c] || []).filter((m) => m.dir === 'inbound' && Date.parse(m.t) > ad + 6e4 && Date.parse(m.t) < st + 4 * 864e5).map((m) => m.b.replace(/\s+/g, ' '));
  if (inb.length) escribieron++;
  const conf = inb.some((b) => /S[IÍ],? ASISTIR[EÉ]|confirmo/i.test(b));
  const k = (inb.length && cat(inb.join(' | '))) || (inb.length ? (conf ? 'Confirmó el recordatorio y no llegó' : 'Escribió pero no dio motivo') : 'No escribió nada');
  motivos[k] = (motivos[k] || 0) + 1; (ejemplos[k] ??= []).push(inb.filter((b) => b.length > 15 && !/ASISTIR|RE-AGENDAR/i.test(b)).slice(-2).join(' / ').slice(0, 160));
}
for (const k in ejemplos) ejemplos[k] = ejemplos[k].filter(Boolean).slice(0, 4);

// ---- 3. Asistencia semanal (últimas 6 semanas, lunes a sábado) ----
const lunes = (ymd) => addDays(ymd, -((wday(ymd) + 6) % 7));
const semanal = [];
for (let i = 5; i >= 0; i--) {
  const a = addDays(lunes(HOY), -7 * i), b = addDays(a, 6);
  const w = evs.filter((e) => { const d = lday(e.start); return d >= a && d <= b && Date.parse(e.start) < NOW; });
  const fila = (x) => { const s = x.filter((e) => e.status === 'showed').length, n = x.filter((e) => e.status === 'noshow').length; return { citas: x.length, asistio: s, noLlego: n, cancelo: x.filter((e) => e.status === 'cancelled').length, sinMarcar: x.filter((e) => !['showed', 'noshow', 'cancelled'].includes(e.status)).length, pctAsistencia: pct(s, s + n) }; };
  semanal.push({ desde: a, hasta: addDays(a, 5), todas: fila(w), evaluaciones: fila(w.filter(isEval)), tratamientos: fila(w.filter((e) => !isEval(e))) });
}

// ---- 4. Agenda y gráficas ----
const activas = evs.filter((e) => e.status !== 'cancelled');
const porDia = (d) => { const a = activas.filter((e) => lday(e.start) === d); return { n: a.filter(isEval).length, x: a.filter((e) => !isEval(e)).length }; };
function grafica(desde, hasta, hoyMarca, label) {
  const dias = []; for (let d = desde; d <= hasta; d = addDays(d, 1)) dias.push({ d, ...porDia(d), wd: wday(d) });
  const W = 860, H = 300, x0 = 34, x1 = W - 8, y0 = 244, yTop = 24;
  const max = Math.max(10, Math.ceil(Math.max(...dias.map((d) => d.n + d.x)) / 10) * 10); const sc = (v) => ((y0 - yTop) * v) / max;
  const step = (x1 - x0) / dias.length, bw = Math.min(22, step * 0.72);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${label}">`;
  for (let v = 0; v <= max; v += max / 5) { const y = (y0 - sc(v)).toFixed(1); s += `<line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-width="1"/><text x="${x0 - 6}" y="${+y + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${v}</text>`; }
  if (hoyMarca) { const i = dias.findIndex((d) => d.d >= hoyMarca); if (i >= 0) { const xx = (x0 + i * step).toFixed(1); s += `<rect x="${xx}" y="18" width="${(x1 - xx).toFixed(1)}" height="${y0 - 18}" fill="var(--track)" opacity=".45"/><text x="${+xx + 6}" y="32" font-size="11" fill="var(--muted)">Desde hoy: citas ya agendadas</text>`; } }
  dias.forEach((d, i) => {
    const cx = x0 + i * step + step / 2, bx = (cx - bw / 2).toFixed(1); let y = y0;
    if (d.x) { const h = sc(d.x); y -= h; s += `<rect x="${bx}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="var(--exist)"/>`; }
    if (d.n) { const h = sc(d.n); y -= h; s += `<rect x="${bx}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="var(--nuevo)"/>`; }
    if (d.n + d.x) s += `<text x="${cx.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--ink)">${d.n + d.x}</text>`;
    s += `<text x="${cx.toFixed(1)}" y="${y0 + 14}" text-anchor="middle" font-size="9.5" fill="${d.wd === 0 ? 'var(--muted)' : 'var(--ink)'}">${+d.d.slice(8)}</text><text x="${cx.toFixed(1)}" y="${y0 + 27}" text-anchor="middle" font-size="8.5" fill="var(--muted)">${DIAS[d.wd].slice(0, 2)}</text>`;
    if (i === 0 || d.d.endsWith('-01')) s += `<text x="${cx.toFixed(1)}" y="${y0 + 41}" text-anchor="middle" font-size="9" fill="var(--muted)">${MESES[+d.d.slice(5, 7)].slice(0, 3)}</text>`;
  });
  return s + '</svg>';
}
const finMes = addDays(addDays(MES + '-01', 32).slice(0, 7) + '-01', -1);
const agDesde = addDays(HOY, -12), agHasta = addDays(HOY, 18);
const semanasAgenda = []; for (let a = lunes(agDesde); a <= agHasta; a = addDays(a, 7)) { const b = addDays(a, 6); const s = activas.filter((e) => { const d = lday(e.start); return d >= a && d <= b; }); semanasAgenda.push({ desde: a, hasta: b, evaluaciones: s.filter(isEval).length, tratamientos: s.filter((e) => !isEval(e)).length }); }
const enMes = activas.filter((e) => lday(e.start).slice(0, 7) === MES);
const futurasEval = activas.filter((e) => isEval(e) && Date.parse(e.start) > NOW).map((e) => lday(e.start)).sort();
const agenda = {
  mes: { activas: enMes.length, evaluaciones: enMes.filter(isEval).length, asistio: enMes.filter((e) => e.status === 'showed').length, canceladas: evs.filter((e) => e.status === 'cancelled' && lday(e.start).slice(0, 7) === MES).length, porQuien: cuenta(enMes, (e) => quien(e.src)) },
  semanas: semanasAgenda, ultimaEvaluacionAgendada: futurasEval.pop() || null,
  graficaMes: grafica(MES + '-01', finMes, HOY <= finMes ? addDays(HOY, 1) : null, `Citas activas por día en ${MESES[+MES.slice(5)]}`),
  graficaAgenda: grafica(agDesde, agHasta, addDays(HOY, 1), 'Citas activas por día, antes y después de hoy'),
};

// ---- 5. Leads nuevos del mes ----
const leads = [];
for (const c in byC) {
  const ms = byC[c]; const f = ms.find((m) => m.dir === 'inbound'); if (!f) continue;
  const fd = lday(f.t); if (fd.slice(0, 7) !== MES || Date.parse(f.t) > NOW) continue;
  if ((evC[c] || []).some((e) => Date.parse(e.added) < Date.parse(f.t) - 36e5)) continue;
  const t0 = Date.parse(f.t), b = f.b;
  const promo = ms.some((m) => m.src === 'bulk_actions' && Date.parse(m.t) < t0 && Date.parse(m.t) > t0 - 7 * 864e5);
  const canal = promo ? 'Respuesta a envío masivo' : f.type === 'TYPE_INSTAGRAM' ? 'Instagram DM' : f.type === 'TYPE_FACEBOOK' ? 'Facebook DM' : /wamo\/status/.test(b) ? 'Anuncio en estados de WhatsApp' : /Headline/.test(b) ? 'Anuncio de Meta a WhatsApp' : /sitio web|p[aá]gina web|vengo de la web|desde la web|website/i.test(b) ? 'Página web' : 'WhatsApp directo';
  const outs = ms.filter((m) => m.dir === 'outbound' && m.src !== 'bulk_actions' && Date.parse(m.t) >= t0);
  const o1 = outs[0]; const despues = o1 ? ms.filter((m) => m.dir === 'inbound' && Date.parse(m.t) > Date.parse(o1.t)) : [];
  const in2 = despues[0];
  const horarios = !!in2 && outs.filter((m) => Date.parse(m.t) > Date.parse(in2.t)).some((m) => /horario|disponib|\b\d{1,2}(:\d{2})?\s?(hs|h\b)|ma[ñn]ana a las|hoy a las|le agendo|agendamos/i.test(m.b));
  const citas = (evC[c] || []).filter((e) => Date.parse(e.added) >= t0 - 36e5);
  const asistio = citas.some((e) => e.status === 'showed');
  const precio = /precio|cost|cu[aá]nto|valor|sale la/i.test(ms.filter((m) => m.dir === 'inbound').map((m) => m.b).join(' '));
  leads.push({ canal, semana: Math.min(4, Math.floor((+fd.slice(8) - 1) / 7) + 1), resp: o1 ? (Date.parse(o1.t) - t0) / 6e4 : null, humana: o1 ? !!o1.u : null, contesto: despues.length > 0, horarios, agendo: citas.length > 0, asistio, proxima: !asistio && citas.some((e) => e.status !== 'cancelled' && Date.parse(e.start) > NOW), noLlego: !asistio && citas.some((e) => e.status === 'noshow'), cancelo: citas.length > 0 && citas.every((e) => e.status === 'cancelled'), precio, primer: b.replace(/\s+/g, ' ').slice(0, 80) });
}
const embudo = (a) => ({ personas: a.length, respuesta: a.filter((l) => l.resp !== null).length, contestaron: a.filter((l) => l.contesto).length, horarios: a.filter((l) => l.horarios).length, agendaron: a.filter((l) => l.agendo).length, asistieron: a.filter((l) => l.asistio).length, proximas: a.filter((l) => l.proxima).length, noLlegaron: a.filter((l) => l.noLlego).length, cancelaron: a.filter((l) => l.cancelo).length });
const reales = leads.filter((l) => l.canal !== 'Respuesta a envío masivo');
const rt = reales.filter((l) => l.resp !== null).map((l) => l.resp);
const noAg = reales.filter((l) => !l.agendo);
const leadsRes = {
  total: embudo(reales), envioMasivo: embudo(leads.filter((l) => l.canal === 'Respuesta a envío masivo')),
  porCanal: Object.fromEntries([...new Set(reales.map((l) => l.canal))].map((k) => [k, embudo(reales.filter((l) => l.canal === k))])),
  porSemana: [1, 2, 3, 4, 5].map((w) => { const a = reales.filter((l) => l.semana === w); return { semana: w, personas: a.length, contestaron: pct(a.filter((l) => l.contesto).length, a.length), agendaron: pct(a.filter((l) => l.agendo).length, a.length) }; }).filter((x) => x.personas),
  respuestaMinutosMediana: +med(rt).toFixed(1), respuestaMenos5min: pct(rt.filter((x) => x < 5).length, rt.length), respuestaMenos1h: pct(rt.filter((x) => x < 60).length, rt.length), primeraRespuestaHumana: pct(reales.filter((l) => l.humana).length, rt.length),
  preguntaronPrecio: reales.filter((l) => l.precio).length, preguntaronPrecioYAgendaron: reales.filter((l) => l.precio && l.agendo).length,
  dondeSeQuedan: cuenta(noAg, (l) => (l.resp === null ? 'Nunca recibieron respuesta' : !l.contesto ? 'No contestaron la primera respuesta' : l.horarios ? 'Recibieron horarios y no eligieron' : l.precio ? 'Preguntaron el precio y no siguieron' : 'Dejaron de responder a mitad de la conversación')),
  primerosMensajesFrecuentes: Object.entries(cuenta(reales.filter((l) => l.canal === 'WhatsApp directo'), (l) => l.primer.slice(0, 50))).sort((a, b) => b[1] - a[1]).slice(0, 8),
};

// ---- 6. Ventas ----
const stg = Object.fromEntries(pipes.flatMap((p) => p.stages.map((s) => [s.id, `${p.name} / ${s.name}`])));
const ganadas = opps.filter((o) => o.status === 'won');
const ventas = { porMes: cuenta(ganadas.filter((o) => o.lsc), (o) => o.lsc.slice(0, 7)), mes: ganadas.filter((o) => (o.lsc || '').slice(0, 7) === MES).length, mesConMonto: ganadas.filter((o) => (o.lsc || '').slice(0, 7) === MES && o.val > 0).length, mesMonto: ganadas.filter((o) => (o.lsc || '').slice(0, 7) === MES).reduce((s, o) => s + o.val, 0), mesPorEtapa: cuenta(ganadas.filter((o) => (o.lsc || '').slice(0, 7) === MES), (o) => stg[o.stage] || o.stage), abiertasPorEtapa: cuenta(opps.filter((o) => o.status === 'open'), (o) => stg[o.stage] || o.stage), totalOportunidades: opps.length, conMonto: opps.filter((o) => o.val > 0).length };

// ---- 7. Abandono de tratamiento ----
const esTrat = (e) => !isEval(e) && !EXCL.test(e.cal);
const abandono = [];
let iniciaron = 0;
for (const c in evC) {
  const a = evC[c].sort((x, y) => x.start.localeCompare(y.start)); const tr = a.filter(esTrat); const vino = tr.filter((e) => e.status === 'showed');
  if (!vino.length) continue; iniciaron++;
  if (a.some((e) => e.status !== 'cancelled' && Date.parse(e.start) > NOW)) continue;
  if (a.some((e) => Date.parse(e.start) <= NOW && NOW - Date.parse(e.start) < 7 * 864e5)) continue;
  const pasadas = tr.filter((e) => Date.parse(e.start) <= NOW); const ult = pasadas[pasadas.length - 1]; const uv = vino[vino.length - 1];
  const diasSin = Math.round((NOW - Date.parse(uv.start)) / 864e5); const fallo = ult.status !== 'showed';
  if (!(diasSin > ABD || (fallo && NOW - Date.parse(ult.start) > 7 * 864e5))) continue;
  const post = (byC[c] || []).filter((m) => Date.parse(m.t) > Date.parse(ult.start));
  const ultIn = (byC[c] || []).filter((m) => m.dir === 'inbound').map((m) => m.t).sort().pop();
  abandono.push({ c, paciente: nombre(uv.title), tratamiento: ult.cal, sesiones: vino.length, primera: lday(vino[0].start), ultimaSesion: lday(uv.start), ultimaCita: lday(ult.start), comoTermino: ult.status === 'showed' ? 'Asistió y no volvió' : ult.status === 'noshow' ? 'No llegó' : 'Canceló', diasSinVenir: diasSin, seguimiento: post.some((m) => m.dir === 'inbound') ? 'Respondió' : post.some((m) => m.dir === 'outbound' && m.src !== 'bulk_actions') ? 'Se le escribió, sin respuesta' : 'Sin mensajes', ultimoMensaje: ultIn ? lday(ultIn) : '', telefono: '' });
}
if (args.telefonos) {
  const SEDE = raw.sede; const tok = process.env[`GHL_${SEDE}_TOKEN`] || (fs.existsSync('.env') && (fs.readFileSync('.env', 'utf8').match(new RegExp(`^GHL_${SEDE}_TOKEN=(.*)$`, 'm')) || [])[1]);
  for (const x of abandono) { for (let i = 0; i < 5; i++) { const r = await fetch(`https://services.leadconnectorhq.com/contacts/${x.c}`, { headers: { Authorization: `Bearer ${tok}`, Version: '2021-07-28' } }); if (r.status === 429) { await new Promise((s) => setTimeout(s, 1500)); continue; } const ct = (await r.json()).contact || {}; x.telefono = ct.phone || ''; x.paciente = [ct.firstName, ct.lastName].filter(Boolean).join(' ') || x.paciente; break; } }
}
const abandonoRes = { iniciaron, total: abandono.length, comoTermino: cuenta(abandono, (x) => x.comoTermino), unaSesion: abandono.filter((x) => x.sesiones === 1).length, porTratamiento: cuenta(abandono, (x) => x.tratamiento), diasSinVenir: cuenta(abandono, (x) => (x.diasSinVenir <= 45 ? '36-45' : x.diasSinVenir <= 60 ? '46-60' : x.diasSinVenir <= 75 ? '61-75' : 'más de 75')), seguimiento: cuenta(abandono, (x) => x.seguimiento), escribieronUltimas2Semanas: abandono.filter((x) => x.ultimoMensaje >= addDays(HOY, -14)).length, lista: abandono.sort((a, b) => b.diasSinVenir - a.diasSinVenir) };

// ---- 8. Plantillas de mensajes automáticos (para ajustar --r48, --rhoy, etc.) ----
const plantillas = Object.entries(cuenta(msgs.filter((m) => m.src === 'workflow'), (m) => m.b.replace(/\s+/g, ' ').replace(/(Hola|Buen día|Buenos días|Buenas tardes|Le confirmo) [^ ,]+/g, '$1 X').replace(/\d+ de \w+ de \d{4}/g, 'FECHA').replace(/\d{1,2}:\d{2}/g, 'HH').slice(0, 90))).sort((a, b) => b[1] - a[1]).slice(0, 12);
const fallasWa = (() => { const o = msgs.filter((m) => m.dir === 'outbound' && m.type === 'TYPE_WHATSAPP' && m.src !== 'bulk_actions' && lday(m.t).slice(0, 7) === MES); return pct(o.filter((m) => m.st === 'failed').length * 10, o.length) / 10; })();

const salida = { clinica: raw.clinica, sede: raw.sede, zona: TZ, hoy: HOY, mes: MES, desde: raw.desde, descargado: raw.descargado, config: { eval: EVAL.source, excluir: EXCL.source, r48: T48.source, rhoy: THOY.source }, evaluaciones, motivos, ejemplosMotivos: ejemplos, perdidasQueEscribieron: escribieron, semanal, agenda, leads: leadsRes, ventas, abandono: abandonoRes, plantillas, fallasWhatsAppPct: fallasWa };
fs.writeFileSync(path.join(DIR, 'metricas.json'), JSON.stringify(salida, null, 1));

// ---- Resumen en pantalla ----
const show = (t, o) => console.log(`\n## ${t}\n` + (typeof o === 'string' ? o : JSON.stringify(o, null, 0)));
console.log(`# ${raw.clinica} · hoy ${HOY} · mes ${MES} · zona ${TZ}`);
show('Calendarios', cuenta(evs, (e) => `${e.cal}${isEval(e) ? ' [EVAL]' : EXCL.test(e.cal) ? ' [excluido]' : ''}`));
show('Plantillas automáticas más enviadas (revisá que --r48/--rhoy coincidan)', plantillas.map(([k, v]) => `${v} · ${k}`).join('\n'));
show(`Evaluaciones: ${evaluaciones.total} citas de ${evaluaciones.pacientes} pacientes`, '');
for (const k of ['porMes', 'porEspera', 'porHora', 'porDia', 'porCalendario', 'porQuien']) show(k, evaluaciones[k].map((r) => `${r.grupo.padEnd(16)} n ${String(r.citas).padStart(3)} | asistió ${r.asistio}% | no llegó ${r.noLlego}% | canceló ${r.cancelo}% | espera ${r.esperaMediana} d`).join('\n'));
show('Recordatorios', evaluaciones.recordatorios);
show('Perdidas y seguimiento', { perdidas: evaluaciones.perdidas, reagendaron: evaluaciones.perdidasReagendaron, noLlego: evaluaciones.noLlego, conSeguimiento: evaluaciones.noLlegoConSeguimiento, origen: evaluaciones.seguimientoPorOrigen });
show(`Motivos (${perdidas.length}, escribieron ${escribieron})`, motivos);
show('Semanal', semanal.map((s) => `${s.desde}..${s.hasta} citas ${s.todas.citas} asist ${s.todas.pctAsistencia}% | eval ${s.evaluaciones.pctAsistencia}% | trat ${s.tratamientos.pctAsistencia}% | sin marcar ${s.todas.sinMarcar}`).join('\n'));
show('Agenda', { mes: agenda.mes, semanas: agenda.semanas, ultimaEvaluacion: agenda.ultimaEvaluacionAgendada });
show('Leads del mes', { total: leadsRes.total, envioMasivo: leadsRes.envioMasivo.personas, respuestaMediana: leadsRes.respuestaMinutosMediana, dondeSeQuedan: leadsRes.dondeSeQuedan });
show('Leads por canal', Object.entries(leadsRes.porCanal).map(([k, v]) => `${k.padEnd(32)} ${v.personas} | contestaron ${v.contestaron} | agendaron ${v.agendaron} | asistieron ${v.asistieron}`).join('\n'));
show('Primeros mensajes frecuentes en "WhatsApp directo" (si alguno es un mensaje prellenado de la página, ajustá el canal)', leadsRes.primerosMensajesFrecuentes);
show('Ventas', { mes: ventas.mes, conMonto: ventas.mesConMonto, monto: ventas.mesMonto, porMes: ventas.porMes });
show(`Abandono: ${abandonoRes.total} de ${iniciaron}`, { comoTermino: abandonoRes.comoTermino, unaSesion: abandonoRes.unaSesion, dias: abandonoRes.diasSinVenir, seguimiento: abandonoRes.seguimiento });
console.log(`\nListo: ${path.join(DIR, 'metricas.json')}`);
