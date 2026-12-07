# Cómo modificar la interfaz 3D

Flask sirve la interfaz que se compila a partir de `frontend/`. El motor de cálculo está en `backend/energy.py`.

1. Inicia Flask según el [README](README.md).
2. Instala Node.js 22.12 o posterior y, desde `frontend/`, ejecuta `npm ci`.
3. Ejecuta `npm run dev` y abre la URL que muestra Vite. Vite envía las peticiones de la API a Flask en el puerto 5000 por defecto.
4. Desde la raíz del repositorio, ejecuta `npm --prefix frontend run build` y reemplaza la carpeta `backend/web/` con la nueva compilación.

   **PowerShell**

   ```powershell
   Remove-Item backend/web -Recurse -Force
   Copy-Item frontend/dist backend/web -Recurse
   ```

   **macOS o Linux**

   ```bash
   rm -rf backend/web
   cp -R frontend/dist backend/web
   ```

5. Guarda en Git los cambios de `frontend/` y `backend/web/`. Flask sirve la API y la interfaz desde el mismo dominio.

## Qué archivo editar

- `frontend/src/catalog.js` contiene el catálogo de referencia y la vivienda de ejemplo.
- `frontend/src/scene.js` contiene los modelos y la interacción 3D.
- `frontend/src/app.js`, `frontend/index.html` y `frontend/src/style.css` contienen la interacción y la apariencia. Las traducciones están en `frontend/src/i18n.js` y las ilustraciones de referencia en `frontend/public/references/`.
- La API devuelve energía en kWh. La interfaz aplica la unidad elegida. El endpoint de simulación es `POST /api/simulate`.
- `frontend/src/energy.js` conserva el cálculo original para probarlo con `npm test`. La aplicación llama a Flask para calcular los resultados.
