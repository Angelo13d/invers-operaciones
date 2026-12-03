// Revisa los recordatorios de citas de Capilea Asunción (GHL) y deja un resumen en texto.
//
// Uso:
//   node scripts/ghl/revisar-recordatorios.mjs                 -> revisión diaria (hoy, mañana y pasado mañana)
//   node scripts/ghl/revisar-recordatorios.mjs 2026-11-30      -> solo el aviso de 48 h de las citas de ese día
//
// Solo lee datos: no envía mensajes ni cambia nada en GHL.
// Variables en .env: CAPILEA_ASUNCION_GHL_TOKEN y CAPILEA_ASUNCION_LOCATION_ID.
import '../lib/env.mjs';

const TOKEN = process.env.CAPILEA_ASUNCION_GHL_TOKEN;
const LOC = process.env.CAPILEA_ASUNCION_LOCATION_ID;
if (!TOKEN || !LOC) {
  console.error('Faltan CAPILEA_ASUNCION_GHL_TOKEN y CAPILEA_ASUNCION_LOCATION_ID en el .env');
  process.exit(1);
}
const TZ_H = -3; // Asunción
const BASE = 'https://services.leadconnectorhq.com';
// Edición del workflow principal: las citas guardadas antes de esta fecha no entraron a la rama del aviso de 48 h.
const CORTE_WORKFLOW = Date.parse('2026-11-02T17:59:16Z');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(p, version = '2021-04-15') {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(BASE + p, { headers: { Authorization: `Bearer ${TOKEN}`, Version: version, Accept: 'application/json' } });
    if (r.status === 429 || r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`GHL ${r.status} ${p}: ${d?.message || ''}`);
    return d;
  }
  throw new Error('GHL sin respuesta: ' + p);
}

const local = (ms) => new Date(ms + TZ_H * 36e5).toISOString();
const hoy = local(Date.now()).slice(0, 10);
const masDias = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const inicioDia = (ymd) => Date.parse(`${ymd}T00:00:00Z`) - TZ_H * 36e5;
const MESES = ['', 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const hhmm = (ms) => local(ms).slice(11, 16);
const nombre = (t) => (t || '').replace(/\s*-\s*[^-]*$/, '').trim() || t;

const cals = (await get(`/calendars/?locationId=${LOC}`)).calendars || [];
async function citasDel(ymd) {
  const out = [];
  for (const c of cals) {
    const d = await get(`/calendars/events?locationId=${LOC}&calendarId=${c.id}&startTime=${inicioDia(ymd)}&endTime=${inicioDia(ymd) + 864e5 - 1}`);
    for (const e of d.events || []) if (local(Date.parse(e.startTime)).slice(0, 10) === ymd) out.push({ ...e, cal: c.name });
  }
  return out.sort((a, b) => a.startTime.localeCompare(b.startTime));
}
async function mensajes(contactId) {
  const conv = (await get(`/conversations/search?locationId=${LOC}&contactId=${contactId}`)).conversations || [];
  const ms = [];
  for (const cv of conv) {
    const d = await get(`/conversations/${cv.id}/messages?limit=80`);
    ms.push(...(d.messages?.messages || []));
  }
  return ms;
}
const textoFecha = (ymd) => new RegExp(`[^0-9]${+ymd.slice(8)} de ${MESES[+ymd.slice(5, 7)]}`);

// Aviso de 48 h de las citas de un día.
async function revisar48(ymd) {
  const citas = (await citasDel(ymd)).filter((e) => e.appointmentStatus !== 'cancelled');
  const filas = [];
  for (const e of citas) {
    const inicio = Date.parse(e.startTime);
    const momento48 = inicio - 48 * 36e5;
    const diasCal = Math.round((Date.parse(ymd) - Date.parse(local(Date.parse(e.dateAdded)).slice(0, 10))) / 864e5);
    const ms = await mensajes(e.contactId);
    const av = ms.filter((m) => /Le recordamos su cita/.test(m.body || '') && textoFecha(ymd).test(m.body || ''));
    let estado, nota = '';
    if (/CIRUG/i.test(e.cal)) {
      estado = 'No aplica';
      nota = 'cirugía: el equipo envía el recordatorio a mano';
    } else if (av.length) {
      const ok = av.find((m) => m.status !== 'failed');
      estado = ok ? 'Recibió' : 'Falló el envío';
      nota = `${ok ? 'enviado' : 'rechazado por WhatsApp'} el ${local(Date.parse((ok || av[0]).dateAdded)).slice(5, 16).replace('T', ' ')}`;
    } else if (diasCal <= 2) {
      estado = 'No aplica';
      nota = 'agendó con 2 días o menos (ya recibió la confirmación al agendar)';
    } else if (momento48 > Date.now()) {
      estado = 'Pendiente';
      nota = `le toca ${local(momento48).slice(5, 16).replace('T', ' ')}`;
    } else {
      estado = 'Falta';
      const motivos = [];
      if (/CONTROLES/i.test(e.cal)) motivos.push(`calendario ${e.cal}`);
      if (Date.parse(e.dateUpdated) < CORTE_WORKFLOW) motivos.push('cita guardada antes del 2/11');
      if (e.appointmentStatus !== 'confirmed') motivos.push(`estado "${e.appointmentStatus}"`);
      nota = motivos.join(', ') || 'motivo por revisar en el historial del workflow';
    }
    filas.push({ hora: hhmm(inicio), paciente: nombre(e.title), cal: e.cal, estado, nota });
  }
  return filas;
}

// Mensaje de las 07:00 de las citas de hoy.
async function revisarHoy(ymd) {
  const citas = (await citasDel(ymd)).filter((e) => e.appointmentStatus !== 'cancelled');
  const filas = [];
  for (const e of citas) {
    if (/CIRUG/i.test(e.cal)) continue; // cirugías: recordatorio manual del equipo
    const agendada = Date.parse(e.dateAdded);
    if (agendada > inicioDia(ymd) + 7 * 36e5) continue; // agendada hoy después de las 07:00
    const ms = await mensajes(e.contactId);
    const m = ms.find((x) => /día de hoy/.test(x.body || '') && textoFecha(ymd).test(x.body || ''));
    filas.push({ hora: hhmm(Date.parse(e.startTime)), paciente: nombre(e.title), cal: e.cal, estado: m ? (m.status === 'failed' ? 'Falló el envío' : 'Recibió') : 'Falta', nota: '' });
  }
  return filas;
}

function bloque(titulo, filas) {
  const cuenta = filas.reduce((o, f) => ((o[f.estado] = (o[f.estado] || 0) + 1), o), {});
  const lineas = [`## ${titulo}`, `${filas.length} citas activas · ` + Object.entries(cuenta).map(([k, v]) => `${k}: ${v}`).join(' · ')];
  const prob = filas.filter((f) => ['Falta', 'Falló el envío', 'Pendiente'].includes(f.estado));
  for (const f of prob) lineas.push(`- ${f.estado.toUpperCase()} · ${f.hora} · ${f.paciente} (${f.cal}) — ${f.nota}`);
  if (!prob.length) lineas.push('- Todo en orden.');
  return lineas.join('\n');
}

const fechaArg = process.argv[2];
const salida = [`# Revisión de recordatorios · Capilea Asunción · ${local(Date.now()).slice(0, 16).replace('T', ' ')}`];
if (fechaArg) {
  const filas = await revisar48(fechaArg);
  salida.push(bloque(`Aviso de 48 h · citas del ${fechaArg}`, filas));
  salida.push('\nDetalle:\n' + filas.map((f) => `- ${f.hora} · ${f.paciente} (${f.cal}) · ${f.estado}${f.nota ? ' — ' + f.nota : ''}`).join('\n'));
} else {
  salida.push(bloque(`Mensaje de las 07:00 · citas de hoy ${hoy}`, await revisarHoy(hoy)));
  salida.push(bloque(`Aviso de 48 h · citas de mañana ${masDias(hoy, 1)}`, await revisar48(masDias(hoy, 1))));
  salida.push(bloque(`Aviso de 48 h · citas de pasado mañana ${masDias(hoy, 2)}`, await revisar48(masDias(hoy, 2))));
}
console.log(salida.join('\n\n'));
