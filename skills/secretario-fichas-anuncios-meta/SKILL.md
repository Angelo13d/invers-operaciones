---
name: secretario-fichas-anuncios-meta
description: Prepara campañas de Meta Ads de formularios desde una carpeta de Google Drive con imágenes y captions .txt. Renombra las imágenes como ADn-SETn-CLIENTE-TIPO-concepto, arma un documento de fichas (caption, título con curiosidad, UTM, formulario FRnn, configuración común) para el agente que crea la campaña, descarga las imágenes a una carpeta local para arrastrarlas a Meta y anota sus hashes. No crea campañas ni anuncios. Úsala cuando pidan renombrar anuncios en Drive, armar fichas o brief de una campaña de formularios, descargar anuncios de Drive o subirlos a Meta, o digan "igual que con Optimion" para otro cliente, aunque no nombren la skill.
---

# Fichas de anuncios para campañas de formularios en Meta

Convierte una carpeta de Drive con anuncios (imágenes + captions) en:
1. Imágenes renombradas con una nomenclatura que el equipo y el agente de Meta reconocen.
2. Las mismas imágenes descargadas en una carpeta local, con su nombre final, para que el usuario las arrastre a la biblioteca de Meta. Después se anota el hash de cada una.
3. Un documento único de fichas que el agente de Meta puede seguir sin preguntar nada.

El documento lo lee **otro agente** que crea la campaña. Por eso cada valor tiene que estar listo para copiar y pegar en el campo exacto de Meta, sin ambigüedad.

**Límite de esta skill:** prepara el material (imágenes listas para la biblioteca de Meta y documento de fichas), nada más. No crea campañas, conjuntos, anuncios, creativos ni formularios, ni activa nada: eso lo hace el otro agente. Si el usuario pide montar la campaña, recuérdale que esta skill se detiene antes y que eso le toca al otro agente.

## Paso 0 — Datos de la campaña

Antes de tocar nada, pide en **un solo mensaje** lo que falte (lo que el usuario ya dijo no se vuelve a preguntar). Los valores por defecto vienen de la primera campaña hecha con este flujo (Optimion) y sirven cuando el usuario dice "igual que la anterior":

| Dato | Ejemplo / valor por defecto |
| --- | --- |
| Carpeta de Drive | "Anuncios Optimion" |
| Cuenta publicitaria de Meta donde irán las imágenes | se pregunta siempre (lista con `ads_get_ad_accounts`); sirve para indicarle al usuario dónde arrastrarlas y para buscar los hashes después |
| Código del cliente | `OP` |
| Código del tipo de anuncio | `FL` (formulario) |
| Slug de campaña para UTM | `optimion_fase1_formularios` |
| Tipo de formulario | Más volumen |
| Descripción de la sección de contacto | A donde te enviamos el recurso |
| Preguntas de contacto (en orden) | Nombre completo, Teléfono, Correo electrónico, Cargo, Nombre de la empresa |
| Política de privacidad | Off |
| Pantalla final: título | Gracias te registraste a la lista de espera |
| Pantalla final: descripción | Aquí abajo tienes un regalo 🎁 |
| Acción adicional | Ir al sitio web |
| Enlace | sitio del cliente (ej. https://optimion.ai) |
| Llamada a la acción | 🎁Quiero mas clientes |
| Cierre de la descripción del formulario | Regístrate para recibir el recurso |

Respeta los textos fijos del usuario tal cual los escribe (aunque falten tildes); si ves un error, menciónalo en el chat, no lo corrijas por tu cuenta.

## Paso 1 — Encontrar la carpeta (y la cuenta correcta)

El conector de Google Drive trabaja con **una cuenta a la vez**. Busca la carpeta con `search_files`:

```
title contains '<palabra clave>' and mimeType = 'application/vnd.google-apps.folder'
```

- Si hay varias coincidencias (ej. una propia y otra compartida por otra persona), muéstralas con su dueño y pregunta cuál. Por defecto trabaja solo la que pide el usuario y no toques carpetas de terceros.
- Si no aparece, probablemente está en otra cuenta. Ofrece dos salidas: que la compartan como Editor con la cuenta conectada, o que reconecten el conector con la otra cuenta.

## Paso 2 — Renombrar las imágenes

Lista las imágenes de toda la carpeta (incluye subcarpetas de sets):

```
'<folderId>' in ancestors and mimeType contains 'image/'
```

Los archivos suelen llamarse `X.Y - Concepto.png`, donde X = set e Y = anuncio dentro del set. El nombre nuevo es:

```
AD<Y>-SET<X>-<CLIENTE>-<TIPO>-<Concepto>.<ext>
```

Ejemplo: `1.1 - Viernes de nómina.png` → `AD1-SET1-OP-FL-Viernes de nómina.png`

- Quita el prefijo `X.Y - ` (queda redundante con AD/SET).
- La numeración de AD reinicia en cada set (AD1–AD3 por set), salvo que el usuario pida correlativa.
- Si un nombre no trae `X.Y`, deduce el set por la subcarpeta ("Set 2 - …") y pregunta el orden si no es obvio.
- Muestra la tabla actual → nuevo y pide confirmación antes de renombrar; renombrar en Drive afecta lo que ve todo el equipo. Si el usuario ya dio el formato exacto con un ejemplo, puedes aplicarlo directamente.
- Renombra con `update_file` (campo `title`), en paralelo. Confirma con los títulos que devuelve Drive.
- No renombres los `.txt` ni otros archivos salvo que lo pidan.

## Paso 3 — Leer captions y notas

Lista los `.txt` de la carpeta con `snippetVerbosity: "MAX_ALLOWED"`. Para archivos pequeños el `contentSnippet` trae el texto completo; si un caption parece cortado (termina a mitad de frase o es mucho más corto que `fileSize`), léelo con `read_file_content`.

- Empareja cada caption con su imagen por el número `X.Y` o por el concepto.
- Lee también notas como "LEER ANTES DE PUBLICAR": suelen traer reglas de presupuesto o métricas que el agente debe saber.
- El caption va **literal** en el documento: es el Texto principal del anuncio. No corrijas ni reescribas nada (ni una conjugación); solo limpia espacios sobrantes al final de línea.

## Paso 4 — Redactar lo que cambia por anuncio

### Título del anuncio (lo más importante)
Debe abrir un hueco de curiosidad: la persona tiene que sentir que le falta el final de la frase. Basado en la idea central del caption, en ~5–6 palabras, terminado en `…`.

- Funciona: deja una pregunta o una frase incompleta que promete una respuesta. "¿Ganas más pero no se nota?…", "El enemigo no es Meta, es…", "Cobras igual que él, pero…", "Ese paciente "inactivo" te costó…", "La causa de ganar menos aunque factures más es…"
- No funciona: describir el problema de forma cerrada, sin nada que descubrir. "Agenda llena y cuenta vacía…" (el usuario la rechazó: no genera curiosidad), "Manejas tu clínica a ciegas…"
- Clickbait sí; mentiras no. No prometas resultados ni cifras que el caption no dice.

### Título del formulario
Clickbait que conecta con el dolor del caption, en formato "Si…" + `...`. Ej.: "Si pusiste tu precio mirando al de al lado...", "Si 3 cancelaciones por semana te parecen normales..."

### Descripción del formulario
Complementa el título con una frase concreta sacada del caption y **cierra siempre con el CTA** del Paso 0 (por defecto "Regístrate para recibir el recurso"). Evita cierres ambiguos como "Aquí está el diagnóstico".
Ej.: "Su costo no es tu costo. Regístrate para recibir el recurso"

### Nombre del formulario
`FR<nn>-<Concepto>` con numeración secuencial de 2 dígitos en orden SET1-AD1, SET1-AD2… → FR01, FR02…

### UTM
Una cadena por anuncio, en minúsculas:

```
utm_source=facebook&utm_medium=paid_social&utm_campaign=<slug>&utm_content=<adN-setN-cliente-tipo>&utm_term=set<N>
```

Si el cliente ya usa otra convención de UTM, usa la suya.

## Paso 5 — Descargar los anuncios a una carpeta para arrastrarlos a Meta

El usuario sube las imágenes a Meta arrastrándolas. Es lo más rápido y confiable. Tu trabajo es dejarle una carpeta en su computadora con las imágenes exactas y con su nombre final, abrírsela, y después anotar los hashes. Hazlo después de renombrar, así el nombre en Meta coincide con el de Drive y con la ficha.

1. **Descargar.** Llama `download_file_content` con el id de cada imagen, en paralelo. El resultado no trae base64 en el chat: muestra la imagen y una línea `[Image: source: <ruta>]` con el archivo ya guardado en disco.
2. **Armar la carpeta.** Copia cada archivo de esa ruta con su nombre final (`AD1-SET1-OP-FL-Viernes de nómina.png`) a `docs/<cliente>-imagenes-meta/` dentro del proyecto, una carpeta fácil de encontrar. Si ya existe con imágenes de una corrida anterior, avisa antes de reemplazarlas.
3. **Verificar.** El tamaño de cada copia tiene que ser igual al `fileSize` que reporta Drive: así sabes que es el original y no una versión recomprimida. Si alguna no coincide o falta, vuelve a descargarla.
4. **Entregar.** Abre la carpeta con `reveal_path` y dale al usuario las instrucciones cortas:
   - Administrador de anuncios → cuenta **<cuenta del Paso 0>** → **Biblioteca de contenido multimedia**.
   - Seleccionar todas las imágenes de la carpeta y arrastrarlas.
   - No cambiarles el nombre, porque los hashes se buscan por nombre.
   - Avisar cuando terminen de subir.
5. **Anotar los hashes.** Cuando el usuario avise, busca las imágenes con `ads_get_ad_images` en esa cuenta, filtrando por el código (ej. `OP-FL`). Meta puede agregar sufijos al nombre (ej. `.png_105`), así que empareja por el prefijo `ADn-SETn-CLIENTE-TIPO`. Pon cada hash en la ficha (fila "Hash de imagen (Meta)") y en la tabla resumen. Si alguna no aparece, no la des por subida: márcala "pendiente de subir" y dile al usuario cuál falta.

Lo que ya se probó y **no** funciona (no lo intentes):
- **Enlaces de Drive:** Meta rechaza `drive.google.com` y no logra descargar de `drive.usercontent.google.com`, aunque el archivo sea público.
- **Compartir archivos con "cualquiera con el enlace":** el conector de Drive puede dar ese permiso pero no quitarlo, y la imagen quedaría pública.
- **Cargador interactivo de Meta** (`ads_creative_upload_media` con `LOCAL_FILE`): no se muestra en Claude Code.

Solo si el usuario pide expresamente que lo subas tú: prueba `ads_create_upload_url` con una imagen; si responde "being gradually rolled out", todavía no está activa y vuelves a la carpeta para arrastrar. Claude en Chrome con `file_upload` también sirve, si la extensión está conectada.

## Paso 6 — El documento

Estructura (plantilla completa en `assets/plantilla-fichas.md`):

1. **Instrucciones para el agente de Meta**: qué es la campaña (n.º de anuncios, sets, un formulario por anuncio), cómo leer cada ficha (qué campo de Meta recibe cada valor) y las reglas de la nota de la carpeta.
2. **Configuración común** a todos los formularios (tabla Sección | Campo | Valor).
3. **Resumen**: tabla Anuncio | Formulario | Imagen en Drive | Hash de imagen (Meta), más una línea con la cuenta publicitaria donde quedaron las imágenes.
4. **Un bloque por set**, y dentro una ficha por anuncio: `### AD1-SET1-OP-FL`, tabla Campo | Valor (Nombre del anuncio, Imagen, Hash de imagen (Meta), Título del anuncio, UTM, Nombre del formulario, Tipo de formulario, Título del formulario, Descripción del formulario) y debajo **Caption (Texto principal):** con el caption literal.

Entrega en dos formatos:
- **Claude Doc** (si hay conector de docs), para revisar, comentar y compartir por link. Llénalo sección por sección.
- **Archivo `.md` local**, escrito por ti a partir de la plantilla (no con la exportación del doc). La exportación escapa los guiones bajos (`utm\_source`) y el agente copiaría los UTM rotos. En el `.md` cada UTM va entre comillas invertidas. Guárdalo en la carpeta `docs/` del proyecto con un nombre tipo `<cliente>-fichas-anuncios-formularios.md` y envíaselo al usuario.

## Paso 7 — Cierre

En el chat, en pocas líneas:
- Qué se renombró (cantidad) y dónde quedó el documento (link + ruta del `.md`).
- La carpeta local con las imágenes listas para arrastrar y a qué cuenta van. Si el usuario ya las subió: cuántas tienen hash en las fichas (verificado con `ads_get_ad_images`) y cuáles faltan.
- Avisos que el agente o el usuario deben saber. Por ejemplo: Meta suele exigir un enlace de política de privacidad para publicar formularios instantáneos, así que "Off" puede no ser posible.
- Que los títulos y textos de formulario son propuestas a revisar antes de publicar.
