# Invers · Operaciones — instrucciones para Claude

Repo privado con el trabajo de clientes de Invers (agencia que gestiona GHL / SmartInvers CRM, WhatsApp y Meta Ads para clínicas).
El código del bot de WhatsApp está en otro repo (`C:/PROYECTOS/2026/INVERS/Bot whatsapp`). No guardes entregables de clientes ahí.

## Cómo trabajar con Angelo
- Hablale en español con jerga ecuatoriana, directo y sin rodeos. Si algo que hace a mano lo puedo hacer yo, decíselo ("Pilas: ...").
- Si un pedido es ambiguo (falta cliente, sede, fechas o formato), preguntá una sola vez, todo junto, antes de ponerte a trabajar.
- Si ves algo grave (datos de pacientes expuestos, tokens pegados en el chat, cambios en producción sin probar, riesgo de perder datos), avisá enseguida y claro.
- Cambiar el enfoque de un informe para el cliente es válido: los números siempre son reales, solo cambia el ángulo (los problemas internos se cuentan como "detectado y corregido").
- Una sede por chat. Si pide algo de otra sede o de otro tema, sugerí abrir otra sesión.

## Estructura
```
clientes/<cliente>-<sede>/   informes y material por sede (sin nombres de pacientes)
invers/prompts/              prompts del agente de Invers
invers/herramientas/         calculadoras y snippets para GHL
skills/                      skills (auditoria-citas-ghl, formularios/fichas de Meta)
scripts/ghl/                 revisar-recordatorios.mjs, citas-bot.mjs
scripts/meta/                MCP meta-formularios (registrado en ~/.claude.json desde aquí)
scripts/lib/env.mjs          carga el .env de la raíz
privado/                     datos con nombres o teléfonos de pacientes (gitignored)
data/                        descargas de GHL (gitignored)
```

## Reglas
- **Nada con nombres o teléfonos de pacientes fuera de `privado/`**, tampoco en Artifacts publicados.
- Tokens solo en `.env` como `GHL_<SEDE>_TOKEN` y `GHL_<SEDE>_LOCATION`. Nunca en el chat ni en archivos del repo.
- Una rama por tema (`auditoria/<sede>`, `fix/<tema>`) y commit al terminar. Pedí confirmación antes de commit/push si no la dieron.
- Antes de editar un workflow en producción: duplicarlo, probar con un contacto de prueba ("Probar flujo de trabajo") y recién después aplicar el cambio al original. Nunca publicar el original y la copia a la vez (mensajes duplicados). Pasar un workflow con inscritos a borrador los deja sin mensajes.
- Agregar contactos a un workflow por la API no reproduce el disparador de la cita: no reciben pasos que dependen de la fecha de la cita (p. ej. el aviso de 48 h). Para que entren bien, sacarlos del workflow y volver a guardar la cita en GHL.

## Clientes y sedes
| Cliente / sede | Carpeta | Subcuenta GHL | Notas |
|---|---|---|---|
| Capilea Asunción (Paraguay) | `clientes/capilea-asuncion` | `VU75mbPW21L75PzzMuyt` · `.env`: `GHL_ASUNCION_*` | Zona horaria de la subcuenta: Buenos Aires (UTC-3, igual que Asunción) |
| Capilea Belgrano | `clientes/capilea-belgrano` | pendiente de cargar | Reporte de citas del bot: `CAPILEA_GHL_TOKEN` / `CAPILEA_LOCATION_ID` |
| Capilea Caballito | `clientes/capilea-caballito` | pendiente | |
| Capilea Ramos | `clientes/capilea-ramos` | pendiente | |
| Capilea Microcentro | — | pendiente | |
| Capilea Argentina (agente de leads) | `clientes/capilea-argentina` | — | Prompt del agente |
| Dra. Diana Ulloa (Quito Norte y Valle de los Chillos) | `clientes/dra-diana-ulloa` | pendiente | Usa "valoración" en lugar de "evaluación" |
| Dra. Saskia Almeida | `clientes/dra-saskia-almeida` | pendiente | |
| Dr. Bruno | `clientes/dr-bruno` | — | Comentarios con palabra clave |
| Optimion | `clientes/optimion` | — | Anuncios de formularios en Meta |

Al agregar una sede: completar esta tabla y el `.env`.

## Capilea Asunción: recordatorios
- Calendarios de evaluación: `CONSULTAS ALAN`, `CONSULTAS BELEN`. Tratamientos: `MESO 1 DUTAS`, `MESO 1 FINAS`, `MESO 2`, `PRP`, `MESOTERAPIA` (calendario anterior). Otros: `CONTROLES`, `CONTROLES V2`, `CIRUGIAS`.
- Workflow principal: **Recordatorios_48_y_2_horas_antes_actual** (`c4f5752f-01b5-47f6-9e7b-270614223949`). Envía:
  - aviso 48 h antes ("Le recordamos su cita el día…") solo si la cita se agendó con más de 2 días de calendario (regla de la clínica: si agenda con 2 días o menos ya recibió la confirmación al agendar);
  - mensaje del día a las 07:00 ("Confirmo su cita para el día de hoy"), protegido desde el 28/11 con la condición "¿La cita es hoy?".
- Confirmación inmediata al agendar: workflows `Confirmación_cita_inmediata_*` ("Su cita está reservada").
- **Solo_Recordatorios_48_manual** (`9dbf37e2-f03b-4de4-9fa5-30773d2ecca3`): SOLO emergencias. Envía el aviso en el momento en que se agrega al contacto.
  - **Siempre con la fecha de la cita.** Usá el script, nunca un POST a mano:
    `node scripts/ghl/emergencia-48h.mjs 2026-11-30 "Ruben Vera"` (prueba) y después lo mismo con `--confirmar`.
    El script busca la cita de ese día y manda `eventStartTime` con su fecha y hora. Sin eso el WhatsApp sale con la fecha y la hora vacías.
  - Nunca redactes ni envíes mensajes propios a pacientes: solo el workflow que pidan.
  - Si un paciente tiene dos citas el mismo día, se manda un solo aviso, con la hora de la primera: `"Nombre@10:30"`.
- **Solo_Recordatorios_hoy_manual** (`a830a866-4b3a-40e5-8148-41fd2fa63244`): emergencia del mensaje del día ("Confirmo su cita para el día de hoy…"). Mismo script con `--hoy`:
  `node scripts/ghl/emergencia-48h.mjs 2026-12-04 "Jose Pereira" --hoy` (prueba) y después con `--confirmar`.
  Lo necesitan quienes se agregaron al principal por la API o agendaron durante una sesión en curso: no reciben el de las 07:00.
- **CIRUGIAS: los recordatorios los hace el equipo a mano.** No se reportan como faltantes ni se inscriben en ningún workflow de recordatorios.
- Copia en borrador `Recordatorios_48_y_2_horas_antes_v2 (corrige mensaje 07:00)`: solo referencia, no publicar.
- Revisión diaria: tarea programada a las 16:30 (hora de Angelo) que corre `node scripts/ghl/revisar-recordatorios.mjs` y solo informa.
- Mensaje del día de emergencia automático: tarea programada a las 6:05 de Ecuador (8:05 Asunción) que corre `node scripts/ghl/emergencia-hoy-auto.mjs --confirmar`. Inscribe en Solo_Recordatorios_hoy_manual, con la hora de la cita, a quien no recibió el de las 07:00. No cubre citas que empiezan antes de que corra.

## Skills
- `auditoria-citas-ghl`: auditoría de citas por sede (informe HTML + Excel de abandono en `privado/`). Pedido típico: "auditoría de Belgrano, octubre–noviembre, para el cliente".
