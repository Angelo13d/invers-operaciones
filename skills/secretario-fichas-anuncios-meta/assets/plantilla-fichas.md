# <Cliente> · Campaña Formularios · Fichas de anuncios

Actualizado: <AAAA-MM-DD>

## Instrucciones para el agente de Meta

Campaña de <N> anuncios de imagen con formulario instantáneo, en <S> sets de <A> anuncios. Cada anuncio usa su propio formulario (FR01 a FR<NN>). Lo que cambia por anuncio está en su ficha; lo que se repite en todos está en la tabla "Configuración común".

Cómo leer cada ficha:

1. **Nombre del anuncio** = nombre exacto del anuncio en Meta. La imagen en Drive se llama igual + el nombre del concepto (campo Imagen).
2. **Caption** = pegarlo completo en Texto principal, sin cambios.
3. **Título (del anuncio)** = campo Título del anuncio.
4. **UTM** = pegarlo tal cual en Parámetros de URL del anuncio.
5. **Nombre / Título / Descripción del formulario** = campos del formulario instantáneo de ese anuncio.

<Reglas de la nota de la carpeta, si existe: presupuesto, métricas a comparar.>

### Configuración común a los <N> formularios

| Sección del formulario | Campo | Valor |
| --- | --- | --- |
| Tipo de formulario | Tipo | <Más volumen> |
| Información de contacto | Descripción | <A donde te enviamos el recurso> |
| Información de contacto | Preguntas (en este orden) | <1. Nombre completo 2. Teléfono 3. Correo electrónico 4. Cargo 5. Nombre de la empresa> |
| Política de privacidad | Estado | <Off> |
| Mensaje para clientes potenciales | Título | <Gracias te registraste a la lista de espera> |
| Mensaje para clientes potenciales | Descripción | <Aquí abajo tienes un regalo 🎁> |
| Mensaje para clientes potenciales | Acción adicional | <Ir al sitio web> |
| Mensaje para clientes potenciales | Enlace | <https://sitio-del-cliente> |
| Mensaje para clientes potenciales | Llamada a la acción | <🎁Quiero mas clientes> |

### Resumen de anuncios y formularios

Imágenes cargadas en la cuenta publicitaria: <nombre de la cuenta> (<ID sin act_>). Elegir cada imagen por su hash; no volver a subirlas.

| Anuncio | Formulario | Imagen en Drive | Hash de imagen (Meta) |
| --- | --- | --- | --- |
| AD1-SET1-<CL>-<TP> | FR01-<Concepto> | AD1-SET1-<CL>-<TP>-<Concepto>.png | `<hash>` |

---

## Set 1 – <Nombre del set>

### AD1-SET1-<CL>-<TP>

| Campo | Valor |
| --- | --- |
| Nombre del anuncio | AD1-SET1-<CL>-<TP> |
| Imagen | AD1-SET1-<CL>-<TP>-<Concepto>.png |
| Hash de imagen (Meta) | `<hash>` (o "pendiente de subir: motivo") |
| Título (del anuncio) | <Frase que abre curiosidad…> |
| UTM | `utm_source=facebook&utm_medium=paid_social&utm_campaign=<slug>&utm_content=ad1-set1-<cl>-<tp>&utm_term=set1` |
| Nombre del formulario | FR01-<Concepto> |
| Tipo de formulario | <Más volumen> |
| Título (del formulario) | <Si …...> |
| Descripción (del formulario) | <Frase del caption>. <Regístrate para recibir el recurso> |

**Caption (Texto principal):**

<Caption literal, párrafo por párrafo, sin cambios.>
