# Energy Home 3D

Diseña una vivienda y compara, hora por hora, cuánto generan tus fuentes renovables, cuánto consumen tus equipos, cuánta energía almacenan tus baterías y cuánta electricidad comprarías de la red. La interfaz 3D guarda el proyecto en el navegador.

| Carpeta | Qué contiene |
| --- | --- |
| `backend/` | Servidor Flask y motor en Python. Punto de entrada `app.py`. |
| `frontend/` | Código fuente de la interfaz con JavaScript, Three.js y Vite. |

La carpeta `backend/web/` contiene la interfaz compilada que sirve Flask. Para cambiar el simulador 3D, consulta la [guía de actualización de la interfaz](ACTUALIZAR_INTERFAZ.md).

## Ejecutar el proyecto con Python

Instala Python 3.11 o posterior y abre la carpeta `backend` en VS Code. Abre una terminal integrada y ejecuta los comandos para tu sistema.

**Windows con PowerShell**

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m flask --app app run --port 5000
```

**macOS o Linux**

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m flask --app app run --port 5000
```

Abre http://127.0.0.1:5000 en un navegador con WebGL 2. Para editar o depurar en VS Code, ejecuta **Python: Select Interpreter** desde la paleta de comandos y elige el intérprete dentro de `.venv`.

## Cómo probar tu casa

1. En **Vivienda**, agrega pisos. Abre **Interior**, elige el piso, selecciona una habitación del catálogo y colócala en la escena. Cada piso admite cuatro habitaciones.
2. En **Equipos**, agrega un modelo de referencia o un equipo manual dentro de una habitación. Selecciona el equipo para ajustar potencia en W, cantidad, hora de inicio y horas diarias.
3. En **Energía**, coloca los paneles sobre la azotea y el aerogenerador o biodigestor en el jardín. Selecciona cada fuente para cambiar su tipo o introducir la producción eléctrica diaria por unidad. En modo estimado, usa las condiciones solares y de viento y los datos técnicos de tus equipos.
4. En **Energía → Almacenamiento**, elige **Batería** y colócala en el jardín. Si activas el botón con el teclado, se coloca en la posición predeterminada. Selecciona la batería para ajustar la capacidad por unidad (kWh), la potencia máxima de carga y descarga por unidad (kW), la eficiencia de carga (%) y la cantidad. Por defecto, se añade una unidad de 5 kWh, 2,5 kW y 90 % de eficiencia de carga.
5. Elige idioma, tema y unidad de visualización. Introduce el precio variable por kWh de tu recibo, en la moneda de tu región. Por ejemplo, si indica 75 céntimos por kWh, escribe 0,75 en soles por kWh. Revisa el balance, la independencia, las compras de red y el costo estimado. Con baterías instaladas, el análisis también muestra la capacidad total, la energía usada para cargar, la energía entregada a la vivienda, la carga al final del día, las pérdidas y la energía almacenada al final de cada hora.
6. Para llevar una misma vivienda, incluidas sus baterías, entre navegadores o dominios, exporta el archivo JSON e impórtalo en la otra instalación.

## Publicación en un servidor externo con Render

1. En Render, selecciona **New → Web Service**, conecta GitHub y elige el repositorio.
2. Configura el servicio con estos valores.

   | Ajuste | Valor |
   | --- | --- |
   | Branch | `main` |
   | Root Directory | `backend` |
   | Runtime / Language | Python |
   | Build Command | `pip install -r requirements.txt` |
   | Start Command | `gunicorn --no-control-socket --bind 0.0.0.0:$PORT app:app` |
   | Health Check Path | `/api/health` |

3. Crea el servicio. Cuando el despliegue termine, abre la URL HTTPS que aparezca en el panel y prueba agregar un equipo. También puedes abrir `/api/health` en ese dominio para comprobar que el servidor responde.
4. Para aplicar cambios, sube un nuevo commit a la rama conectada. Si cambiaste la interfaz, vuelve a compilarla y sube la carpeta `backend/web/` actualizada. Si quieres un dominio propio, añádelo en **Settings → Custom Domains** y usa los registros DNS que indique Render.

Consulta la documentación de Render para [desplegar Flask](https://render.com/docs/deploy-flask) y [configurar el directorio raíz](https://render.com/docs/monorepo-support).

## Guardar viviendas en PostgreSQL

**Mis viviendas** permite crear una cuenta, guardar varias viviendas y abrirlas desde otro dispositivo con la misma cuenta. Cada proyecto incluye la casa, sus equipos, fuentes renovables, baterías y ajustes. Los resultados se vuelven a calcular al abrir un diseño.

1. En Render, crea una instancia **Postgres** en la misma región que el servicio web.
2. En la página de la base, elige **Connect → Internal**. Copia la URL interna.
3. En el servicio web abre **Environment**. Añade `DATABASE_URL` con la URL interna y `SECRET_KEY` con una clave generada con `python -c "import secrets; print(secrets.token_hex(32))"`. Conserva la misma clave entre despliegues.
4. Pulsa **Save, rebuild, and deploy**. Luego abre **Mis viviendas**, crea una cuenta y guarda el diseño actual con un nombre.

Para probarlo en local, define las mismas dos variables antes de iniciar Flask y usa una URL de PostgreSQL accesible desde tu equipo. La aplicación crea las tablas al usar el guardado por primera vez. Sin esas variables puedes usar el simulador, el guardado del navegador y los archivos JSON.

En el plan gratuito de Render, la instancia de PostgreSQL vence a los 30 días. [Configurar PostgreSQL](https://render.com/docs/postgresql-creating-connecting#internal-connections) · [Variables de entorno](https://render.com/docs/configure-environment-variables#in-the-render-dashboard) · [Límites del plan gratuito](https://render.com/docs/free#free-postgres)

## Cómo interpretar los números

- **Consumo por equipo** = potencia en W × horas de uso × cantidad ÷ 1000. El motor reparte ese consumo en intervalos de una hora, incluidos usos que continúan después de medianoche.
- **Solar** = potencia pico × horas solares pico × rendimiento global × cantidad, repartido en el perfil diurno. El tipo de panel cambia la geometría de referencia. Introduce la potencia y el rendimiento apropiados o el aporte medido de la instalación.
- **Eólica** usa una curva genérica con arranque a 3 m/s, potencia nominal a partir de 12 m/s y parada a 25 m/s. Los dos tipos de eje tienen geometrías distintas. Para una turbina con datos propios, introduce su producción eléctrica diaria.
- **Biogás** = volumen diario × fracción de metano × 9,97 kWh/m³ de metano × eficiencia eléctrica × cantidad. En modo manual, introduce electricidad a la salida del generador.
- **Baterías** cargan solo con el excedente renovable y entregan energía a la vivienda antes de recurrir a la red. La potencia limita cuánta energía puede entrar o salir en una hora. La eficiencia determina qué parte de la energía de entrada se almacena. La simulación diaria empieza con las baterías vacías.
- **Compra y excedente** se calculan en cada hora, después de aplicar la descarga o la carga de las baterías. Una casa puede generar más de lo que consume en todo el día y comprar electricidad en horas sin suficiente generación ni energía almacenada.
- **Costo de red** = energía comprada a la red × tarifa por kWh. La proyección mensual repite el mismo perfil de consumo y generación durante 30 días y conserva la carga acumulada de un día al siguiente. Los cargos fijos, impuestos adicionales, compensación por excedentes, sombras y clima en vivo quedan fuera del cálculo. Los modelos del catálogo son referencias editables y los resultados dependen de los datos ingresados.

La vivienda se guarda por navegador y dominio. El proyecto funciona sin una base de datos.
