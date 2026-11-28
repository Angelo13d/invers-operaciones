# Invers · Operaciones

Trabajo con clientes de Invers: informes, prompts de agentes, skills, scripts de GHL y Meta, y herramientas internas.
El código del bot de WhatsApp vive aparte, en el repo `whatsapp-bot`.

## Estructura

```
clientes/<cliente>/        informes, auditorías, prompts y material de cada cliente
invers/prompts/            prompts del agente propio de Invers
invers/herramientas/       calculadoras y snippets para GHL
skills/                    skills de Claude (carpeta + paquete .skill para claude.ai)
scripts/ghl/               scripts de lectura de GHL (revisión de recordatorios, reporte de citas del bot)
scripts/meta/              servidor MCP y scripts de formularios de Meta
scripts/lib/env.mjs        carga el .env de la raíz
privado/                   datos de pacientes (Excel, informes con nombres). NO se sube.
data/                      descargas de GHL para auditorías. NO se sube.
```

## Reglas
- Una carpeta por cliente en `clientes/`, con nombre en minúsculas y guiones (`capilea-asuncion`, `dra-diana-ulloa`).
- Nada con nombres o teléfonos de pacientes fuera de `privado/`.
- Tokens solo en `.env` (ver `.env.example`). Nunca pegarlos en el chat ni en un archivo del repo.
- Una rama por tema (`auditoria/capilea-belgrano`, `skill/auditoria-citas`) y commit al terminar cada tema.

## Credenciales por sede (`.env`)
```
GHL_<SEDE>_TOKEN=pit-...
GHL_<SEDE>_LOCATION=<ID de la subcuenta>
```

## Uso rápido
- Auditoría de una sede: en Claude, "auditoría de Belgrano" (skill `auditoria-citas-ghl`).
- Revisión de recordatorios de Capilea Asunción: `node scripts/ghl/revisar-recordatorios.mjs` (corre sola todos los días a las 16:30 como tarea programada).
- Formularios de Meta: servidor MCP `meta-formularios` → `scripts/meta/mcp-meta-formularios.mjs`. Si se mueve, volver a registrar con `node scripts/meta/registrar-mcp-usuario.mjs` y reiniciar Claude.
