#!/bin/sh
# Ejecuta los tests de Rango Fit; sale con error si alguno falla.
cd "$(dirname "$0")/.." || exit 1
node tests/run.js || { echo "Los tests fallaron: no se continua." >&2; exit 1; }
