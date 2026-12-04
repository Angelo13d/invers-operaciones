// Agrega pacientes al workflow de EMERGENCIA "Solo_Recordatorios_48_manual" de Capilea Asunción
// CON la fecha y hora de su cita (eventStartTime). Sin eso, el mensaje sale con la fecha y la hora vacías.
//
// Uso:
//   node scripts/ghl/emergencia-48h.mjs 2026-11-30 "Ruben Vera" "Rodrigo Martin"      -> muestra qué haría (no envía nada)
//   node scripts/ghl/emergencia-48h.mjs 2026-11-30 "Ruben Vera" --confirmar           -> lo inscribe de verdad
//   node scripts/ghl/emergencia-48h.mjs 2026-12-04 "Jose Pereira" --hoy --confirmar    -> workflow del mensaje del día
//
// - La fecha es el día de la cita. Los nombres se buscan en el título de la cita de ese día (sin importar mayúsculas).
// - Solo inscribe en el workflow de emergencia. No escribe mensajes propios ni toca otros workflows.
// - Si un nombre coincide con más de una cita o con ninguna, no hace nada con ese nombre y lo avisa.
import '../lib/env.mjs';

const TOKEN = process.env.GHL_ASUNCION_TOKEN;
const LOC = process.env.GHL_ASUNCION_LOCATION;
// Workflows de emergencia:
//   (por defecto) Solo_Recordatorios_48_manual  -> aviso de 48 h
//   --hoy         Solo_Recordatorios_hoy_manual -> mensaje del día de la cita
const WORKFLOWS = { '48h': '9dbf37e2-f03b-4de4-9fa5-30773d2ecca3', hoy: 'a830a866-4b3a-40e5-8148-41fd2fa63244' };
if (!TOKEN || !LOC) { console.error('Faltan GHL_ASUNCION_TOKEN y GHL_ASUNCION_LOCATION en el .env'); process.exit(1); }

const args = process.argv.slice(2);
const confirmar = args.includes('--confirmar');
const tipo = args.includes('--hoy') ? 'hoy' : '48h';
const WORKFLOW_EMERGENCIA = WORKFLOWS[tipo];
console.log(`Workflow de emergencia: ${tipo === 'hoy' ? 'Solo_Recordatorios_hoy_manual (mensaje del día)' : 'Solo_Recordatorios_48_manual (aviso de 48 h)'}`);
const [fecha, ...nombres] = args.filter((a) => a !== '--confirmar' && a !== '--hoy');
if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || !nombres.length) {
  console.error('Uso: node scripts/ghl/emergencia-48h.mjs AAAA-MM-DD "Nombre 1" ["Nombre 2" ...] [--confirmar]');
  process.exit(1);
}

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

// Citas activas de ese día (hora de Asunción, UTC-3)
const desde = Date.parse(`${fecha}T00:00:00-03:00`), hasta = desde + 864e5 - 1;
const cals = (await api(`/calendars/?locationId=${LOC}`)).calendars || [];
const citas = [];
for (const c of cals) {
  const d = await api(`/calendars/events?locationId=${LOC}&calendarId=${c.id}&startTime=${desde}&endTime=${hasta}`);
  for (const e of d.events || []) if (e.appointmentStatus !== 'cancelled' && e.startTime.startsWith(fecha)) citas.push({ ...e, cal: c.name });
}

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
for (const arg of nombres) {
  // "Nombre@10:30" elige la cita de esa hora (paciente con dos citas el mismo día: se manda un solo aviso, el de la primera).
  const [nombre, hora] = arg.split('@');
  // Un paciente puede tener dos citas a la misma hora (p. ej. consulta y PRP): se inscribe una sola vez por contacto y hora.
  const coinciden = citas.filter((e) => norm(e.title).includes(norm(nombre)) && (!hora || e.startTime.slice(11, 16) === hora.padStart(5, '0')));
  if (coinciden.some((e) => /CIRUG/i.test(e.cal))) { console.log(`✗ "${arg}": es una cirugía. El equipo envía ese recordatorio a mano. No se hizo nada.`); continue; }
  const unicas = [...new Map(coinciden.map((e) => [e.contactId + e.startTime, e])).values()];
  if (unicas.length !== 1) {
    console.log(`✗ "${nombre}": ${unicas.length ? 'coincide con ' + unicas.length + ' citas (' + unicas.map((e) => e.title + ' ' + e.startTime.slice(11, 16)).join(' | ') + '), sé más específico' : 'no tiene cita activa el ' + fecha}. No se hizo nada.`);
    continue;
  }
  const e = unicas[0];
  const linea = `${e.title} · ${e.cal} · ${fecha} ${e.startTime.slice(11, 16)}`;
  if (!confirmar) { console.log(`• (prueba) se inscribiría: ${linea} con eventStartTime=${e.startTime}`); continue; }
  await api(`/contacts/${e.contactId}/workflow/${WORKFLOW_EMERGENCIA}`, { method: 'POST', version: '2021-07-28', body: { eventStartTime: e.startTime } });
  console.log(`✓ inscrito: ${linea}`);
}
if (!confirmar) console.log('\nNo se envió nada. Para inscribir de verdad, repetí el comando con --confirmar.');
