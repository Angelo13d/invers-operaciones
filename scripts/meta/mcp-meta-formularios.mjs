#!/usr/bin/env node
// Servidor MCP local (stdio) para crear formularios instantáneos de Meta con el token del .env.
// Lo usan los agentes de la Oficina Invers (como servidor "host:meta-formularios") y Claude Code.
// El token nunca sale de esta computadora.
//
// Registro (una vez):
//   claude mcp add meta-formularios -s user -- node "C:/PROYECTOS/2026/INVERS/Bot whatsapp/scripts/mcp-meta-formularios.mjs"
//
// Variables (.env del proyecto): META_TOKEN, opcional WHATSAPP_API_VERSION.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
function loadEnv() {
  const env = {};
  try {
    for (const l of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
  } catch { /* sin .env */ }
  return env;
}
const ENV = loadEnv();
const TOKEN = (process.env.META_TOKEN || ENV.META_TOKEN || '').trim();
const V = process.env.WHATSAPP_API_VERSION || ENV.WHATSAPP_API_VERSION || 'v23.0';

// ---------------- Meta Graph API ----------------
async function graph(method, p, token, body) {
  const url = `https://graph.facebook.com/${V}/${p}`;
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
    throw new Error(`Meta: ${e.error_user_msg || e.message} (code ${e.code}${e.error_subcode ? '/' + e.error_subcode : ''})`);
  }
  return json;
}
const pageTokens = new Map();
async function pageToken(pageId) {
  if (!TOKEN) throw new Error('Falta META_TOKEN en el .env del proyecto.');
  if (pageTokens.has(pageId)) return pageTokens.get(pageId);
  const r = await graph('GET', `${pageId}?fields=access_token,name,leadgen_tos_accepted`, TOKEN);
  if (!r.access_token) throw new Error('El token no tiene acceso a esa página. Asígnala al usuario del sistema en el Business Manager.');
  if (!r.leadgen_tos_accepted) throw new Error(`La página ${r.name} no aceptó los términos de formularios: facebook.com/legal/leadgen/tos`);
  const v = { token: r.access_token, name: r.name };
  pageTokens.set(pageId, v);
  return v;
}

const QTYPES = {
  full_name: 'FULL_NAME', 'nombre completo': 'FULL_NAME', first_name: 'FIRST_NAME', nombre: 'FIRST_NAME', last_name: 'LAST_NAME', apellido: 'LAST_NAME',
  phone: 'PHONE', 'teléfono': 'PHONE', telefono: 'PHONE', 'número de teléfono': 'PHONE', email: 'EMAIL', 'correo electrónico': 'EMAIL', correo: 'EMAIL',
  job_title: 'JOB_TITLE', cargo: 'JOB_TITLE', company_name: 'COMPANY_NAME', 'nombre de la empresa': 'COMPANY_NAME', empresa: 'COMPANY_NAME',
  city: 'CITY', ciudad: 'CITY', country: 'COUNTRY', 'país': 'COUNTRY', pais: 'COUNTRY', state: 'STATE', provincia: 'STATE', zip: 'ZIP', 'código postal': 'ZIP',
};
const BOTONES = { view_website: 'VIEW_WEBSITE', 'ir al sitio web': 'VIEW_WEBSITE', call_business: 'CALL_BUSINESS', llamar: 'CALL_BUSINESS', download: 'DOWNLOAD', descargar: 'DOWNLOAD' };
const len = (s) => [...String(s || '')].length;

const privacyChecked = new Map();
async function checkPrivacy(url) {
  if (!/^https:\/\//.test(url || '')) throw new Error('La política de privacidad debe ser un link completo con https://');
  if (privacyChecked.has(url)) return;
  let code = 0;
  try { code = (await fetch(url, { redirect: 'follow' })).status; } catch { code = 0; }
  if (code !== 200) throw new Error(`El link de privacidad ${url} no carga (respuesta ${code || 'sin conexión'}). Meta no deja editar formularios después: corrige el link antes de crear.`);
  privacyChecked.set(url, true);
}

function buildForm(f, privacidad) {
  const errs = [];
  const preguntas = (f.preguntas && f.preguntas.length ? f.preguntas : ['FULL_NAME', 'PHONE', 'EMAIL']).map((q) => {
    const t = QTYPES[String(q).trim().toLowerCase()] || (/^[A-Z_]+$/.test(String(q).trim()) ? String(q).trim() : null);
    if (!t) errs.push(`pregunta desconocida "${q}"`);
    return t ? { type: t, key: t.toLowerCase() } : null;
  }).filter(Boolean);
  const mf = f.mensaje_final || {};
  const p = {
    name: String(f.nombre || '').trim(),
    locale: 'ES_LA',
    is_optimized_for_quality: String(f.tipo || '').toLowerCase().includes('intenci'),
    questions: preguntas,
    privacy_policy: { url: privacidad, link_text: 'Política de privacidad' },
    context_card: { title: String(f.titulo || '').trim(), content: [String(f.descripcion || '').trim()], style: 'PARAGRAPH_STYLE' },
    thank_you_page: {
      title: String(mf.titulo || '¡Gracias!').trim(),
      body: String(mf.descripcion || 'Te contactaremos pronto.').trim(),
      button_type: BOTONES[String(mf.accion || 'ir al sitio web').toLowerCase()] || 'VIEW_WEBSITE',
      button_text: String(mf.boton || 'Ver sitio web').trim(),
      website_url: String(mf.enlace || '').trim(),
    },
  };
  if (f.encabezado_preguntas) p.question_page_custom_headline = String(f.encabezado_preguntas).trim();
  if (!p.name) errs.push('falta nombre');
  if (len(p.name) > 100) errs.push('nombre > 100 caracteres');
  if (!p.context_card.title || !p.context_card.content[0]) errs.push('falta título o descripción');
  if (len(p.context_card.title) > 60) errs.push(`título con ${len(p.context_card.title)} caracteres (máx. 60)`);
  if (len(p.thank_you_page.title) > 60) errs.push('título del mensaje final > 60 caracteres');
  if (len(p.thank_you_page.button_text) > 60) errs.push('botón > 60 caracteres');
  if (p.thank_you_page.button_type === 'VIEW_WEBSITE' && !/^https?:\/\//.test(p.thank_you_page.website_url)) errs.push('falta el enlace (https://) del mensaje final');
  return { p, errs };
}

// ---------------- Herramientas ----------------
const STR = { type: 'string' };
const TOOLS = [
  {
    name: 'listar_paginas',
    description: 'Lista las páginas de Facebook a las que tiene acceso el token, con permiso de anuncios y leads, y si aceptaron los términos de formularios.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    async run() {
      if (!TOKEN) throw new Error('Falta META_TOKEN en el .env del proyecto.');
      const r = await graph('GET', 'me/accounts?fields=name,id,tasks&limit=100', TOKEN);
      const out = [];
      for (const pg of r.data || []) {
        let tos = null;
        try { tos = (await graph('GET', `${pg.id}?fields=leadgen_tos_accepted`, (await pageToken(pg.id)).token)).leadgen_tos_accepted; } catch { tos = false; }
        out.push({ pagina_id: pg.id, nombre: pg.name, puede_anunciar: (pg.tasks || []).includes('ADVERTISE'), puede_leads: (pg.tasks || []).includes('MANAGE_LEADS'), terminos_aceptados: !!tos });
      }
      return out;
    },
  },
  {
    name: 'listar_formularios',
    description: 'Lista los formularios instantáneos de una página (id, nombre, estado, fecha). Sirve para ver si un formulario ya existe antes de crearlo.',
    inputSchema: { type: 'object', properties: { pagina_id: STR, nombre_contiene: STR }, required: ['pagina_id'] },
    annotations: { readOnlyHint: true },
    async run(i) {
      const { token } = await pageToken(String(i.pagina_id));
      const r = await graph('GET', `${i.pagina_id}/leadgen_forms?fields=id,name,status,created_time,leads_count&limit=200`, token);
      const q = String(i.nombre_contiene || '').toLowerCase();
      return (r.data || []).filter((f) => !q || f.name.toLowerCase().includes(q))
        .map((f) => ({ formulario_id: f.id, nombre: f.name, estado: f.status, creado: f.created_time, leads: f.leads_count }));
    },
  },
  {
    name: 'crear_formularios',
    description: 'Crea uno o varios formularios instantáneos (máx. 20) en una página de Facebook. Meta NO deja editarlos después: revisa todo antes. Devuelve el ID de cada formulario para conectarlo al anuncio (lead_gen_form_id). Si un nombre ya existe en la página, no lo duplica y devuelve el existente.',
    inputSchema: {
      type: 'object',
      required: ['pagina_id', 'privacidad_url', 'formularios'],
      properties: {
        pagina_id: STR,
        privacidad_url: { type: 'string', description: 'Link https:// de la política de privacidad del cliente. Debe cargar.' },
        formularios: {
          type: 'array', maxItems: 20,
          items: {
            type: 'object', required: ['nombre', 'titulo', 'descripcion'],
            properties: {
              nombre: { type: 'string', description: 'Nombre interno, ej. FR01-Viernes de nómina' },
              tipo: { type: 'string', description: '"Más volumen" (por defecto) o "Mayor intención"' },
              titulo: { type: 'string', description: 'Título de la portada del formulario (máx. 60 caracteres)' },
              descripcion: { type: 'string', description: 'Descripción de la portada' },
              encabezado_preguntas: { type: 'string', description: 'Texto sobre las preguntas de contacto' },
              preguntas: { type: 'array', items: STR, description: 'En orden. Ej: Nombre completo, Teléfono, Correo electrónico, Cargo, Nombre de la empresa, Ciudad, País' },
              mensaje_final: {
                type: 'object',
                properties: { titulo: STR, descripcion: STR, accion: { type: 'string', description: 'Ir al sitio web | Llamar | Descargar' }, boton: STR, enlace: STR },
              },
            },
          },
        },
      },
    },
    async run(i) {
      const lista = Array.isArray(i.formularios) ? i.formularios.slice(0, 20) : [];
      if (!lista.length) throw new Error('No hay formularios para crear.');
      const built = lista.map((f) => buildForm(f, i.privacidad_url));
      const malos = built.filter((b) => b.errs.length);
      if (malos.length) throw new Error('Corrige antes de crear: ' + malos.map((b) => `${b.p.name || '(sin nombre)'}: ${b.errs.join(', ')}`).join(' | '));
      await checkPrivacy(i.privacidad_url);
      const { token, name } = await pageToken(String(i.pagina_id));
      const existentes = (await graph('GET', `${i.pagina_id}/leadgen_forms?fields=id,name,status&limit=500`, token)).data || [];
      const out = [];
      for (const { p } of built) {
        const ya = existentes.find((f) => f.name === p.name && f.status !== 'DELETED');
        if (ya) { out.push({ nombre: p.name, formulario_id: ya.id, estado: 'ya existía' }); continue; }
        try {
          const r = await graph('POST', `${i.pagina_id}/leadgen_forms`, token, p);
          out.push({ nombre: p.name, formulario_id: r.id, estado: 'creado' });
        } catch (e) { out.push({ nombre: p.name, error: e.message }); }
      }
      log(`crear_formularios en ${name}: ${out.map((o) => `${o.nombre}=${o.formulario_id || 'ERROR'}`).join(', ')}`);
      return { pagina: name, formularios: out };
    },
  },
  {
    name: 'archivar_formulario',
    description: 'Archiva un formulario (Meta no deja borrarlos). Deja de aparecer para usarlo en anuncios nuevos.',
    inputSchema: { type: 'object', properties: { pagina_id: STR, formulario_id: STR }, required: ['pagina_id', 'formulario_id'] },
    async run(i) {
      const { token } = await pageToken(String(i.pagina_id));
      await graph('POST', String(i.formulario_id), token, { status: 'ARCHIVED' });
      log(`archivó formulario ${i.formulario_id}`);
      return { formulario_id: i.formulario_id, estado: 'archivado' };
    },
  },
];

function log(msg) {
  try {
    const dir = path.join(ROOT, 'data');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'meta-formularios.log'), `${new Date().toISOString()} ${msg}\n`);
  } catch { /* sin log */ }
}

// ---------------- MCP por stdio (JSON-RPC, una línea por mensaje) ----------------
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (id === undefined) return; // notificaciones
  try {
    if (method === 'initialize') {
      return send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'meta-formularios', version: '1.0.0' } } });
    }
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') {
      return send({ jsonrpc: '2.0', id, result: { tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, ...(annotations ? { annotations } : {}) })) } });
    }
    if (method === 'tools/call') {
      const t = TOOLS.find((x) => x.name === params?.name);
      if (!t) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Herramienta desconocida: ${params?.name}` } });
      try {
        const r = await t.run(params.arguments || {});
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: Array.isArray(r) ? { resultado: r } : r } });
      } catch (e) {
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(e.message || e) }], isError: true } });
      }
    }
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Método no soportado: ${method}` } });
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: String(e.message || e) } });
  }
});
