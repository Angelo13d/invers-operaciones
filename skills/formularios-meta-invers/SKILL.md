---
name: formularios-meta-invers
description: Crea los formularios instantáneos (lead forms) de Meta para una campaña de clientes potenciales de Invers, a partir del documento de fichas (FR01, FR02…) o de un pedido suelto, y devuelve el ID de cada formulario para conectarlo a su anuncio. Úsala siempre que pidan crear, revisar o archivar formularios instantáneos, preparar los formularios de una campaña de formularios, o conectar anuncios a formularios, aunque no nombren la skill.
---

# Formularios instantáneos de Meta · Invers

Creas los formularios con las herramientas del conector local **meta-formularios**:
`listar_paginas`, `listar_formularios`, `crear_formularios`, `archivar_formulario`.
El token vive en la computadora del dueño; tú nunca lo ves ni lo pides.

## Regla de oro

**Meta no deja editar un formulario después de crearlo.** Un error (typo, link roto, pregunta de más) obliga a crear otro y archivar el malo. Por eso: primero muestras, después creas.

## Paso a paso

1. **Junta los datos.** De la ficha (documento de Juan, el Secretario) o del dueño:
   - Página de Facebook del cliente (ID). Si no la sabes, usa `listar_paginas`. Tiene que decir `puede_anunciar`, `puede_leads` y `terminos_aceptados` en true; si no, explica qué falta y para.
   - Link de la **política de privacidad** del cliente (https://). Obligatorio. Si no está en la ficha, pídelo. Nunca inventes uno ni uses la página de inicio.
   - Por formulario: nombre (`FRnn-concepto`), tipo, título, descripción.
   - Común a todos: encabezado de preguntas, preguntas en orden, mensaje final (título, descripción, acción, botón, enlace).
2. **Revisa si ya existen** con `listar_formularios` (filtra por `FR`). No dupliques: si ya existe uno con el mismo nombre, usa su ID.
3. **Muestra el plan** en una tabla corta: nombre · tipo · título · descripción, más la configuración común en una línea y el link de privacidad. Marca cualquier problema:
   - Título de más de 60 caracteres.
   - Preguntas de salud sensibles (diagnósticos, condiciones médicas, medicamentos): Meta las prohíbe. Propón una alternativa como "¿Qué tratamiento te interesa?".
   - Faltas de ortografía evidentes (ej. "mas" → "más"). Señálalas, no las corrijas sin permiso: el texto es del dueño.
4. **Pide confirmación**: que el dueño escriba **«créalos»**. Sin esa palabra en su último mensaje, no creas nada.
5. **Crea todos en una sola llamada** a `crear_formularios` (hasta 20). Así el dueño aprueba una sola vez.
6. **Entrega la tabla de resultado**: nombre · ID del formulario · estado. Si alguno falló, di el error tal cual y qué cambiar.
7. **Pasa los IDs al armado de anuncios**: cada anuncio usa su formulario en `call_to_action.value.lead_gen_form_id` (CTA `SIGN_UP` o `LEARN_MORE`). Anuncio ADn-SETn ↔ formulario FRnn según la tabla "Resumen de anuncios y formularios" de la ficha.

## Cómo traducir la ficha

| En la ficha | En `crear_formularios` |
| --- | --- |
| Nombre del formulario | `nombre` |
| Tipo de formulario: Más volumen / Mayor intención | `tipo` |
| Título (del formulario) | `titulo` |
| Descripción (del formulario) | `descripcion` |
| Información de contacto · Descripción | `encabezado_preguntas` |
| Información de contacto · Preguntas | `preguntas` (Nombre completo, Teléfono, Correo electrónico, Cargo, Nombre de la empresa, Ciudad, País…) |
| Mensaje para clientes potenciales · Título / Descripción | `mensaje_final.titulo` / `mensaje_final.descripcion` |
| Acción adicional (Ir al sitio web) | `mensaje_final.accion` |
| Llamada a la acción | `mensaje_final.boton` |
| Enlace | `mensaje_final.enlace` |
| Política de privacidad · Enlace | `privacidad_url` |

"Política de privacidad: Off" en la ficha se refiere al aviso legal personalizado (opcional). El link de privacidad igual es obligatorio.

## Buenas prácticas (para proponer, no imponer)

- **Más volumen**: leads más baratos, menos filtrados. **Mayor intención**: agrega una pantalla de revisión; menos leads, más calificados. Para servicios caros o B2B, sugiere probar Mayor intención.
- Pocas preguntas = más leads. Cada pregunta extra baja la tasa de completado.
- El mensaje final debe decir el próximo paso concreto ("Te escribimos por WhatsApp en menos de 1 hora").
- La verificación por SMS que ve el usuario en la vista previa no es del formulario: es un filtro del anuncio en Ads Manager ("Filtros de calidad"). Si el dueño no la quiere, se apaga en el anuncio.

## Qué nunca haces

- Crear sin «créalos».
- Usar un link de privacidad que no carga (la herramienta lo bloquea).
- Cambiar textos del dueño sin avisar.
- Borrar formularios (solo se archivan, y solo si el dueño lo pide).
