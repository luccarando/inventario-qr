# Inventario QR

App para inventariar equipos de laboratorio escaneando el QR que ya tienen pegado,
desde el iPhone, guardando todo en una Google Sheet. Funciona sin internet y
sincroniza cuando vuelve la conexión.

No hace falta saber programar para instalarla: seguí esta guía paso a paso.

## Qué vas a tener al terminar

- Una Google Sheet que es tu base de datos (podés abrirla y mirarla en cualquier momento).
- Una app web instalada en el iPhone (ícono en la pantalla de inicio, como una app común).
- Un "modo demo" para probarla antes de conectarla a la planilla real.

---

## Parte 1 — Crear la Google Sheet y el backend (Apps Script)

1. Entrá a [sheets.google.com](https://sheets.google.com) y creá una planilla nueva en blanco.
   Ponele un nombre, por ejemplo "Inventario Laboratorio".
2. En el menú de la planilla, abrí **Extensiones → Apps Script**. Se abre un editor de código
   en una pestaña nueva.
3. Vas a ver un archivo `Código.gs` (o `Code.gs`) con algo de texto. **Borrá todo** ese contenido.
4. Abrí el archivo [`apps-script/Code.gs`](apps-script/Code.gs) de este proyecto, copiá **todo** su
   contenido, y pegalo en el editor de Apps Script donde borraste el texto.
5. Guardá con el ícono del disquete (o Ctrl+S / Cmd+S).
6. Arriba, donde dice el nombre de la función (al lado del botón ▶ Ejecutar), elegí **`setup`**
   en el desplegable.
7. Apretá **▶ Ejecutar**.
   - La primera vez te va a pedir autorización: "Revisar permisos" → elegí tu cuenta de Google →
     puede avisar "Google no verificó esta app" → apretá **Avanzado** → **Ir a (nombre del proyecto) (no seguro)**
     → **Permitir**. Es tu propio script, es seguro autorizarlo.
8. Cuando termine, va a aparecer un cartel con el **token de acceso**. Copialo y guardalo en algún
   lado (también vas a poder verlo después en la hoja "Config" de la planilla).
9. Volvé a la planilla (pestaña del Google Sheet). Deberías ver las hojas: `Inventario`,
   `Diccionario`, `Listas`, `Historial` y `Config` ya creadas y con datos iniciales.

### Publicar el script como aplicación web

10. En el editor de Apps Script: botón **Implementar** (arriba a la derecha) → **Nueva implementación**.
11. Al lado de "Seleccionar tipo", apretá el ícono de engranaje ⚙️ y elegí **Aplicación web**.
12. Completá:
    - **Ejecutar como**: Yo (tu cuenta)
    - **Quién tiene acceso**: Cualquier usuario
13. Apretá **Implementar**. Te va a pedir autorizar de nuevo, aceptá igual que antes.
14. Copiá la **URL de la aplicación web** que te muestra (termina en `/exec`). Esa es la URL que
    vas a usar en la app del celular.

Guardá en un lugar seguro:
- **URL de la aplicación web** (termina en `/exec`)
- **Token** (de la hoja Config)
- **URL de la Google Sheet** (la de siempre, para poder abrirla y mirarla)

---

## Parte 2 — Publicar la app en GitHub Pages

1. Creá un repositorio en GitHub (puede ser público o privado; si es privado, GitHub Pages
   necesita un plan que lo permita — si tenés dudas, usalo público, no hay datos sensibles en
   el código, solo en tu planilla).
2. Subí todo el proyecto (tal cual está, con la carpeta `/docs` incluida) a un repositorio de GitHub.
3. En el repositorio de GitHub: **Settings → Pages**.
4. En "Source" elegí **Deploy from a branch**, la rama `main` y la carpeta **`/docs`**
   (GitHub Pages solo permite publicar desde `/ (root)` o desde `/docs`; por eso la app
   vive en `/docs` en vez de `/docs`).
5. Guardá. GitHub te va a dar una URL del tipo `https://tu-usuario.github.io/tu-repo/`.
   Puede tardar 1-2 minutos en estar disponible.
6. Entrá a esa URL desde la compu para confirmar que carga (todavía sin conectar, es normal).

**Importante**: la cámara en iPhone (Safari) solo funciona en HTTPS. GitHub Pages ya da HTTPS,
así que no hay que hacer nada extra para eso.

---

## Parte 3 — Instalar la app en el iPhone

1. Abrí Safari en el iPhone (tiene que ser Safari, no Chrome, para poder instalarla como app).
2. Entrá a la URL de GitHub Pages del paso anterior.
3. Apretá el botón de compartir (el cuadrado con la flecha hacia arriba, abajo de la pantalla).
4. Elegí **"Agregar a pantalla de inicio"**.
5. Confirmá el nombre ("Inventario") y apretá **Agregar**.
6. Ya tenés el ícono en la pantalla de inicio, como cualquier otra app. Abrila desde ahí
   (no desde Safari) para que funcione a pantalla completa.

### Configuración inicial en el celular

1. Al abrir la app por primera vez, te va a pedir tu nombre (para saber quién cargó cada equipo).
2. Después te ofrece **"Probar modo demo"** o **"Configurar conexión"**.
   - Si querés probarla primero, elegí demo (ver sección siguiente).
   - Si ya tenés la URL del script y el token, elegí **Configurar conexión** y completá:
     - **URL de la aplicación web**: la que termina en `/exec`
     - **Token**: el que copiaste en la Parte 1
     - **URL de la Google Sheet** (opcional, para el botón "Abrir planilla")
3. Cuando te pida permiso de **Cámara**, apretá **Permitir**. Si lo rechazaste por error, se
   arregla en **Ajustes del iPhone → Safari → Cámara** (o buscando el nombre de la app en
   Ajustes si quedó instalada como app aparte) y habilitándolo.

¡Listo! Ya podés escanear equipos.

---

## Modo demo (probar sin conectar nada)

En la pantalla de **Ajustes** de la app hay un interruptor **"Modo demo"**. Al activarlo:

- Se cargan 3 equipos de ejemplo y el Diccionario inicial (Fuentes, CPU, Notebooks).
- Nada se envía a ninguna planilla: todo queda solo en el celular/compu.
- Podés escanear los QR de prueba (ver más abajo), probar el autocompletado, editar, buscar
  y descargar el Excel, todo sin tener el backend configurado.

Para volver a usar la planilla real, desactivá el modo demo y asegurate de tener la URL del
script y el token guardados en Ajustes.

### Página de códigos QR de prueba

Abrí `test-qr.html` (está en la misma carpeta que `index.html`, por ejemplo
`https://tu-usuario.github.io/tu-repo/test-qr.html`) desde una computadora o tablet y mostrala
en pantalla, o imprimila. Tiene códigos reales, inventados, uno repetido (para probar el aviso
de duplicado) y uno con formato incorrecto (para probar el aviso de formato inválido).

---

## Sumar a otro usuario (otra persona, otro celular)

Cada persona usa **la misma URL de GitHub Pages** y **la misma planilla**, pero cada una la
instala en su propio celular y pone su propio nombre. Para no tener que pasarle a mano la URL
del script y el token:

1. En tu celular, entrá a **Ajustes → Compartir configuración**.
2. Se genera un QR y un link.
3. La otra persona, en su celular, abre la app, va a **Ajustes → Escanear QR de configuración**
   y escanea ese QR (o simplemente abre el link que le mandaste, por ejemplo por WhatsApp).
4. Le va a aparecer un cartel para confirmar "Usar esta configuración" → acepta, y ya queda
   conectada a la misma planilla.

---

## El Diccionario de prefijos (autocompletado de categoría)

Los códigos tienen 4 partes separadas por `'`, por ejemplo `02'005'002'000197`. Las primeras
3 partes (`02'005'002`) son el **prefijo** y agrupan a todos los equipos de un mismo tipo
(todas las notebooks comparten ese prefijo, por ejemplo). La 4ta parte es el número de cada
equipo.

Cuando escaneás un equipo nuevo, la app busca el prefijo en el Diccionario y si lo encuentra,
precarga la categoría (resaltada, pero se puede cambiar). Si no lo encuentra, mira si ya
cargaste otros equipos con ese mismo prefijo y sugiere la categoría más usada.

Si el prefijo no estaba en el Diccionario, o si cambiás a mano la categoría sugerida, al guardar
te pregunta si querés "recordar" esa regla para la próxima vez. Esto funciona incluso sin
internet (se guarda localmente y se sincroniza cuando vuelve la conexión).

### Editar el Diccionario a mano

En **Ajustes → Diccionario de prefijos** podés:
- Ver cada regla y cuántos equipos tiene cargados ese prefijo.
- Editar la categoría de una regla, o borrarla.
- Agregar una regla nueva (un prefijo y una categoría).
- **Pegar una tabla completa**: en el cuadro de texto, pegá varias líneas con el formato
  `prefijo, categoría` (una por línea), por ejemplo:
  ```
  02'005'002, Notebooks
  05'001'005, Fuentes
  02'003'001, Monitores
  ```
  y apretá **Importar**. Podés pegar esto desde una tabla de Excel/Sheets copiando y pegando
  dos columnas (el separador puede ser tabulación, coma o punto y coma).

---

## Actualizar el script (subir una versión nueva) sin cambiar la URL

Si en el futuro cambian el archivo `Code.gs` (por ejemplo, si piden una mejora):

1. Pegá el código nuevo en el editor de Apps Script (reemplazando el anterior) y guardá.
2. **No creés una implementación nueva.** En vez de eso: **Implementar → Gestionar implementaciones**.
3. Al lado de la implementación activa (la de tipo "Aplicación web"), apretá el ícono de lápiz ✏️.
4. En "Versión" elegí **Nueva versión** y apretá **Implementar**.
5. La URL (la que termina en `/exec`) **no cambia**, así que no hay que tocar nada en los
   celulares de nadie.

Para actualizar la app web (lo que está en `/docs`), simplemente subí los archivos nuevos al
repositorio de GitHub; GitHub Pages los publica solo en uno o dos minutos. Como la app usa un
"service worker" para funcionar offline, puede tardar un restart de la app (cerrarla y
volver a abrirla) en bajar la versión más nueva. Si cambiás archivos de `/docs`, subí también
el número de versión en la primera línea de `sw.js` (`CACHE_VERSION`) para forzar la
actualización en los celulares.

---

## Funcionamiento sin conexión

- La app se puede usar sin internet: todo lo que cargues o edites queda guardado en el celular
  (en una cola) y se sincroniza solo en cuanto vuelve la conexión. También hay un botón
  "Sincronizar ahora" en Ajustes.
- Arriba de la pantalla siempre se ve si estás **en línea** o **sin conexión**, y cuántos
  registros quedan pendientes de sincronizar.
- Si dos personas editan el mismo equipo (una offline y otra online, por ejemplo), gana el
  cambio con la fecha más reciente; lo que se pisa queda anotado en la hoja **Historial**
  para que nada se pierda sin dejar rastro.

---

## Preguntas frecuentes / problemas comunes

- **"No se pudo acceder a la cámara"**: fijate en Ajustes del iPhone → Safari → Cámara que esté
  permitido. Como alternativa, usá el botón "Usar foto en vez de la cámara".
- **"Token inválido"**: revisá que copiaste el token completo en Ajustes → Conexión (sin
  espacios de más), y que sea el mismo que figura en la hoja Config de la planilla.
- **La app no actualiza cambios recientes**: cerrá del todo la app (deslizar hacia arriba para
  cerrarla) y volvé a abrirla; o revisá que subiste el `CACHE_VERSION` nuevo en `sw.js`.
- **Quiero ver los datos en Excel**: desde la pantalla "Buscar", botón "Descargar Excel", o
  directamente desde Google Sheets: Archivo → Descargar → Microsoft Excel (.xlsx).
- **Se guarda "bien" en el celular pero nunca aparece en la planilla**: esto pasa si la Google
  Sheet y el script están en una cuenta de Google institucional (Workspace de una escuela,
  empresa, etc.). Esas cuentas suelen exigir que quien hace el pedido esté con una sesión de
  Google iniciada, cosa que la app no puede resolver sola, y el guardado falla en silencio.
  La solución es usar una cuenta de Gmail personal (no institucional) para la Google Sheet y
  el Apps Script (Parte 1 de esta guía) — ahí "Cualquier usuario" es realmente público.
- **El botón de la linterna no hace nada**: el control de linterna por web solo lo soportan
  bien los navegadores basados en Chrome. En Android, instalá la app con **Chrome** en vez de
  Firefox. En iPhone, Safari sí lo soporta (en modelos con linterna).

---

## Estructura del proyecto

```
/docs               → la app (PWA), lo que se sube a GitHub Pages
  index.html
  app.js
  styles.css
  manifest.json
  sw.js
  icons/
  lib/             → librerías de terceros guardadas localmente (funcionan offline)
  test-qr.html     → generador de QR de prueba
/apps-script
  Code.gs          → backend (Google Apps Script)
README.md
```
