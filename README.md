# Rango Fit

App web instalable (PWA) para registrar entrenamientos de gimnasio y ver tu rango de fuerza por músculo (Hierro → Leyenda), con exportación del día para un entrenador IA.

Abre la app en el teléfono y elige "Instalar app" / "Añadir a pantalla de inicio". Los datos se guardan solo en tu dispositivo (localStorage).

## Desarrollo

La app es un único `index.html` (núcleo puro + interfaz) más `sw.js` (caché sin conexión). Sirve la carpeta con cualquier servidor estático, por ejemplo `python3 -m http.server 8765 --bind 127.0.0.1`.

Tests (sin dependencias, solo Node): `node tests/run.js` o `tests/check.sh`. Cubren el núcleo (1RM, rangos, metas, importación, exportaciones, parser del entrenador), `normalize()` con datos antiguos/actuales/basura y la sintaxis de los scripts y de `sw.js`.

Para que los tests corran antes de cada `git push`, activa el hook del repositorio una vez:

```
git config core.hooksPath .githooks
```

Al cambiar la app, sube el nombre de la caché (`CACHE`) en `sw.js`.
