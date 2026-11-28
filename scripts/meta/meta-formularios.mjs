// Crea formularios instantáneos (lead forms) de Meta a partir de un documento de fichas .md
// (el que arma la skill secretario-fichas-anuncios-meta).
//
// Uso:
//   node scripts/meta/meta-formularios.mjs <fichas.md> --pagina <PAGE_ID> --privacidad <URL>            -> en seco: muestra lo que enviaría
//   node scripts/meta/meta-formularios.mjs <fichas.md> --pagina <PAGE_ID> --privacidad <URL> --crear    -> los crea en Meta
//
// Opciones:
//   --solo FR01,FR03      crea solo esos formularios
//   --prefijo "PRUEBA-"   antepone un texto al nombre de cada formulario
//   --archivar <ID,...>   archiva formularios ya creados (Meta no deja borrarlos)
//
// Variables de entorno (.env): META_TOKEN (usuario del sistema), opcional WHATSAPP_API_VERSION.
// Los formularios de Meta NO se pueden editar después de crearlos: revisa la salida en seco antes de --crear.
import '../lib/env.mjs';
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : undefined; };
const has = (k) => args.includes(k);
const TOKEN = (process.env.META_TOKEN || '').trim();
const V = process.env.WHATSAPP_API_VERSION || 'v23.0';
if (!TOKEN) { console.error('Falta META_TOKEN en el .env'); process.exit(1); }

const PAGE = opt('--pagina');
if (!PAGE) { console.error('Falta --pagina <PAGE_ID>'); process.exit(1); }

async function graph(method, path, token, body) {
  const url = `https://graph.facebook.com/${V}/${path}`;
  const params = new URLSearchParams({ access_token: token });
  let res;
  if (method === 'GET') res = await fetch(`${url}${url.includes('?') ? '&' : '?'}${params}`);
  else {
    for (const [k, v] of Object.entries(body || {})) params.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    res = await fetch(url, { method, body: params });
  }
  const json = await res.json();
  if (json.error) {
    const e = json.error;
    throw new Error(`${e.message}${e.error_user_msg ? ' | ' + e.error_user_msg : ''} (code ${e.code}${e.error_subcode ? '/' + e.error_subcode : ''})`);
  }
  return json;
}
async function pageToken() {
  const r = await graph('GET', `${PAGE}?fields=access_token,name,leadgen_tos_accepted`, TOKEN);
  if (!r.access_token) throw new Error('El token no tiene acceso a esa página.');
  if (!r.leadgen_tos_accepted) throw new Error(`La página ${r.name} no aceptó los términos de formularios (facebook.com/legal/leadgen/tos).`);
  return { token: r.access_token, name: r.name };
}

// ---------- Archivar ----------
if (opt('--archivar')) {
  const { token } = await pageToken();
  for (const id of opt('--archivar').split(',').map((s) => s.trim()).filter(Boolean)) {
    try { await graph('POST', id, token, { status: 'ARCHIVED' }); console.log(`archivado ${id}`); }
    catch (e) { console.log(`ERROR archivando ${id}: ${e.message}`); }
  }
  process.exit(0);
}

// ---------- Leer las fichas ----------
const file = args.find((a) => a.endsWith('.md'));
if (!file) { console.error('Falta el archivo de fichas .md'); process.exit(1); }
const md = fs.readFileSync(file, 'utf8');
const strip = (s) => s.trim().replace(/^`|`$/g, '').trim();
const rows = (block) => block.split(/\r?\n/).filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l))
  .map((l) => l.split('|').slice(1, -1).map(strip));

const comun = {};
const comunBlock = md.split(/^###\s+Configuración común.*$/m)[1]?.split(/^#{2,3}\s/m)[0] || '';
for (const r of rows(comunBlock).slice(1)) if (r.length >= 3) comun[`${r[0]}|${r[1]}`.toLowerCase()] = r[2];
const c = (sec, campo) => comun[`${sec}|${campo}`.toLowerCase()];

const QTYPES = {
  'nombre completo': 'FULL_NAME', 'nombre': 'FIRST_NAME', 'apellido': 'LAST_NAME', 'teléfono': 'PHONE', 'telefono': 'PHONE',
  'número de teléfono': 'PHONE', 'correo electrónico': 'EMAIL', 'correo': 'EMAIL', 'email': 'EMAIL', 'cargo': 'JOB_TITLE',
  'nombre de la empresa': 'COMPANY_NAME', 'empresa': 'COMPANY_NAME', 'ciudad': 'CITY', 'país': 'COUNTRY', 'pais': 'COUNTRY',
  'provincia': 'STATE', 'estado': 'STATE', 'código postal': 'ZIP',
};
const preguntasTxt = c('Información de contacto', 'Preguntas (en este orden)') || c('Información de contacto', 'Preguntas') || '';
const preguntas = preguntasTxt.split(/\s*\d+\.\s*/).map((s) => s.trim()).filter(Boolean).map((p) => {
  const t = QTYPES[p.toLowerCase()];
  if (!t) throw new Error(`No sé a qué campo de Meta corresponde la pregunta "${p}". Agrégala a QTYPES.`);
  return { type: t, key: t.toLowerCase() };
});
if (!preguntas.length) throw new Error('No encontré las preguntas en la Configuración común.');

const privacidad = opt('--privacidad') || c('Política de privacidad', 'Enlace');
if (!privacidad || !/^https?:\/\//.test(privacidad)) { console.error('Falta --privacidad <URL completa con https://>'); process.exit(1); }

const fichas = [];
for (const sec of md.split(/^###\s+/m).slice(1)) {
  const f = {};
  for (const r of rows(sec)) if (r.length >= 2) f[r[0].toLowerCase()] = r[1];
  if (f['nombre del formulario']) fichas.push(f);
}
const solo = opt('--solo')?.split(',').map((s) => s.trim().toUpperCase());
const prefijo = opt('--prefijo') || '';
const elegidas = fichas.filter((f) => !solo || solo.some((s) => f['nombre del formulario'].toUpperCase().startsWith(s)));
if (!elegidas.length) { console.error('No encontré fichas con "Nombre del formulario" (o ninguna coincide con --solo).'); process.exit(1); }

const BOTONES = { 'ir al sitio web': 'VIEW_WEBSITE', 'llamar': 'CALL_BUSINESS', 'descargar': 'DOWNLOAD' };
function payload(f) {
  const tipo = (f['tipo de formulario'] || c('Tipo de formulario', 'Tipo') || 'Más volumen').toLowerCase();
  const p = {
    name: prefijo + f['nombre del formulario'],
    locale: 'ES_LA',
    is_optimized_for_quality: tipo.includes('intenci'),
    questions: preguntas,
    privacy_policy: { url: privacidad, link_text: 'Política de privacidad' },
    context_card: { title: f['título (del formulario)'], content: [f['descripción (del formulario)']], style: 'PARAGRAPH_STYLE' },
    thank_you_page: {
      title: c('Mensaje para clientes potenciales', 'Título'),
      body: c('Mensaje para clientes potenciales', 'Descripción'),
      button_type: BOTONES[(c('Mensaje para clientes potenciales', 'Acción adicional') || '').toLowerCase()] || 'VIEW_WEBSITE',
      button_text: c('Mensaje para clientes potenciales', 'Llamada a la acción'),
      website_url: c('Mensaje para clientes potenciales', 'Enlace'),
    },
  };
  const headline = c('Información de contacto', 'Descripción');
  if (headline) p.question_page_custom_headline = headline;
  return p;
}

// Límites de Meta que suelen romper la creación
function revisar(p) {
  const avisos = [];
  const len = (s) => [...(s || '')].length;
  if (len(p.name) > 100) avisos.push('nombre > 100 caracteres');
  if (len(p.context_card.title) > 60) avisos.push(`título del formulario tiene ${len(p.context_card.title)} caracteres (máx. 60)`);
  if (!p.context_card.title || !p.context_card.content[0]) avisos.push('falta título o descripción del formulario');
  if (len(p.thank_you_page.title) > 60) avisos.push('título del mensaje final > 60 caracteres');
  if (len(p.thank_you_page.button_text) > 60) avisos.push('botón del mensaje final > 60 caracteres');
  if (!p.thank_you_page.website_url) avisos.push('falta el enlace del mensaje final');
  return avisos;
}

const lista = elegidas.map((f) => ({ p: payload(f), avisos: [] }));
lista.forEach((x) => { x.avisos = revisar(x.p); });

console.log(`Fichas: ${file}\nPágina: ${PAGE}\nPrivacidad: ${privacidad}\nPreguntas: ${preguntas.map((q) => q.type).join(', ')}\n`);
for (const x of lista) {
  console.log(`• ${x.p.name}  [${x.p.is_optimized_for_quality ? 'Mayor intención' : 'Más volumen'}]`);
  console.log(`    Título: ${x.p.context_card.title}`);
  console.log(`    Descripción: ${x.p.context_card.content[0]}`);
  if (x.avisos.length) console.log(`    ⚠ ${x.avisos.join('; ')}`);
}
if (lista.some((x) => x.avisos.length)) { console.error('\nHay avisos: corrige la ficha antes de crear.'); process.exit(1); }

if (!has('--crear')) {
  console.log('\nEn seco: no se creó nada. Agrega --crear para crearlos.');
  console.log('\nEjemplo de lo que se envía a Meta:\n' + JSON.stringify(lista[0].p, null, 2));
  process.exit(0);
}

const { token, name } = await pageToken();
console.log(`\nCreando ${lista.length} formulario(s) en la página ${name}...`);
const out = [];
for (const x of lista) {
  try {
    const r = await graph('POST', `${PAGE}/leadgen_forms`, token, x.p);
    out.push({ nombre: x.p.name, id: r.id });
    console.log(`✅ ${x.p.name} -> ${r.id}`);
  } catch (e) {
    out.push({ nombre: x.p.name, error: e.message });
    console.log(`❌ ${x.p.name} -> ${e.message}`);
  }
}
console.log('\nRESULTADO_JSON ' + JSON.stringify(out));
