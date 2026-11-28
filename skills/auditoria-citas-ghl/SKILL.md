---
name: auditoria-citas-ghl
description: Arma la auditoría de citas de una sede o clínica que usa GHL / SmartInvers CRM (Capilea Asunción, Belgrano, Ramos, Microcentro, Caballito, Dra. Diana Ulloa, etc.) con el formato de informe de Invers - asistencia a evaluaciones, espera, horarios, motivos de faltas, recordatorios, embudo de leads por canal, agenda, ventas, asistencia semanal y pacientes que abandonaron el tratamiento (con Excel para llamar). Úsala cuando pidan "auditoría", "auditoría de citas/valoraciones/evaluaciones", "el reporte como el de Asunción", "cómo viene la asistencia de X", "quiénes abandonaron el tratamiento" o "lo mismo para otra sede", aunque no nombren la skill.
---

# Auditoría de citas para clínicas en GHL

Produce, para una subcuenta de GHL:
1. `metricas.json` con todos los números (lo calcula un script, no a mano).
2. Un informe HTML con el formato de Invers, publicado como Artifact.
3. Un Excel con los pacientes que abandonaron el tratamiento, con teléfono y columnas para anotar llamadas.

Todo es de solo lectura: **nunca** envíes mensajes, ni agregues o saques contactos de workflows, ni cambies citas.

## 0. Antes de empezar: qué preguntar (una sola vez)
Si falta alguno de estos datos, preguntalo todo junto en un solo mensaje:
- **Sede** (nombre corto en mayúsculas, ej. `ASUNCION`, `BELGRANO`) y que su token esté en el `.env` del proyecto como `GHL_<SEDE>_TOKEN` y `GHL_<SEDE>_LOCATION`. Si el usuario pega un token en el chat, guardalo en el `.env` y decile que lo cambie en GHL cuando pueda.
- **Periodo**: por defecto, desde el día 1 del mes anterior hasta hoy, con foco en el mes actual.
- **Quién lo va a leer**: el cliente (clínica) o el equipo interno. Para el cliente, los problemas internos de Invers (un workflow que falló, errores de configuración) se cuentan en positivo: "detectado y corregido / mejora en marcha", sin cifras de fallas propias. Para uso interno, se cuentan crudos.
- **Nombres de pacientes**: el informe NO lleva nombres. La lista con nombres y teléfonos va solo en el Excel.

## 1. Descargar los datos
Desde el repo `C:/PROYECTOS/2026/INVERS/invers-operaciones` (donde está el `.env` con los tokens por sede):
```
node <skill>/scripts/recolectar.mjs --sede ASUNCION --desde 2026-10-01 --hasta 2026-12-31 --out data/auditorias/asuncion
```
`--hasta` debe incluir ~5 semanas a futuro para la agenda. Tarda unos minutos (exporta todos los mensajes). `data/` está en `.gitignore`: ahí quedan datos de pacientes, no se suben.

## 2. Calcular métricas
```
node <skill>/scripts/analizar.mjs --dir data/auditorias/asuncion --telefonos
```
Revisá la salida antes de escribir nada:
- **Calendarios**: los marcados `[EVAL]` son evaluaciones (primera cita). Si la sede llama distinto a sus valoraciones, pasá `--eval "REGEX"`. Los `[excluido]` (controles, cirugías) no cuentan como tratamiento para el abandono; ajustá con `--excluir`.
- **Plantillas automáticas**: confirmá que el texto del aviso de 48 h y del mensaje del día coincida con `--r48` y `--rhoy` (por defecto los de Capilea: "Le recordamos su cita" y "día de hoy"). Si la sede usa otros textos, volvé a correr con los correctos; si no, los porcentajes de recordatorios salen en 0.
- **Primeros mensajes de "WhatsApp directo"**: si alguno es el mensaje prellenado del botón de la página, esos leads son de la página. Mencionalo en la nota del canal.
- Revisá en `references/criterios.md` cómo se calcula cada número.

## 3. Escribir el informe
Usá `assets/ejemplo-auditoria.html` como molde: copiá su CSS, su estructura de secciones numeradas y su tono, y reemplazá **todos** los números y textos con los de `metricas.json`. Las gráficas ya vienen listas en `agenda.graficaMes` y `agenda.graficaAgenda` (SVG que usa las variables de color del CSS): pegalas tal cual dentro de `<div class="chart">`.

Secciones (omití la que no tenga datos y renumerá):
1. Resumen: 3 cifras grandes, 3 causas principales y "lo que sí funciona".
2. Lo que muestran los números: asistencia por espera (barras), mes a mes y otros factores (hora, día, quién agenda, profesional).
3. Citas del mes por día (gráfica).
4. Agenda de las próximas semanas (gráfica + tabla por semana).
5. De dónde salen las citas (por canal).
6. De lead a cita (embudo, por canal, dónde se quedan, conclusiones, qué haría).
7. Ventas registradas.
8. Recordatorios (cobertura y mejoras).
9. Por qué no llegan o cancelan (motivos, ejemplos parafraseados, nunca textuales con datos personales).
10. Seguimiento después de no llegar.
11. Pacientes que abandonaron el tratamiento (solo estadística, sin nombres: la lista va en el Excel).
12. Asistencia de las últimas semanas (tabla `semanal`), si el usuario la pide o si muestra una tendencia clara.
13. Plan de corrección (Clínica / Invers).
14. Cómo vamos a medir (indicador, hoy, meta) y lista rápida de la semana.

Reglas de redacción: español neutro rioplatense/latino según la sede, frases cortas, cada número con su base ("de 109", "en noviembre"). Nada de nombres de pacientes en el HTML.

Guardá el HTML en `clientes/<cliente>-<sede>/auditoria-<tema>-<sede>.html` (ej. `clientes/capilea-belgrano/`) y publicalo con la herramienta Artifact (icono `chart`). Si ya existe una auditoría de esa sede publicada en esta conversación, republicá el mismo archivo para conservar el enlace.

## 4. Excel de abandono
```
python <skill>/scripts/excel_abandono.py data/auditorias/asuncion/metricas.json privado/<cliente>-<sede>/pacientes-abandonaron-tratamiento-<sede>.xlsx
```
Si falta `openpyxl`, instalalo con `pip install openpyxl`. El Excel va siempre en `privado/` (no se sube a git). Entregá el archivo con SendUserFile y abrí la carpeta si el usuario lo pide.

## 5. Cierre
Hacé commit del HTML en una rama `auditoria/<cliente>-<sede>` (nunca del Excel ni de `data/`) si el usuario lo aprueba.

Decile al usuario, en pocas líneas: los 4 o 5 hallazgos principales, el enlace del informe, dónde quedó el Excel y qué datos son aproximados (motivos y canal se clasifican por palabras clave). Recordale que el Artifact es privado hasta que lo comparta y que el Excel tiene datos personales.

## Agregar una sede nueva
1. En GHL de la subcuenta: Configuración → Integraciones privadas → crear token con permisos de lectura de calendarios, contactos, conversaciones, oportunidades y usuarios.
2. Agregar al `.env`:
   ```
   GHL_BELGRANO_TOKEN=pit-...
   GHL_BELGRANO_LOCATION=<ID de la subcuenta>
   ```
3. Pedir: "auditoría de Belgrano".
