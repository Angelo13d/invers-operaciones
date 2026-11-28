// Registra el servidor local "meta-formularios" en la configuración general de Claude (~/.claude.json),
// para que lo vean todas las sesiones y la Oficina Invers (como host:meta-formularios).
// Hace una copia de seguridad antes: ~/.claude.json.bak-meta-formularios
//
// Uso:  node scripts/meta/registrar-mcp-usuario.mjs
// Luego cierra y vuelve a abrir la app de Claude.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cfg = path.join(os.homedir(), '.claude.json');
const server = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mcp-meta-formularios.mjs').replace(/\\/g, '/');

if (!fs.existsSync(cfg)) { console.error(`No encontré ${cfg}`); process.exit(1); }
const raw = fs.readFileSync(cfg, 'utf8');
const j = JSON.parse(raw);
fs.writeFileSync(cfg + '.bak-meta-formularios', raw);

j.mcpServers = j.mcpServers || {};
j.mcpServers['meta-formularios'] = { type: 'stdio', command: 'node', args: [server], env: {} };
fs.writeFileSync(cfg, JSON.stringify(j, null, 2));

console.log('Listo: meta-formularios registrado en', cfg);
console.log('Servidor:', server);
console.log('Copia de seguridad:', cfg + '.bak-meta-formularios');
console.log('Ahora cierra y vuelve a abrir la app de Claude.');
