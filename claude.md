# CLAUDE.md - Moodle GIFT Viewer

## Descripción del proyecto

Visor y editor de preguntas en formato GIFT para Moodle. Lee el GIFT como el importador de Moodle, avisa de lo que Moodle rechazaría o importaría mal, muestra el contenido multilingüe (mlang) por idioma y exporta sin perder datos.

**URL de producción:** https://jlmirallesb.github.io/Moodle_GIFT_viewer/

Será la pantalla de revisión de la skill `moodle-aules` (fase en que José Luis elige y retoca las preguntas). La verdad sobre si un archivo es válido la tiene el validador en Python de la skill; el visor no debe enseñar como roto lo que Moodle importa bien, ni al revés, ni perder datos al exportar.

## Stack

- HTML5 + CSS3 + JavaScript (ES2020) en un único `index.html`, sin dependencias, sin npm y sin CDN.
- Pruebas con node (sin dependencias): `node tests/run-tests.mjs`.

## Estructura de index.html (≈ 3610 líneas)

| Sección | Líneas aprox. | Contenido |
|---|---|---|
| CSS | 7-1253 | Estilos, tema oscuro, responsive; al final, los de la revisión de 2026 (avisos, carga, edición) |
| HTML | 1255-1340 | Cabecera, entrada, selector de idioma y filtro, exportación |
| `GiftCore` | 1343-2120 | Núcleo sin DOM, entre `/* GIFT-CORE:BEGIN` y `/* GIFT-CORE:END */` |
| Traducciones | 2122-2725 | `translations` (es, ca, en) y `moreTranslations`, que se fusiona encima |
| Interfaz | 2729-3608 | Estado, carga, edición, exportación y pintado |

## GiftCore (núcleo)

Reproduce `qformat_gift::readquestion` y `qformat_default::readquestions/importprocess` de Moodle (rama main, 28/11/2026), con sus rarezas: escapes `\: \# \= \{ \} \~ \n` y `\\`; primera `{` y primera `}`; feedback general tras el último `####`; tipo en el orden de Moodle (descripción, ensayo, numérica `#`, opción múltiple `~`, emparejamiento `=` y `->`, V/F `T|TRUE|F|FALSE` en mayúsculas, respuesta corta); pesos `%n%` con la lista cerrada de fracciones (tolerancia 0,00001); `empty()` de PHP (`{#0}` y `{0}` se quedan sin respuestas).

Funciones principales:
- `parseFile(texto)` → `{ blocks, tail, eol, languages, outcome }`. Cada bloque guarda su texto original (`raw`), las líneas en blanco anteriores (`gap`) y la pregunta leída (`q`), o `null` si solo tiene comentarios.
- La pregunta usa los nombres de Moodle: `qtype`, `name`, `named`, `questiontext`, `questiontextformat`, `generalfeedback`, `single`, `answers` (`text`, `fraction`, `feedback`, `weight`…), `subquestions`, `correctanswer`, `feedbackwrong`/`feedbackright`, `idnumber`, `tags`, `category`, `hole` (`textBefore`/`textAfter`). Más `errors` y `warnings` con códigos (los de Moodle cuando existen: `braceerror`, `invalidgradequestion`, `fractionsnomax`…).
- `importOutcome(preguntas)` → `completa`, `ninguna` (con «Parar si hay error») o `parcial`.
- `writeQuestion(q)` escribe una pregunta como `writequestion` de Moodle (con `repchar`), sin inventar títulos. `exportFile(doc)` saca los bloques sin tocar tal cual y los editados reescritos.
- `mlang.filter(texto, idioma, modo)`: modo `multilang2` (`{mlang xx}`, listas `ca,ca_valencia`, `other`, sin nada si no hay coincidencia) o `nucleo` (`<span lang class="multilang">`, idioma padre → `en` → primer bloque). `mlang.replaceLanguage` y `editableByLanguage` para editar un idioma sin tocar los demás.
- `decodeFragment`/`encodeFragment`: GIFT en la URL como `#gift=<base64url(zlib)>` (lo mismo que `base64.urlsafe_b64encode(zlib.compress(…))` en Python).

## Interfaz

- Estado: `doc` (resultado de `parseFile`), `selectedContentLanguage`, `questionLanguageOverrides` (por índice de bloque), `mlangMode`.
- Al editar, la pregunta se reescribe con `writeQuestion` y se vuelve a leer (`commit`): lo que se ve es lo que importaría Moodle desde el archivo exportado.
- Campos de texto con `field(bi, ruta)`, `startEdit`, `saveField`; rutas como `questiontext`, `answers.2.feedback`, `subquestions.0.answer`.
- «⌨️ Código» edita el GIFT de un bloque; borrar deja la pregunta tachada con «Deshacer».
- Carga: pegar, «Abrir archivo» o arrastrar (UTF-8 estricto, avisa si no lo es), `#gift=…` en la URL, o un `index.html` local con el GIFT ya dentro del `<textarea id="giftInput">` (se lee al abrir).
- Descarga en `.txt`, como exporta Moodle.

## Pruebas

`tests/casos-gift.json` es un juego de casos en formato neutro (lo usará también el validador en Python de la skill): GIFT de entrada y lo que hace Moodle (tipo, textos, fracciones, errores, avisos, resultado de la importación), más casos de filtros mlang, de edición por idioma y de `#gift=`. `tests/run-tests.mjs` los pasa contra el `GiftCore` de `index.html`, comprueba que exportar sin cambios devuelve el archivo tal cual y que escribir y volver a leer cada pregunta da lo mismo. `--viejo` pasa los casos por el lector anterior (etiqueta `antes-arreglos-2026-11-28`).

Antes de dar un cambio por bueno: las pruebas y, además, abrirlo en el navegador (`python3 -m http.server` en la carpeta y `http://127.0.0.1:8000/`).

## Convenciones

- camelCase; textos de la interfaz siempre en `translations` / `moreTranslations` (es, ca, en).
- Todo texto que viene del GIFT pasa por `escapeHtml()`; el HTML de las preguntas no se maqueta (se ve como texto).
- Si se toca el núcleo, añadir antes el caso a `tests/casos-gift.json`, con lo que hace Moodle según su código.
- Temas: `light`, `dark`, `system`; los estilos oscuros con `[data-theme="dark"]`.

## Licencia

Código AGPL v3 (`LICENSE`) y contenidos CC BY-SA 4.0 (`LICENSE-CONTENIDOS`). José Luis Miralles Bono.
