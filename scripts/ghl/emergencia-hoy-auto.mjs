// Revisa las citas de HOY de Capilea Asunción y, a quien le corresponde el mensaje del día y no lo recibió,
// lo inscribe en el workflow de emergencia "Solo_Recordatorios_hoy_manual" CON la fecha y hora de su cita.
//
// Uso:
//   node scripts/ghl/emergencia-hoy-auto.mjs              -> solo muestra a quién le falta (no envía nada)
//   node scripts/ghl/emergencia-hoy-auto.mjs --confirmar  -> inscribe a los que faltan
//
// Le corresponde el mensaje del día si la cita: está activa (no cancelada), no es de CIRUGIAS (eso lo hace el equipo a mano),
// se agendó antes de las 07:00 de hoy y todavía no empezó. Si el paciente tiene dos citas hoy, se manda uno solo, con la primera hora.
// "Recibió" = tiene hoy un mensaje "Confirmo su cita para el día de hoy" con la fecha de hoy (del workflow principal o del de emergencia).
// Nunca escribe mensajes propios: solo inscribe en el workflow de emergencia.
import '../lib/env.mjs';

const TOKEN = process.env.GHL_ASUNCION_TOKEN;
const LOC = process.env.GHL_ASUNCION_LOCATION;
const WORKFLOW_HOY = 'a830a866-4b3a-40e5-8148-41fd2fa63244'; // Solo_Recordatorios_hoy_manual
if (!TOKEN || !LOC) { console.error('Faltan GHL_ASUNCION_TOKEN y GHL_ASUNCION_LOCATION en el .env'); process.exit(1); }
const confirmar = process.argv.includes('--confirmar');

const BASE = 'https://services.leadconnectorhq.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(p, { method = 'GET', body, version = '2021-04-15' } = {}) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(BASE + p, { method, headers: { Authorization: `Bearer ${TOKEN}`, Version: version, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 429 || r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`GHL ${r.status} ${p}: ${d?.message || JSON.stringify(d)}`);
    return d;
  }
  throw new Error('GHL sin respuesta: ' + p);
}

const TZ_H = -3; // Asunción
const local = (ms) => new Date(ms + TZ_H * 36e5).toISOString();
const hoy = local(Date.now()).slice(0, 10);
const inicio = Date.parse(`${hoy}T00:00:00-03:00`);
const siete = inicio + 7 * 36e5;
const MESES = ['', 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaTexto = new RegExp(`[^0-9]${+hoy.slice(8)} de ${MESES[+hoy.slice(5, 7)]}`, 'i');
const nombre = (t) => (t || '').replace(/\s*-\s*[^-]*$/, '').trim() || t;

const cals = (await api(`/calendars/?locationId=${LOC}`)).calendars || [];
const citas = [];
for (const c of cals) {
  const d = await api(`/calendars/events?locationId=${LOC}&calendarId=${c.id}&startTime=${inicio}&endTime=${inicio + 864e5 - 1}`);
  for (const e of d.events || []) if (e.startTime.startsWith(hoy)) citas.push({ ...e, cal: c.name });
}
citas.sort((a, b) => a.startTime.localeCompare(b.startTime));

// Una fila por paciente: su primera cita activa del día
const porPaciente = new Map();
for (const e of citas) if (e.appointmentStatus !== 'cancelled' && !porPaciente.has(e.contactId)) porPaciente.set(e.contactId, e);

const res = { recibio: [], faltaba: [], noAplica: [] };
for (const e of porPaciente.values()) {
  const fila = `${e.startTime.slice(11, 16)} · ${nombre(e.title)} (${e.cal})`;
  if (/CIRUG/i.test(e.cal)) { res.noAplica.push(`${fila} — cirugía, aviso manual del equipo`); continue; }
  if (Date.parse(e.dateAdded) > siete) { res.noAplica.push(`${fila} — agendada hoy después de las 07:00`); continue; }
  if (Date.parse(e.startTime) <= Date.now()) { res.noAplica.push(`${fila} — la cita ya empezó`); continue; }
  const conv = (await api(`/conversations/search?locationId=${LOC}&contactId=${e.contactId}`)).conversations || [];
  let recibio = false;
  for (const cv of conv) {
    const ms = (await api(`/conversations/${cv.id}/messages?limit=40`)).messages?.messages || [];
    if (ms.some((m) => /día de hoy/.test(m.body || '') && fechaTexto.test(m.body || '') && Date.parse(m.dateAdded) >= inicio && m.status !== 'failed')) recibio = true;
  }
  if (recibio) { res.recibio.push(fila); continue; }
  if (confirmar) await api(`/contacts/${e.contactId}/workflow/${WORKFLOW_HOY}`, { method: 'POST', version: '2021-07-28', body: { eventStartTime: e.startTime } });
  res.faltaba.push(`${fila} — ${confirmar ? 'ENVIADO por el workflow de emergencia' : 'falta (prueba: no se envió)'} con eventStartTime=${e.startTime}`);
}

console.log(`# Mensaje del día · Capilea Asunción · ${hoy} (revisado ${local(Date.now()).slice(11, 16)} hora de Asunción)`);
console.log(`Pacientes con cita activa hoy: ${porPaciente.size} · ya lo recibieron: ${res.recibio.length} · faltaba: ${res.faltaba.length} · no aplica: ${res.noAplica.length}`);
if (res.faltaba.length) console.log('\nFaltaba:\n' + res.faltaba.map((x) => '- ' + x).join('\n'));
if (res.noAplica.length) console.log('\nNo aplica:\n' + res.noAplica.map((x) => '- ' + x).join('\n'));
if (!confirmar) console.log('\nModo prueba: no se envió nada. Para enviar, agregá --confirmar.');
