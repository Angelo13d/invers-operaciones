// Descarga de una subcuenta de GHL todo lo necesario para la auditoría de citas.
// Solo lee: no envía mensajes ni cambia nada.
//
// Uso (desde la carpeta del proyecto que tiene el .env):
//   node <skill>/scripts/recolectar.mjs --sede ASUNCION --desde 2026-10-01 --hasta 2026-12-31 --out data/auditorias/asuncion
//
// Lee del .env (o de las variables de entorno):
//   GHL_<SEDE>_TOKEN     token privado (pit-...) de la subcuenta
//   GHL_<SEDE>_LOCATION  ID de la subcuenta
// Deja <out>/raw.json con citas, mensajes, oportunidades, embudos, usuarios y calendarios.
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
// .env mínimo, sin dependencias
if (fs.existsSync('.env')) for (const l of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
const SEDE = (args.sede || '').toUpperCase();
const TOKEN = process.env[`GHL_${SEDE}_TOKEN`];
const LOC = process.env[`GHL_${SEDE}_LOCATION`];
if (!SEDE || !TOKEN || !LOC) { console.error(`Falta --sede o las variables GHL_${SEDE || '<SEDE>'}_TOKEN y GHL_${SEDE || '<SEDE>'}_LOCATION en el .env`); process.exit(1); }
const DESDE = args.desde || new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
const HASTA = args.hasta || new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10);
const OUT = args.out || `data/auditorias/${SEDE.toLowerCase()}`;
fs.mkdirSync(OUT, { recursive: true });

const BASE = 'https://services.leadconnectorhq.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p, version = '2021-04-15') {
  for (let i = 0; i < 8; i++) {
    const r = await fetch(BASE + p, { headers: { Authorization: `Bearer ${TOKEN}`, Version: version, Accept: 'application/json' } });
    if (r.status === 429 || r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`GHL ${r.status} ${p}: ${d?.message || ''}`);
    return d;
  }
  throw new Error('GHL sin respuesta: ' + p);
}

const loc = (await get(`/locations/${LOC}`, '2021-07-28')).location || {};
const cals = (await get(`/calendars/?locationId=${LOC}`)).calendars || [];
// Citas, en tramos de 45 días
let evs = [];
for (const c of cals) {
  for (let t = Date.parse(DESDE + 'T00:00:00Z'); t < Date.parse(HASTA + 'T23:59:59Z'); t += 45 * 864e5) {
    const fin = Math.min(t + 45 * 864e5, Date.parse(HASTA + 'T23:59:59Z'));
    const d = await get(`/calendars/events?locationId=${LOC}&calendarId=${c.id}&startTime=${t}&endTime=${fin}`);
    for (const e of d.events || []) evs.push({ id: e.id, cal: c.name, contactId: e.contactId, start: e.startTime, status: e.appointmentStatus, added: e.dateAdded, updated: e.dateUpdated, src: e.createdBy?.source || '', uid: e.createdBy?.userId || '', title: e.title });
  }
}
const vistos = new Set(); evs = evs.filter((e) => !vistos.has(e.id) && vistos.add(e.id));
console.log('citas', evs.length);
// Mensajes desde 5 días antes del inicio
const msgs = []; let cursor = null;
const desdeMsgs = new Date(Date.parse(DESDE) - 5 * 864e5).toISOString();
do {
  const d = await get(`/conversations/messages/export?locationId=${LOC}&limit=500&startDate=${desdeMsgs}` + (cursor ? `&cursor=${cursor}` : ''));
  for (const m of d.messages || []) msgs.push({ c: m.contactId, t: m.dateAdded, dir: m.direction, type: m.messageType, src: m.source || '', st: m.status || '', u: m.userId || '', b: (m.body || '').slice(0, 600) });
  cursor = d.messages?.length ? d.nextCursor : null;
  if (msgs.length % 5000 < 500) process.stdout.write(`\rmensajes ${msgs.length}`);
} while (cursor);
console.log('\nmensajes', msgs.length);
// Oportunidades
const pipes = (await get(`/opportunities/pipelines?locationId=${LOC}`)).pipelines || [];
const opps = [];
for (let page = 1; page <= 80; page++) {
  const d = await get(`/opportunities/search?location_id=${LOC}&limit=100&page=${page}`);
  const a = d.opportunities || [];
  opps.push(...a.map((o) => ({ c: o.contactId, status: o.status, val: o.monetaryValue || 0, pipe: o.pipelineId, stage: o.pipelineStageId, lsc: o.lastStatusChangeAt || '', name: o.name })));
  if (a.length < 100) break;
}
console.log('oportunidades', opps.length);
const users = ((await get(`/users/?locationId=${LOC}`, '2021-07-28')).users || []).map((u) => ({ id: u.id, name: u.name }));
fs.writeFileSync(path.join(OUT, 'raw.json'), JSON.stringify({
  sede: SEDE, clinica: loc.name || SEDE, zonaHoraria: loc.timezone || '', desde: DESDE, hasta: HASTA, descargado: new Date().toISOString(),
  evs, msgs, opps, pipes: pipes.map((p) => ({ id: p.id, name: p.name, stages: (p.stages || []).map((s) => ({ id: s.id, name: s.name })) })), users, cals: cals.map((c) => ({ id: c.id, name: c.name })),
}));
console.log(`Listo: ${path.join(OUT, 'raw.json')} · ${loc.name || ''} · zona ${loc.timezone || '?'}`);
