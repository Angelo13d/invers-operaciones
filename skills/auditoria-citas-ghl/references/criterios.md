# Cómo se calcula cada número (metricas.json)

Todas las fechas y horas se convierten a la zona horaria de la subcuenta (`zona`).

## Evaluaciones (`evaluaciones`)
- **Evaluación**: cita de un calendario cuyo nombre coincide con `--eval` (por defecto CONSULT|VALORA|EVALUA), que ya pasó y que empieza desde `desde`.
- **Resultado**: `showed` = asistió, `noshow` = no llegó, `cancelled` = canceló, cualquier otro estado = sin marcar.
- **Espera**: días de calendario entre el día en que se creó la cita y el día de la cita. "Mismo día" = 0.
- **Quién agenda**: `createdBy.source` de GHL. contactdetails_page / calendar_page / mobile_app = Equipo; conversations_ai = Asistente digital; third_party = Integración.
- **Recordatorios**: un mensaje de workflow que contiene el texto `--r48` (o `--rhoy`) y la fecha de la cita escrita como "27 de noviembre". El aviso de 48 h se mide solo en citas agendadas con más de 2 días (regla: si agenda con 2 días o menos, ya recibió la confirmación al agendar).
- **Perdidas**: no llegó + canceló. **Reagendó**: tiene otra cita creada después y con fecha posterior.
- **Seguimiento a quien no llegó**: mensaje con el texto `--noshow` entre 2 h antes y 5 días después de la cita.

## Motivos (`motivos`)
Mensajes entrantes del paciente desde que agendó hasta 4 días después de la cita, clasificados por palabras clave (trabajo, viaje, salud, precio, lluvia, olvido, pedido de reagendar). Si escribió sin motivo reconocible: "Escribió pero no dio motivo"; si confirmó y no vino: "Confirmó el recordatorio y no llegó". Es aproximado: revisá los `ejemplosMotivos` antes de citarlos y parafraseá.

## Asistencia semanal (`semanal`)
Semanas de lunes a sábado, últimas 6 incluida la actual. `pctAsistencia` = asistió / (asistió + no llegó), sin canceladas. La semana actual puede tener citas sin marcar.

## Agenda (`agenda`)
Citas activas (no canceladas) por día; evaluaciones en azul, el resto en gris. `semanas` cuenta por semana (lunes a domingo). `ultimaEvaluacionAgendada` es la evaluación futura más lejana.

## Leads (`leads`)
- **Persona nueva del mes**: su primer mensaje entrante cae en el mes de foco y no tenía citas creadas antes.
- **Canal**: por el primer mensaje. Respuesta a un envío masivo de los 7 días previos = "Respuesta a envío masivo" (se reporta aparte, suele traer contestadores automáticos); `wamo/status` = anuncio en estados; `Headline` = anuncio de Meta a WhatsApp; "sitio web/página web" = Página web; Instagram/Facebook DM por tipo de mensaje; el resto WhatsApp directo.
- **Contestó**: escribió algo después de la primera respuesta. **Recibió horarios**: después de contestar, recibió un mensaje con horarios u horas concretas. **Agendó**: tiene una cita creada desde su primer mensaje.
- **Dónde se quedan**: para quienes no agendaron, la primera condición que se cumple en este orden: sin respuesta, no contestó la primera respuesta, recibió horarios, preguntó precio, dejó a mitad.

## Ventas (`ventas`)
Oportunidades con estado `won`, agrupadas por el mes de `lastStatusChangeAt`. Si `mesConMonto` es 0, el equipo no carga montos: decilo como hallazgo.

## Abandono (`abandono`)
- **Tratamiento**: calendarios que no son evaluación y no coinciden con `--excluir`.
- Paciente que asistió al menos a 1 sesión de tratamiento, sin ninguna cita futura activa, sin citas en los últimos 7 días, y con más de `--abandono-dias` (35) desde su última sesión o cuya última cita terminó en falta/cancelación.
- **Seguimiento**: mensajes después de su última cita: respondió / se le escribió sin respuesta / sin mensajes.
- El historial empieza en `desde`: un paciente que venía de antes puede tener más sesiones. Alguno puede haber terminado su plan: el equipo lo confirma al llamar.
