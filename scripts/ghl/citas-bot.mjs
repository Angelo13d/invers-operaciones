// Lista las citas que agendó el asistente (Conversation AI) de una subcuenta de GHL y qué pasó con cada una.
//
// Uso:
//   node scripts/ghl/citas-bot.mjs                      -> citas que el bot agendó ayer
//   node scripts/ghl/citas-bot.mjs 2026-11-18           -> un día
//   node scripts/ghl/citas-bot.mjs 2026-09-01 2026-11-19 -> un rango (inclusive)
//
// Variables de entorno (en .env): CAPILEA_GHL_TOKEN y CAPILEA_LOCATION_ID.
// Deja un CSV en data/reportes/ (carpeta ignorada por git: tiene datos de pacientes).
import '../lib/env.mjs';
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.CAPILEA_GHL_TOKEN;
const LOC = process.env.CAPILEA_LOCATION_ID;
const TZ_OFFSET_H = -3; // Argentina
if (!TOKEN || !LOC) {
  console.error('Faltan CAPILEA_GHL_TOKEN y CAPILEA_LOCATION_ID en el .env');
  process.exit(1);
}

const BASE = 'https://services.leadconnectorhq.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p, version = '2021-04-15', tries = 0) {
  let res;
  try {
    res = await fetch(BASE + p, { headers: { Authorization: `Bearer ${TOKEN}`, Version: version, Accept: 'application/json' } });
  } catch (e) {
    if (tries > 5) throw e;
    await sleep(2000 * (tries + 1));
    return get(p, version, tries + 1);
  }
  if (res.status === 429 || res.status >= 500) {
    if (tries > 5) throw new Error(`GHL ${res.status} ${p}`);
    await sleep(1500 * (tries + 1));
    return get(p, version, tries + 1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`GHL ${res.status} ${p}: ${data?.message || ''}`);
  return data;
}

// ---- Rango de fechas (día local de Argentina) ----
const localDay = (d) => new Date(d.getTime() + TZ_OFFSET_H * 36e5).toISOString().slice(0, 10);
const dayStart = (ymd) => new Date(`${ymd}T00:00:00.000Z`).getTime() - TZ_OFFSET_H * 36e5;
const [argFrom, argTo] = process.argv.slice(2);
const ayer = localDay(new Date(Date.now() - 864e5));
const desde = argFrom || ayer;
const hasta = argTo || argFrom || ayer;
const T0 = dayStart(desde);
const T1 = dayStart(hasta) + 864e5;

// ---- Reglas para reconocer al bot ----
// Mensaje del bot: WhatsApp saliente, enviado por la app y sin usuario (los de las chicas traen userId).
const isBot = (m) => m.direction === 'outbound' && m.source === 'app' && !m.userId;
const isHuman = (m) => m.direction === 'outbound' && !!m.userId;
// El bot avisa que agendó con frases como "En unos minutos se confirmará su cita".
const CLAIM = /(en unos minutos|en breve)[^.]{0,60}confirm|se confirmar[áa] (su|tu) (cita|turno)|le llegar[áa] la confirmaci[oó]n/i;
const RESCHEDULE = /reprogram|reagend/i;
// El workflow de reserva manda "Su cita está reservada ... *Fecha:* 12 de noviembre de 2026 *Hora:* 19:00".
const RESERVA = /Su cita est[áa] reservada/i;
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
function parseReserva(body) {
  const f = body.match(/Fecha:\*?\s*(\d{1,2}) de (\w+) de (\d{4})/i);
  const h = body.match(/Hora:\*?\s*(\d{1,2}):(\d{2})/i);
  if (!f || !h || !MESES[f[2].toLowerCase()]) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${f[3]}-${pad(MESES[f[2].toLowerCase()])}-${pad(f[1])} ${pad(h[1])}:${h[2]}`;
}

// ---- 1. Mensajes de WhatsApp del rango (más 4 días después, para ver qué pasó) ----
console.log(`Buscando citas del bot del ${desde} al ${hasta}...`);
const msgs = [];
let cursor = null;
const startIso = new Date(T0 - 864e5).toISOString();
const endWindow = T1 + 4 * 864e5;
do {
  const d = await get(`/conversations/messages/export?locationId=${LOC}&limit=500&startDate=${startIso}` + (cursor ? `&cursor=${cursor}` : ''));
  for (const m of d.messages || []) if (m.messageType === 'TYPE_WHATSAPP' && Date.parse(m.dateAdded) <= endWindow) msgs.push(m);
  cursor = d.messages?.length ? d.nextCursor : null;
} while (cursor);
msgs.sort((a, b) => (a.dateAdded < b.dateAdded ? -1 : 1));
const byContact = new Map();
for (const m of msgs) (byContact.get(m.contactId) || byContact.set(m.contactId, []).get(m.contactId)).push(m);

// ---- 2. Citas actuales de todos los calendarios ----
const cals = (await get(`/calendars/?locationId=${LOC}`)).calendars || [];
const events = [];
const evFrom = T0 - 2 * 864e5;
const evTo = T1 + 120 * 864e5;
for (const c of cals) {
  const d = await get(`/calendars/events?locationId=${LOC}&calendarId=${c.id}&startTime=${evFrom}&endTime=${evTo}`);
  for (const e of d.events || []) events.push({ ...e, calendarName: c.name.split('/')[0].trim() });
}
const evByContact = new Map();
for (const e of events) (evByContact.get(e.contactId) || evByContact.set(e.contactId, []).get(e.contactId)).push(e);

// ---- 3. Cada vez que el bot dijo que agendó ----
const rows = [];
for (const [contactId, list] of byContact) {
  let last = 0;
  for (const m of list) {
    const t = Date.parse(m.dateAdded);
    if (t < T0 || t >= T1 || !isBot(m) || !CLAIM.test(m.body || '')) continue;
    if (t - last < 2 * 36e5) continue; // misma conversación de agenda
    last = t;
    const reserva = list.find((x) => x.source === 'workflow' && RESERVA.test(x.body || '') && Math.abs(Date.parse(x.dateAdded) - t) <= 20 * 60e3);
    const evs = evByContact.get(contactId) || [];
    const botEv = evs.find((e) => e.createdBy?.source === 'conversations_ai' && Math.abs(Date.parse(e.dateAdded) - t) <= 30 * 60e3);
    const otra = evs
      .filter((e) => e !== botEv && Date.parse(e.dateAdded) > t - 30 * 60e3 && Date.parse(e.dateAdded) <= t + 4 * 864e5)
      .sort((a, b) => (a.dateAdded < b.dateAdded ? -1 : 1))[0];
    const humanAfter = list.some((x) => isHuman(x) && Date.parse(x.dateAdded) > t && Date.parse(x.dateAdded) <= t + 4 * 864e5);
    let resultado;
    if (RESCHEDULE.test(m.body) && !botEv) resultado = 'Reagendamiento (revisar)';
    else if (botEv) resultado = `Cita del bot activa (${botEv.appointmentStatus})`;
    else if (reserva && otra) resultado = 'Eliminada: el equipo cargó otra cita';
    else if (reserva) resultado = 'Eliminada: sin otra cita';
    else if (otra) resultado = 'No se creó: el equipo cargó la cita';
    else resultado = 'El bot dijo que agendó pero no se creó la cita';
    rows.push({
      contactId,
      _t: t,
      _reserva: !!reserva,
      _activa: !!botEv,
      agendado: new Date(t + TZ_OFFSET_H * 36e5).toISOString().slice(0, 16).replace('T', ' '),
      cita_prometida: reserva ? parseReserva(reserva.body) || '' : '',
      resultado,
      cita_actual: botEv ? `${botEv.calendarName} ${botEv.startTime.slice(0, 16).replace('T', ' ')}` : otra ? `${otra.calendarName} ${otra.startTime.slice(0, 16).replace('T', ' ')} (${otra.appointmentStatus})` : '',
      equipo_escribio_despues: humanAfter ? 'sí' : 'no',
      mensaje_bot: (m.body || '').replace(/\s+/g, ' ').slice(0, 160),
    });
  }
}

// ---- 4. Nombre y teléfono ----
for (const r of rows) {
  const c = (await get(`/contacts/${r.contactId}`, '2021-07-28').catch(() => ({}))).contact || {};
  r.nombre = [c.firstName, c.lastName].filter(Boolean).join(' ') || c.contactName || '';
  r.telefono = c.phone || '';
  r.tags = (c.tags || []).join(' ');
  // Si la cita del bot ya no existe, buscar cualquier cita posterior del contacto (en cualquier fecha).
  if (!r._activa && !r.resultado.startsWith('Reagendamiento')) {
    const all = (await get(`/contacts/${r.contactId}/appointments`, '2021-07-28').catch(() => ({}))).events || [];
    const toMs = (s) => Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
    const later = all.filter((e) => toMs(e.dateAdded) > r._t - 30 * 60e3).sort((a, b) => toMs(a.dateAdded) - toMs(b.dateAdded))[0];
    if (later) {
      const dias = (toMs(later.dateAdded) - r._t) / 864e5;
      r.cita_actual = `${later.title} ${String(later.startTime).slice(0, 16)} (${later.appointmentStatus})`;
      if (r._reserva) r.resultado = dias <= 4 ? 'Eliminada: el equipo cargó otra cita' : 'Eliminada: volvió a agendar más tarde';
      else r.resultado = 'No se creó: el equipo cargó la cita';
    } else {
      r.cita_actual = '';
      r.resultado = r._reserva ? 'Eliminada: sin ninguna cita después' : 'El bot dijo que agendó pero no se creó la cita';
    }
  }
  await sleep(60);
}
rows.sort((a, b) => (a.agendado < b.agendado ? -1 : 1));

// ---- 5. Salida ----
const cols = ['agendado', 'nombre', 'telefono', 'cita_prometida', 'resultado', 'cita_actual', 'equipo_escribio_despues', 'tags', 'mensaje_bot', 'contactId'];
// Separador ";" para que Excel en español lo abra en columnas.
const csv = [cols.join(';'), ...rows.map((r) => cols.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n');
const dir = path.resolve('data/reportes');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `citas-bot_${desde}${hasta !== desde ? '_a_' + hasta : ''}.csv`);
fs.writeFileSync(file, '﻿' + csv);

const resumen = {};
for (const r of rows) resumen[r.resultado.replace(/ \(.*\)$/, '')] = (resumen[r.resultado.replace(/ \(.*\)$/, '')] || 0) + 1;
console.log(`\nEl bot dijo que agendó ${rows.length} veces.`);
console.table(resumen);
console.table(rows.map((r) => ({ agendado: r.agendado, nombre: r.nombre, telefono: r.telefono, cita: r.cita_prometida, resultado: r.resultado })));
console.log(`CSV: ${file}`);
