"""Excel con los pacientes que abandonaron el tratamiento, a partir de metricas.json.

Uso:
    python <skill>/scripts/excel_abandono.py data/auditorias/asuncion/metricas.json docs/pacientes-abandonaron-<sede>.xlsx

Hoja "Resumen" con conteos por fórmula y hoja "Pacientes" con un paciente por fila,
más dos columnas amarillas para que la recepción anote las llamadas.
"""
import datetime
import json
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

met = json.load(open(sys.argv[1], encoding="utf8"))
out = sys.argv[2]
ab = met["abandono"]
hoy = datetime.date.fromisoformat(met["hoy"])
d = lambda s: datetime.date.fromisoformat(s) if s else None
orden = {"No llegó": 0, "Canceló": 1, "Asistió y no volvió": 2}
filas = sorted(ab["lista"], key=lambda x: (orden.get(x["comoTermino"], 9), -x["diasSinVenir"]))

F = "Arial"
wb = Workbook()
ws = wb.active
ws.title = "Pacientes"
hdr = ["Paciente", "Teléfono", "Tratamiento", "Sesiones asistidas", "Primera sesión", "Última sesión",
       "Cita a la que faltó o canceló", "Cómo terminó", "Días sin venir", "Seguimiento",
       "Último mensaje del paciente", "Escribió en las últimas 2 semanas", "Llamado (Sí/No)", "Resultado de la llamada"]
linea = Side(style="thin", color="D9D4CA")
for i, h in enumerate(hdr, 1):
    c = ws.cell(1, i, h)
    c.font = Font(name=F, bold=True, color="FFFFFF")
    c.fill = PatternFill("solid", fgColor="171614")
    c.alignment = Alignment(wrap_text=True, vertical="center")
for r, x in enumerate(filas, 2):
    ult = d(x["ultimoMensaje"])
    valores = [x["paciente"], x.get("telefono", ""), x["tratamiento"], x["sesiones"], d(x["primera"]), d(x["ultimaSesion"]),
               d(x["ultimaCita"]) if x["ultimaCita"] != x["ultimaSesion"] else None, x["comoTermino"], x["diasSinVenir"],
               x["seguimiento"], ult, "Sí" if ult and (hoy - ult).days <= 14 else "No"]
    for i, v in enumerate(valores, 1):
        c = ws.cell(r, i, v)
        c.font = Font(name=F)
        c.border = Border(bottom=linea)
        if isinstance(v, datetime.date):
            c.number_format = "dd/mm/yyyy"
    for i in (13, 14):
        c = ws.cell(r, i)
        c.fill = PatternFill("solid", fgColor="FFFF00")
        c.font = Font(name=F)
        c.border = Border(bottom=linea)
for i, w in enumerate([28, 16, 16, 11, 13, 13, 16, 18, 10, 28, 16, 14, 12, 30], 1):
    ws.column_dimensions[get_column_letter(i)].width = w
ws.row_dimensions[1].height = 32
ws.freeze_panes = "B2"
n = len(filas) + 1
ws.auto_filter.ref = f"A1:{get_column_letter(len(hdr))}{max(n, 2)}"

rs = wb.create_sheet("Resumen")
def put(r, c, v, b=False, fmt=None):
    x = rs.cell(r, c, v)
    x.font = Font(name=F, bold=b)
    if fmt:
        x.number_format = fmt
put(1, 1, f"Pacientes que abandonaron el tratamiento · {met['clinica']}", True)
put(2, 1, f"Fuente: SmartInvers CRM al {met['hoy']}. Criterio: asistieron al menos a 1 sesión de tratamiento, sin cita agendada y con más de 35 días sin venir (o última cita con falta o cancelación).")
put(4, 1, "Indicador", True); put(4, 2, "Pacientes", True); put(4, 3, "%", True)
items = [("Total", f"=COUNTA(Pacientes!A2:A{n})"),
         ("No llegó a su última cita", f'=COUNTIF(Pacientes!H2:H{n},"No llegó")'),
         ("Canceló su última cita", f'=COUNTIF(Pacientes!H2:H{n},"Canceló")'),
         ("Asistió y no volvió a agendar", f'=COUNTIF(Pacientes!H2:H{n},"Asistió y no volvió")'),
         ("Dejaron tras 1 sola sesión", f"=COUNTIF(Pacientes!D2:D{n},1)"),
         ("36 a 45 días sin venir", f'=COUNTIFS(Pacientes!I2:I{n},">=36",Pacientes!I2:I{n},"<=45")'),
         ("46 a 60 días sin venir", f'=COUNTIFS(Pacientes!I2:I{n},">=46",Pacientes!I2:I{n},"<=60")'),
         ("61 a 75 días sin venir", f'=COUNTIFS(Pacientes!I2:I{n},">=61",Pacientes!I2:I{n},"<=75")'),
         ("Más de 75 días sin venir", f'=COUNTIF(Pacientes!I2:I{n},">75")'),
         ("Respondieron después de dejar", f'=COUNTIF(Pacientes!J2:J{n},"Respondió")'),
         ("Se les escribió, sin respuesta", f'=COUNTIF(Pacientes!J2:J{n},"Se le escribió, sin respuesta")'),
         ("Sin mensajes", f'=COUNTIF(Pacientes!J2:J{n},"Sin mensajes")'),
         ("Escribieron en las últimas 2 semanas", f'=COUNTIF(Pacientes!L2:L{n},"Sí")'),
         ("Ya llamados", f'=COUNTIF(Pacientes!M2:M{n},"Sí")')]
for t in sorted({x["tratamiento"] for x in filas}):
    items.append((f"Tratamiento: {t}", f'=COUNTIF(Pacientes!C2:C{n},"{t}")'))
for i, (lab, f) in enumerate(items, 5):
    put(i, 1, lab, i == 5)
    put(i, 2, f, i == 5)
    put(i, 3, f"=IF($B$5=0,0,B{i}/$B$5)", False, "0%")
put(len(items) + 6, 1, 'Las columnas amarillas "Llamado (Sí/No)" y "Resultado de la llamada" de la hoja Pacientes son para que la recepción las complete.')
rs.column_dimensions["A"].width = 42
rs.column_dimensions["B"].width = 12
rs.column_dimensions["C"].width = 8
wb.move_sheet("Resumen", offset=-1)
wb.calculation.fullCalcOnLoad = True
wb.save(out)
print(f"Listo: {out} · {len(filas)} pacientes")
