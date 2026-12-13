# Tests C1 AGE · Administrativo del Estado

Aplicación web (PWA) de tests y supuestos prácticos para preparar el ingreso libre en el
**Cuerpo General Administrativo de la Administración del Estado (subgrupo C1)**, con el
programa de la convocatoria 2026: **45 temas en 6 bloques**.

Pensada para usarla desde el móvil o la tablet (Android e iPhone), sin registro y sin
conexión tras la primera visita. Cada dispositivo guarda su propio progreso.

## Qué incluye

- **Banco de preguntas originales**: 20 por tema (900), con explicación y fuente normativa.
- **10 supuestos prácticos** originales de 20 preguntas (bloques II a V), como la segunda
  parte del examen.
- **Examen oficial anterior**: cuestionario modelo A del 23/05/2026 (convocatoria 2025),
  87 preguntas con la plantilla definitiva del INAP (primera parte sin las anuladas y
  Supuesto I). Total de la app: **1.187 preguntas**.
- **Practicar por bloque o tema**, test aleatorio, repaso de fallos y favoritas.
- **Simulacro oficial**: 70 preguntas (40 de los bloques I–V + 30 de informática) y un
  supuesto de 20, en 100 minutos, con penalización de 1/3 por fallo y nota neta por partes.
- **Temario 2026** completo y **estadísticas** de progreso por bloque.

## Cómo usarla

Abre la web publicada con GitHub Pages desde el móvil. Para instalarla como app:
en Android/Chrome, menú ⋮ → «Instalar aplicación»; en iPhone/Safari, Compartir →
«Añadir a pantalla de inicio».

## Estructura

```
index.html            Página principal
css/styles.css        Estilos (móvil primero, modo oscuro automático)
js/app.js             Lógica de la aplicación (sin dependencias)
data/temario.json     Programa oficial: 6 bloques, 45 temas
data/banco.json       Banco de preguntas originales
data/supuestos.json   Supuestos prácticos
data/examen-oficial.json  Examen oficial anterior (si está disponible)
docs/temario.md       Temario en texto
docs/fuentes.md       Fuentes y notas sobre el material
tools/validar.py      Validador del banco de preguntas
sw.js                 Service worker (uso sin conexión)
manifest.webmanifest  Manifiesto PWA
```

## Formato de las preguntas

```json
{
  "id": "B1-T1-Q01", "bloque": 1, "tema": "1.1",
  "pregunta": "…", "opciones": ["…", "…", "…", "…"], "correcta": 0,
  "explicacion": "…", "fuente": "CE, art. 53", "dificultad": "media"
}
```

Para ampliar el banco, añade preguntas a `data/banco.json` respetando el formato y ejecuta
`python3 tools/validar.py` antes de publicar.

## Aviso

Material de estudio **no oficial**, elaborado a partir del programa de la convocatoria y de
la normativa vigente. Las preguntas originales pueden contener errores: contrasta siempre
las respuestas con el BOE, la legislación consolidada y las bases de la convocatoria.
La legislación aplicable en el examen es la vigente en la fecha de su celebración.
