/**
 * Inventario QR — backend en Google Apps Script.
 *
 * Instrucciones de instalación: ver README.md del proyecto.
 * Pasos mínimos:
 *   1) Pegar este archivo en un proyecto de Apps Script vinculado a una Google Sheet nueva.
 *   2) Ejecutar la función setup() una vez (botón ▶ en el editor, eligiendo "setup").
 *   3) Publicar como aplicación web: Implementar > Nueva implementación > Aplicación web
 *      - Ejecutar como: Yo
 *      - Quién tiene acceso: Cualquier usuario
 *   4) Copiar la URL de la implementación y el token (hoja "Config") a la app.
 */

const SHEET_INVENTARIO = 'Inventario';
const SHEET_DICCIONARIO = 'Diccionario';
const SHEET_LISTAS = 'Listas';
const SHEET_HISTORIAL = 'Historial';
const SHEET_CONFIG = 'Config';
const SHEET_SYNC = '_Sync';

const COLS_INVENTARIO = [
  'Código', 'Prefijo', 'Correlativo', 'Categoría', 'Ubicación', 'Marca', 'Modelo',
  'N.º de serie', 'Condición', 'Observaciones', 'Cargado por', 'Fecha de alta',
  'Última modificación', 'Modificado por',
];
// Mapa de nombre de campo (payload del front-end) -> índice de columna (0-based)
const CAMPO_A_COL = {
  codigo: 0, prefijo: 1, correlativo: 2, categoria: 3, ubicacion: 4, marca: 5, modelo: 6,
  numeroSerie: 7, condicion: 8, observaciones: 9, cargadoPor: 10, fechaAlta: 11,
  ultimaModificacion: 12, modificadoPor: 13,
};
const CAMPO_ETIQUETA = {
  categoria: 'Categoría', ubicacion: 'Ubicación', marca: 'Marca', modelo: 'Modelo',
  numeroSerie: 'N.º de serie', condicion: 'Condición', observaciones: 'Observaciones',
};

const COLS_DICCIONARIO = ['Prefijo', 'Categoría', 'Notas'];
const COLS_HISTORIAL = ['Fecha', 'Usuario', 'Código', 'Acción', 'Campo', 'Valor anterior', 'Valor nuevo'];
const COLS_LISTAS = ['Categorías', 'Ubicaciones', 'Marcas', 'Condiciones'];

const DICCIONARIO_INICIAL = [
  ["05'001'005", 'Fuentes', ''],
  ["02'005'001", 'CPU', ''],
  ["02'005'002", 'Notebooks', ''],
];

const LISTAS_INICIALES = {
  Categorías: ['Monitores', 'CPU', 'Notebooks', 'Fuentes', 'Teclados', 'Mouses', 'Impresoras', 'Proyectores', 'Sillas', 'Mesas', 'Otros'],
  Ubicaciones: ['Lab. Inf. 1', 'Lab. Inf. 2', 'Taller Electrónica', 'Pañol', 'Depósito'],
  Marcas: [],
  Condiciones: ['OK', 'Con fallas', 'Para reparar', 'De baja'],
};

/* ======================================================================
   setup() — crear toda la estructura de la planilla. Ejecutar una sola vez.
   ====================================================================== */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const invSheet = getOrCreateSheet(ss, SHEET_INVENTARIO);
  setHeaders(invSheet, COLS_INVENTARIO);
  // Código, Prefijo y Correlativo como texto sin formato para no perder ceros a la izquierda
  invSheet.getRange(2, 1, Math.max(invSheet.getMaxRows() - 1, 1), 3).setNumberFormat('@');
  invSheet.setFrozenRows(1);
  try { invSheet.getRange(1, 1, 1, COLS_INVENTARIO.length).createFilter(); } catch (e) { /* ya existe */ }
  invSheet.autoResizeColumns(1, COLS_INVENTARIO.length);

  const diccSheet = getOrCreateSheet(ss, SHEET_DICCIONARIO);
  setHeaders(diccSheet, COLS_DICCIONARIO);
  diccSheet.getRange(2, 1, Math.max(diccSheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  diccSheet.setFrozenRows(1);
  if (diccSheet.getLastRow() < 2) {
    diccSheet.getRange(2, 1, DICCIONARIO_INICIAL.length, 3).setValues(DICCIONARIO_INICIAL);
  }
  diccSheet.autoResizeColumns(1, COLS_DICCIONARIO.length);

  const listasSheet = getOrCreateSheet(ss, SHEET_LISTAS);
  setHeaders(listasSheet, COLS_LISTAS);
  if (listasSheet.getLastRow() < 2) {
    COLS_LISTAS.forEach((nombre, idx) => {
      const valores = LISTAS_INICIALES[nombre] || [];
      if (valores.length) {
        listasSheet.getRange(2, idx + 1, valores.length, 1).setValues(valores.map((v) => [v]));
      }
    });
  }
  listasSheet.setFrozenRows(1);
  listasSheet.autoResizeColumns(1, COLS_LISTAS.length);

  const histSheet = getOrCreateSheet(ss, SHEET_HISTORIAL);
  setHeaders(histSheet, COLS_HISTORIAL);
  histSheet.setFrozenRows(1);
  histSheet.autoResizeColumns(1, COLS_HISTORIAL.length);

  const syncSheet = getOrCreateSheet(ss, SHEET_SYNC);
  setHeaders(syncSheet, ['UUID', 'Fecha']);
  try { ss.getSheetByName(SHEET_SYNC).hideSheet(); } catch (e) { /* noop */ }

  const configSheet = getOrCreateSheet(ss, SHEET_CONFIG);
  setHeaders(configSheet, ['Clave', 'Valor']);
  let token = getConfigValue(configSheet, 'token');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '');
    setConfigValue(configSheet, 'token', token);
  }

  ss.setActiveSheet(configSheet);
  const msg = 'Setup completo.\n\nToken de acceso (también está en la hoja Config):\n' + token +
    '\n\nAhora: Implementar > Nueva implementación > Aplicación web.';
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  return sheet;
}

function setHeaders(sheet, headers) {
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
}

function getConfigValue(configSheet, clave) {
  const data = configSheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === clave) return data[i][1];
  }
  return null;
}

function setConfigValue(configSheet, clave, valor) {
  const data = configSheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === clave) { configSheet.getRange(i + 1, 2).setValue(valor); return; }
  }
  configSheet.appendRow([clave, valor]);
}

/* ======================================================================
   doGet — lectura de datos (accion=datos) y página de estado
   ====================================================================== */
function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.accion === 'datos') {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const configSheet = ss.getSheetByName(SHEET_CONFIG);
    const tokenValido = getConfigValue(configSheet, 'token');
    if (params.token !== tokenValido) {
      return salidaDatos({ ok: false, error: 'Token inválido' }, params.callback);
    }
    return salidaDatos({
      ok: true,
      inventario: leerInventario(ss),
      diccionario: leerDiccionario(ss),
      listas: leerListas(ss),
    }, params.callback);
  }
  if (params.accion === 'escribir') {
    // Algunos navegadores (Safari en iPhone, sobre todo con cuentas de Google
    // Workspace) bloquean tanto fetch() como un formulario oculto hacia esta
    // aplicación web. Por eso las escrituras también se pueden mandar como un
    // GET con los datos en la URL, igual que la lectura por JSONP.
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      let body;
      try {
        body = JSON.parse(params.datos);
      } catch (err) {
        return salidaDatos({ ok: false, error: 'Body inválido, se esperaba JSON' }, params.callback);
      }
      return salidaDatos(procesarEscritura(body), params.callback);
    } catch (err) {
      return salidaDatos({ ok: false, error: String(err) }, params.callback);
    } finally {
      lock.releaseLock();
    }
  }
  return ContentService.createTextOutput(
    'Inventario QR: backend activo. Usá la app web para conectarte (no esta URL directamente).'
  ).setMimeType(ContentService.MimeType.TEXT);
}

// Algunas cuentas de Google (Workspace) bloquean fetch() entre sitios hacia esta
// aplicación web por CORS. Si el cliente pide "callback", respondemos en formato
// JSONP (una llamada a esa función con los datos), que no depende de CORS.
function salidaDatos(obj, callback) {
  if (!callback) return jsonOutput(obj);
  const nombreSeguro = String(callback).replace(/[^a-zA-Z0-9_$]/g, '');
  return ContentService.createTextOutput(nombreSeguro + '(' + JSON.stringify(obj) + ')')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

/* ======================================================================
   doPost — alta / modificación / reglas de diccionario / listas
   ====================================================================== */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (err) {
      return jsonOutput({ ok: false, error: 'Body inválido, se esperaba JSON' });
    }
    return jsonOutput(procesarEscritura(body));
  } catch (err) {
    return jsonOutput({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Lógica compartida entre doPost (fetch normal) y doGet con accion=escribir
// (respaldo por JSONP cuando fetch y los formularios ocultos quedan bloqueados).
function procesarEscritura(body) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const configSheet = ss.getSheetByName(SHEET_CONFIG);
  const tokenValido = getConfigValue(configSheet, 'token');
  if (!body.token || body.token !== tokenValido) {
    return { ok: false, error: 'Token inválido' };
  }

  if (body.uuid && yaFueProcesado(ss, body.uuid)) {
    return { ok: true, duplicado: true };
  }

  let resultado;
  switch (body.tipo) {
    case 'alta':
    case 'modificacion':
      resultado = upsertInventario(ss, body.payload, body.tipo);
      break;
    case 'diccionario':
      resultado = upsertDiccionario(ss, body.payload);
      break;
    case 'diccionario_borrar':
      resultado = borrarDiccionario(ss, body.payload);
      break;
    case 'listas':
      resultado = actualizarListas(ss, body.payload);
      break;
    default:
      return { ok: false, error: 'Tipo de operación desconocido: ' + body.tipo };
  }

  if (body.uuid) marcarProcesado(ss, body.uuid);
  return Object.assign({ ok: true }, resultado || {});
}

function jsonOutput(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Idempotencia (evita duplicar un reintento con el mismo uuid) ---------- */

function yaFueProcesado(ss, uuid) {
  const sheet = ss.getSheetByName(SHEET_SYNC);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === uuid) return true;
  }
  return false;
}

function marcarProcesado(ss, uuid) {
  const sheet = ss.getSheetByName(SHEET_SYNC);
  sheet.appendRow([uuid, new Date().toISOString()]);
  // Mantiene la hoja acotada para que no crezca indefinidamente
  const maxFilas = 5000;
  const total = sheet.getLastRow();
  if (total > maxFilas + 1) {
    sheet.deleteRows(2, total - maxFilas - 1);
  }
}

/* ======================================================================
   Inventario: lectura y upsert con control de conflictos
   ====================================================================== */

function leerInventario(ss) {
  const sheet = ss.getSheetByName(SHEET_INVENTARIO);
  const data = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0]) continue;
    out.push(filaAInventarioObj(row));
  }
  return out;
}

function filaAInventarioObj(row) {
  return {
    codigo: String(row[0]), prefijo: String(row[1]), correlativo: String(row[2]),
    categoria: row[3], ubicacion: row[4], marca: row[5], modelo: row[6],
    numeroSerie: row[7], condicion: row[8], observaciones: row[9],
    cargadoPor: row[10], fechaAlta: row[11], ultimaModificacion: row[12], modificadoPor: row[13],
  };
}

function buscarFilaPorCodigo(sheet, codigo) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(codigo)) return { indiceFila: i + 1, valores: data[i] };
  }
  return null;
}

function upsertInventario(ss, payload, accion) {
  if (!payload || !payload.codigo) throw new Error('Falta el código del equipo');

  validarYAgregarAListas(ss, payload);

  const sheet = ss.getSheetByName(SHEET_INVENTARIO);
  const existente = buscarFilaPorCodigo(sheet, payload.codigo);
  const nuevoTimestamp = Date.parse(payload.ultimaModificacion || '') || Date.now();

  if (!existente) {
    const fila = COLS_INVENTARIO.map((_, colIdx) => {
      const campo = Object.keys(CAMPO_A_COL).find((k) => CAMPO_A_COL[k] === colIdx);
      return payload[campo] != null ? String(payload[campo]) : '';
    });
    sheet.appendRow(fila);
    const nuevaFila = sheet.getLastRow();
    sheet.getRange(nuevaFila, 1, 1, 3).setNumberFormat('@');
    registrarHistorial(ss, payload.modificadoPor, payload.codigo, 'alta', 'Alta de equipo', '', '');
    return { creado: true };
  }

  const timestampExistente = Date.parse(existente.valores[CAMPO_A_COL.ultimaModificacion] || '') || 0;

  if (nuevoTimestamp < timestampExistente) {
    // Llegó una operación vieja (encolada offline) después de un cambio más reciente de otra persona.
    // No se pisa el dato actual, pero se deja constancia de lo que se descartó.
    Object.keys(CAMPO_A_COL).forEach((campo) => {
      if (['codigo', 'prefijo', 'correlativo', 'cargadoPor', 'fechaAlta'].includes(campo)) return;
      const valorPropuesto = payload[campo] != null ? String(payload[campo]) : '';
      const valorActual = String(existente.valores[CAMPO_A_COL[campo]] || '');
      if (valorPropuesto !== valorActual) {
        registrarHistorial(ss, payload.modificadoPor, payload.codigo, 'modificación descartada (conflicto)',
          CAMPO_ETIQUETA[campo] || campo, valorPropuesto, valorActual);
      }
    });
    return { creado: false, descartadoPorConflicto: true };
  }

  Object.keys(CAMPO_A_COL).forEach((campo) => {
    if (['codigo', 'prefijo', 'correlativo', 'cargadoPor', 'fechaAlta'].includes(campo)) return;
    const colIdx = CAMPO_A_COL[campo];
    const valorNuevo = payload[campo] != null ? String(payload[campo]) : '';
    const valorViejo = String(existente.valores[colIdx] || '');
    if (valorNuevo !== valorViejo) {
      sheet.getRange(existente.indiceFila, colIdx + 1).setValue(valorNuevo);
      if (CAMPO_ETIQUETA[campo]) {
        registrarHistorial(ss, payload.modificadoPor, payload.codigo, accion === 'alta' ? 'alta' : 'modificación',
          CAMPO_ETIQUETA[campo], valorViejo, valorNuevo);
      }
    }
  });

  return { creado: false };
}

function registrarHistorial(ss, usuario, codigo, accion, campo, valorAnterior, valorNuevo) {
  const sheet = ss.getSheetByName(SHEET_HISTORIAL);
  sheet.appendRow([new Date().toISOString(), usuario || '', codigo, accion, campo, valorAnterior, valorNuevo]);
}

/* ---------- Agregar valores nuevos de Categoría/Ubicación/Condición/Marca a Listas ---------- */

function validarYAgregarAListas(ss, payload) {
  const mapa = { categoria: 'Categorías', ubicacion: 'Ubicaciones', marca: 'Marcas', condicion: 'Condiciones' };
  const sheet = ss.getSheetByName(SHEET_LISTAS);
  Object.keys(mapa).forEach((campo) => {
    const valor = (payload[campo] || '').toString().trim();
    if (!valor) return;
    agregarValorAListaSiFalta(sheet, mapa[campo], valor);
  });
}

function agregarValorAListaSiFalta(sheet, nombreColumna, valor) {
  const colIdx = COLS_LISTAS.indexOf(nombreColumna);
  if (colIdx === -1) return;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][colIdx] || '') === valor) return; // ya existe
  }
  let filaLibre = data.length + 1;
  for (let i = 1; i < data.length; i++) {
    if (!data[i][colIdx]) { filaLibre = i + 1; break; }
  }
  sheet.getRange(filaLibre, colIdx + 1).setValue(valor);
}

/* ======================================================================
   Diccionario
   ====================================================================== */

function leerDiccionario(ss) {
  const sheet = ss.getSheetByName(SHEET_DICCIONARIO);
  const data = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    out.push({ prefijo: String(data[i][0]), categoria: data[i][1], notas: data[i][2] || '' });
  }
  return out;
}

function upsertDiccionario(ss, payload) {
  if (!payload || !payload.prefijo || !payload.categoria) throw new Error('Falta prefijo o categoría');
  const sheet = ss.getSheetByName(SHEET_DICCIONARIO);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(payload.prefijo)) {
      sheet.getRange(i + 1, 2).setValue(payload.categoria);
      sheet.getRange(i + 1, 3).setValue(payload.notas || '');
      return { actualizado: true };
    }
  }
  sheet.appendRow([payload.prefijo, payload.categoria, payload.notas || '']);
  sheet.getRange(sheet.getLastRow(), 1).setNumberFormat('@');
  return { creado: true };
}

function borrarDiccionario(ss, payload) {
  if (!payload || !payload.prefijo) throw new Error('Falta el prefijo a borrar');
  const sheet = ss.getSheetByName(SHEET_DICCIONARIO);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(payload.prefijo)) {
      sheet.deleteRow(i + 1);
      return { borrado: true };
    }
  }
  return { borrado: false };
}

/* ======================================================================
   Listas (categorías, ubicaciones, marcas, condiciones)
   ====================================================================== */

function leerListas(ss) {
  const sheet = ss.getSheetByName(SHEET_LISTAS);
  const data = sheet.getDataRange().getValues();
  const out = { categorias: [], ubicaciones: [], marcas: [], condiciones: [] };
  const colPorClave = { categorias: 0, ubicaciones: 1, marcas: 2, condiciones: 3 };
  for (let i = 1; i < data.length; i++) {
    Object.keys(colPorClave).forEach((clave) => {
      const v = data[i][colPorClave[clave]];
      if (v) out[clave].push(String(v));
    });
  }
  return out;
}

function actualizarListas(ss, payload) {
  const sheet = ss.getSheetByName(SHEET_LISTAS);
  const mapa = { categorias: 'Categorías', ubicaciones: 'Ubicaciones', marcas: 'Marcas', condiciones: 'Condiciones' };
  Object.keys(mapa).forEach((clave) => {
    (payload[clave] || []).forEach((valor) => agregarValorAListaSiFalta(sheet, mapa[clave], String(valor).trim()));
  });
  return { actualizado: true };
}
