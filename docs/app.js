'use strict';

/* ======================================================================
   Inventario QR — lógica de la app (sin frameworks)
   ====================================================================== */

/* ---------- Utilidades generales ---------- */

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function nowIso() {
  return new Date().toISOString();
}

// Acepta solo URLs de implementación de Apps Script: https://script.google.com/macros/s/ID/exec
// o la variante de cuentas Workspace https://script.google.com/a/DOMINIO/s/ID/exec (o /a/macros/DOMINIO/s/ID/exec).
const PATRON_RUTA_SCRIPT = /^\/(a\/)?macros\/([^/]+\/)?s\/[A-Za-z0-9_-]+\/exec\/?$/;

function esUrlScriptValida(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'script.google.com' && PATRON_RUTA_SCRIPT.test(u.pathname);
  } catch (e) { return false; }
}

function esUrlSheetValida(url) {
  if (!url) return true; // campo opcional
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'docs.google.com';
  } catch (e) { return false; }
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms);
}

function beepAndVibrate() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, 120);
  } catch (e) { /* audio no disponible, no es crítico */ }
  if (navigator.vibrate) navigator.vibrate(80);
}

/* ---------- Normalización de código ---------- */

// Acepta ' ´ ’ - . o espacio como separador y los reduce al formato canónico con '
function normalizeCode(raw) {
  if (!raw) return { codigo: '', valido: false, prefijo: '', correlativo: '', segmentos: [] };
  let s = String(raw).trim();
  s = s.replace(/[´’\-.\s]+/g, "'");
  s = s.replace(/'+/g, "'");
  s = s.replace(/^'|'$/g, '');
  const segmentos = s.split("'").filter(Boolean);
  const canon = segmentos.join("'");
  const valido = segmentos.length === 4
    && /^\d{2}$/.test(segmentos[0])
    && /^\d{3}$/.test(segmentos[1])
    && /^\d{3}$/.test(segmentos[2])
    && /^\d{6}$/.test(segmentos[3]);
  const prefijo = segmentos.length >= 3 ? segmentos.slice(0, 3).join("'") : '';
  const correlativo = segmentos.length >= 4 ? segmentos[3] : '';
  return { codigo: canon, valido, prefijo, correlativo, segmentos };
}

/* ---------- IndexedDB (capa mínima, sin librerías) ---------- */

const DB_NAME = 'inventario-qr-db';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('inventario')) db.createObjectStore('inventario', { keyPath: 'codigo' });
      if (!db.objectStoreNames.contains('diccionario')) db.createObjectStore('diccionario', { keyPath: 'prefijo' });
      if (!db.objectStoreNames.contains('cola')) db.createObjectStore('cola', { keyPath: 'uuid' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function idbTx(storeName, mode = 'readonly') {
  return openDb().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function idbGetAll(storeName) {
  return idbTx(storeName).then((store) => new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

function idbGet(storeName, key) {
  return idbTx(storeName).then((store) => new Promise((resolve, reject) => {
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

function idbPut(storeName, value) {
  return idbTx(storeName, 'readwrite').then((store) => new Promise((resolve, reject) => {
    const req = store.put(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

function idbDelete(storeName, key) {
  return idbTx(storeName, 'readwrite').then((store) => new Promise((resolve, reject) => {
    const req = store.delete(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

function idbClear(storeName) {
  return idbTx(storeName, 'readwrite').then((store) => new Promise((resolve, reject) => {
    const req = store.clear();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

/* ---------- Configuración local (localStorage) ---------- */

const LS_KEY = 'inventario-qr-config';

function loadConfig() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY)) || {};
  } catch (e) { return {}; }
}

function saveConfig(cfg) {
  localStorage.setItem(LS_KEY, JSON.stringify(cfg));
}

let CONFIG = loadConfig();

function updateConfig(patch) {
  CONFIG = { ...CONFIG, ...patch };
  saveConfig(CONFIG);
}

const DEMO_SEED = {
  inventario: [
    {
      codigo: "02'005'002'000197", prefijo: "02'005'002", correlativo: '000197', categoria: 'Notebooks',
      ubicacion: 'Lab. Inf. 1', marca: 'Lenovo', modelo: 'ThinkPad E14', numeroSerie: 'PF2KQ001',
      condicion: 'OK', observaciones: '', cargadoPor: 'Demo', fechaAlta: nowIso(),
      ultimaModificacion: nowIso(), modificadoPor: 'Demo',
    },
    {
      codigo: "02'005'001'000385", prefijo: "02'005'001", correlativo: '000385', categoria: 'CPU',
      ubicacion: 'Lab. Inf. 2', marca: 'HP', modelo: 'ProDesk 400', numeroSerie: 'MXL2201ABC',
      condicion: 'Con fallas', observaciones: 'No bootea a veces', cargadoPor: 'Demo', fechaAlta: nowIso(),
      ultimaModificacion: nowIso(), modificadoPor: 'Demo',
    },
    {
      codigo: "05'001'005'000010", prefijo: "05'001'005", correlativo: '000010', categoria: 'Fuentes',
      ubicacion: 'Taller Electrónica', marca: 'EVGA', modelo: '500W', numeroSerie: '',
      condicion: 'OK', observaciones: '', cargadoPor: 'Demo', fechaAlta: nowIso(),
      ultimaModificacion: nowIso(), modificadoPor: 'Demo',
    },
  ],
  diccionario: [
    { prefijo: "05'001'005", categoria: 'Fuentes', notas: '' },
    { prefijo: "02'005'001", categoria: 'CPU', notas: '' },
    { prefijo: "02'005'002", categoria: 'Notebooks', notas: '' },
  ],
  listas: {
    categorias: ['Monitores', 'CPU', 'Notebooks', 'Fuentes', 'Teclados', 'Mouses', 'Impresoras', 'Proyectores', 'Sillas', 'Mesas', 'Otros'],
    ubicaciones: ['Lab. Inf. 1', 'Lab. Inf. 2', 'Taller Electrónica', 'Pañol', 'Depósito'],
    condiciones: ['OK', 'Con fallas', 'Para reparar', 'De baja'],
    marcas: ['Lenovo', 'HP', 'EVGA'],
  },
};

async function seedDemoData() {
  await idbClear('inventario');
  await idbClear('diccionario');
  await idbClear('cola');
  for (const item of DEMO_SEED.inventario) await idbPut('inventario', item);
  for (const item of DEMO_SEED.diccionario) await idbPut('diccionario', item);
  await idbPut('kv', { key: 'listas', value: DEMO_SEED.listas });
}

async function ensureListas() {
  const row = await idbGet('kv', 'listas');
  if (row && row.value) return row.value;
  const empty = { categorias: [], ubicaciones: [], condiciones: [], marcas: [] };
  await idbPut('kv', { key: 'listas', value: empty });
  return empty;
}

async function getListas() {
  const row = await idbGet('kv', 'listas');
  return (row && row.value) || { categorias: [], ubicaciones: [], condiciones: [], marcas: [] };
}

async function setListas(listas) {
  await idbPut('kv', { key: 'listas', value: listas });
}

/* ---------- Estado de conexión y cola de sincronización ---------- */

let isSyncing = false;

async function queueCount() {
  const all = await idbGetAll('cola');
  return all.length;
}

async function refreshTopbar() {
  const online = navigator.onLine;
  const pill = document.getElementById('pill-conexion');
  pill.textContent = online ? '🟢 En línea' : '🔴 Sin conexión';
  pill.className = 'pill ' + (online ? 'online' : 'offline');
  const pending = CONFIG.demoMode ? 0 : await queueCount();
  const pillPend = document.getElementById('pill-pendientes');
  pillPend.textContent = `⏳ ${pending} pendiente${pending === 1 ? '' : 's'}`;
  pillPend.style.display = pending > 0 ? '' : 'none';
  document.getElementById('topbar-usuario').textContent = CONFIG.userName || 'Sin nombre';
  document.getElementById('topbar-ubicacion').textContent = CONFIG.lastLocation || '—';
}

function enqueueOp(tipo, payload) {
  const op = { uuid: uuid(), tipo, payload, timestamp: Date.now() };
  return idbPut('cola', op).then(() => op);
}

// Algunas cuentas de Google Workspace bloquean fetch() entre sitios hacia el backend
// (CORS), aunque el despliegue sea público. Probamos fetch primero y, si falla,
// mandamos la escritura por JSONP (la misma técnica que ya usamos para leer, que no
// depende de CORS ni de cookies entre sitios, a diferencia de un formulario oculto).
async function callBackend(body) {
  if (!esUrlScriptValida(CONFIG.scriptUrl)) throw new Error('URL de script inválida, no se envía nada');
  try {
    return await fetchConLimite(CONFIG.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    }, 8000);
  } catch (fetchErr) {
    const url = CONFIG.scriptUrl + (CONFIG.scriptUrl.includes('?') ? '&' : '?') +
      'accion=escribir&datos=' + encodeURIComponent(JSON.stringify(body));
    return await obtenerDatosPorJsonp(url, 20000);
  }
}

// fetch con límite de tiempo propio: en redes lentas o inestables, fetch() puede
// quedar "colgado" mucho más que lo razonable antes de fallar solo; esto evita
// esperar de más antes de pasar al respaldo por JSONP.
async function fetchConLimite(url, opciones, limiteMs) {
  const control = new AbortController();
  const timeout = setTimeout(() => control.abort(), limiteMs);
  try {
    const res = await fetch(url, Object.assign({}, opciones, { signal: control.signal }));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

function obtenerDatosPorJsonp(url, limiteMs) {
  return new Promise((resolve, reject) => {
    const nombreCallback = 'iqrCallback_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
    const script = document.createElement('script');
    let resuelto = false;
    const limpiar = () => { delete window[nombreCallback]; script.remove(); };
    const timeout = setTimeout(() => {
      if (resuelto) return;
      resuelto = true;
      limpiar();
      reject(new Error('Tiempo de espera agotado (JSONP)'));
    }, limiteMs || 20000);
    window[nombreCallback] = (data) => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(timeout);
      limpiar();
      resolve(data);
    };
    script.src = url + '&callback=' + nombreCallback;
    script.onerror = () => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(timeout);
      limpiar();
      reject(new Error('Error al cargar JSONP'));
    };
    document.body.appendChild(script);
  });
}

async function obtenerDatosServidor(url) {
  try {
    return await fetchConLimite(url, {}, 8000);
  } catch (fetchErr) {
    return await obtenerDatosPorJsonp(url, 20000);
  }
}

async function processQueue() {
  if (CONFIG.demoMode) return;
  if (isSyncing) return;
  if (!navigator.onLine) { await refreshTopbar(); return; }
  if (!CONFIG.scriptUrl || !CONFIG.token) return;
  isSyncing = true;
  try {
    let ops = await idbGetAll('cola');
    ops.sort((a, b) => a.timestamp - b.timestamp);
    let huboError = false;
    for (const op of ops) {
      let resp;
      let error;
      // Un reintento inmediato antes de rendirse: en redes lentas o inestables,
      // el primer intento a veces falla solo por timing.
      for (let intento = 0; intento < 2; intento++) {
        try {
          resp = await callBackend({ token: CONFIG.token, uuid: op.uuid, tipo: op.tipo, payload: op.payload });
          error = null;
          break;
        } catch (err) {
          error = err;
        }
      }
      if (error) {
        const mensajeError = (error && error.message) ? error.message : 'error desconocido';
        console.warn('No se pudo sincronizar (se reintentará después)', op, error);
        toast('No se pudo sincronizar: ' + mensajeError, 6000);
        updateConfig({ ultimoErrorSync: { mensaje: mensajeError, fecha: nowIso() } });
        huboError = true;
        break;
      }
      if (resp && resp.ok) {
        await idbDelete('cola', op.uuid);
      } else {
        console.warn('El servidor rechazó la operación', op, resp);
        toast('Error al sincronizar: ' + ((resp && resp.error) || 'desconocido'));
        await idbDelete('cola', op.uuid); // evita bucles con datos inválidos
      }
    }
    if (!huboError && CONFIG.ultimoErrorSync) updateConfig({ ultimoErrorSync: null });
    await pullServerData();
  } finally {
    isSyncing = false;
    await refreshTopbar();
    if (typeof renderBuscar === 'function') renderBuscar();
  }
}

async function pullServerData() {
  if (CONFIG.demoMode || !CONFIG.scriptUrl || !CONFIG.token) return;
  if (!esUrlScriptValida(CONFIG.scriptUrl)) { console.warn('URL de script inválida, no se sincroniza'); return; }
  try {
    const url = CONFIG.scriptUrl + (CONFIG.scriptUrl.includes('?') ? '&' : '?') +
      'accion=datos&token=' + encodeURIComponent(CONFIG.token);
    const data = await obtenerDatosServidor(url);
    if (!data || !data.ok) return;

    const pendientes = new Set((await idbGetAll('cola')).map((o) => o.payload && o.payload.codigo).filter(Boolean));
    for (const item of data.inventario || []) {
      if (pendientes.has(item.codigo)) continue; // no pisar cambios locales aún no sincronizados
      await idbPut('inventario', item);
    }
    const pendientesDicc = new Set((await idbGetAll('cola'))
      .filter((o) => o.tipo === 'diccionario')
      .map((o) => o.payload && o.payload.prefijo));
    for (const item of data.diccionario || []) {
      if (pendientesDicc.has(item.prefijo)) continue;
      await idbPut('diccionario', item);
    }
    if (data.listas) {
      const local = await getListas();
      const merged = {};
      for (const k of ['categorias', 'ubicaciones', 'condiciones', 'marcas']) {
        merged[k] = Array.from(new Set([...(data.listas[k] || []), ...(local[k] || [])]));
      }
      await setListas(merged);
    }
    await idbPut('kv', { key: 'lastSync', value: nowIso() });
  } catch (e) {
    console.warn('No se pudo descargar la información del servidor', e);
  }
}

window.addEventListener('online', () => { refreshTopbar(); processQueue(); });
window.addEventListener('offline', () => refreshTopbar());

/* ---------- Navegación entre pantallas ---------- */

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelectorAll('nav.tabbar button').forEach((b) => b.classList.remove('active'));
  const tabBtn = document.querySelector(`nav.tabbar button[data-screen="${id}"]`);
  if (tabBtn) tabBtn.classList.add('active');
  if (id === 'screen-buscar') renderBuscar();
  if (id === 'screen-ajustes') renderAjustes();
}

/* ======================================================================
   Pantalla: Escáner
   ====================================================================== */

let html5Qr = null;
let scannerActivo = false;
let torchOn = false;
let scanLock = false;

async function initScanner() {
  if (html5Qr) return;
  html5Qr = new Html5Qrcode('qr-reader');
}

async function startScanner() {
  await initScanner();
  if (scannerActivo) return;
  try {
    await html5Qr.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 240 } },
      onScanSuccess,
      () => {},
    );
    scannerActivo = true;
    document.getElementById('scanner-error').textContent = '';
  } catch (err) {
    console.error(err);
    document.getElementById('scanner-error').innerHTML =
      'No se pudo acceder a la cámara. Si Safari pidió permiso y lo rechazaste, ' +
      'entrá a <strong>Ajustes del iPhone → Safari → Cámara</strong> y permitilo para este sitio, ' +
      'o usá el botón "Usar foto" más abajo.';
  }
}

async function stopScanner() {
  if (html5Qr && scannerActivo) {
    try { await html5Qr.stop(); } catch (e) { /* noop */ }
    scannerActivo = false;
  }
}

async function toggleTorch() {
  if (!html5Qr || !scannerActivo) return;
  const deseado = !torchOn;
  try {
    await html5Qr.applyVideoConstraints({ advanced: [{ torch: deseado }] });
    // Algunos navegadores (ej. Firefox para Android) aceptan la restricción sin
    // error pero la ignoran en silencio; por eso verificamos el estado real.
    let aplicado = true;
    try {
      const settings = html5Qr.getRunningTrackSettings && html5Qr.getRunningTrackSettings();
      if (settings && 'torch' in settings) aplicado = settings.torch === deseado;
    } catch (e2) { /* si no se puede verificar, confiamos en que no tiró error */ }
    if (!aplicado) throw new Error('No se aplicó el cambio');
    torchOn = deseado;
  } catch (e) {
    toast('Este navegador no permite controlar la linterna (probá con Chrome)');
  }
}

function onScanSuccess(decodedText) {
  if (scanLock) return;
  scanLock = true;
  beepAndVibrate();
  stopScanner();
  handleScannedCode(decodedText).finally(() => { scanLock = false; });
}

async function handleScannedCode(rawCode) {
  const norm = normalizeCode(rawCode);
  if (!norm.codigo) { toast('No se pudo leer un código válido'); await startScanner(); return; }
  await openFicha(norm);
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btn-torch').addEventListener('click', toggleTorch);
  document.getElementById('btn-foto').addEventListener('click', () => document.getElementById('input-foto').click());
  document.getElementById('input-foto').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    await stopScanner();
    try {
      await initScanner();
      const text = await html5Qr.scanFile(file, false);
      beepAndVibrate();
      await handleScannedCode(text);
    } catch (err) {
      toast('No se encontró un QR en esa imagen');
      await startScanner();
    }
  });
  document.getElementById('btn-manual-ir').addEventListener('click', async () => {
    const val = document.getElementById('input-manual').value;
    if (!val.trim()) return;
    document.getElementById('input-manual').value = '';
    await stopScanner();
    await handleScannedCode(val);
  });
});

/* ======================================================================
   Ficha de equipo (alta / edición / ya existente)
   ====================================================================== */

const modal = document.getElementById('modal-backdrop');
const modalContent = document.getElementById('modal-content');

function closeModal() {
  modal.classList.add('hidden');
  modalContent.innerHTML = '';
}

async function sugerirCategoria(prefijo) {
  const dicc = await idbGet('diccionario', prefijo);
  if (dicc) return { categoria: dicc.categoria, origen: 'diccionario' };
  const todos = await idbGetAll('inventario');
  const mismosPrefijo = todos.filter((i) => i.prefijo === prefijo && i.categoria);
  if (mismosPrefijo.length) {
    const conteo = {};
    mismosPrefijo.forEach((i) => { conteo[i.categoria] = (conteo[i.categoria] || 0) + 1; });
    const mejor = Object.entries(conteo).sort((a, b) => b[1] - a[1])[0][0];
    return { categoria: mejor, origen: 'frecuencia' };
  }
  return { categoria: '', origen: 'ninguno' };
}

async function openFicha(norm) {
  const existente = await idbGet('inventario', norm.codigo);
  const listas = await getListas();

  if (existente) {
    renderFichaExistente(existente);
    return;
  }

  const sugerencia = await sugerirCategoria(norm.prefijo);
  renderFichaForm({
    codigo: norm.codigo,
    prefijo: norm.prefijo,
    correlativo: norm.correlativo,
    valido: norm.valido,
    categoria: sugerencia.categoria,
    categoriaSugeridaPorDiccionario: sugerencia.origen === 'diccionario',
    ubicacion: CONFIG.lastLocation || '',
    marca: (CONFIG.lastByCategory && CONFIG.lastByCategory[sugerencia.categoria]?.marca) || '',
    modelo: '',
    numeroSerie: '',
    condicion: (CONFIG.lastByCategory && CONFIG.lastByCategory[sugerencia.categoria]?.condicion) || '',
    observaciones: '',
  }, listas, false);
}

function renderFichaExistente(item) {
  modalContent.innerHTML = `
    <h2>⚠️ Este equipo ya está registrado</h2>
    <p class="hint">Código <strong>${escapeHtml(item.codigo)}</strong></p>
    <div class="card">
      <p><strong>Categoría:</strong> ${escapeHtml(item.categoria || '—')}</p>
      <p><strong>Ubicación:</strong> ${escapeHtml(item.ubicacion || '—')}</p>
      <p><strong>Marca / Modelo:</strong> ${escapeHtml(item.marca || '—')} ${escapeHtml(item.modelo || '')}</p>
      <p><strong>N.º de serie:</strong> ${escapeHtml(item.numeroSerie || '—')}</p>
      <p><strong>Condición:</strong> ${escapeHtml(item.condicion || '—')}</p>
      <p><strong>Observaciones:</strong> ${escapeHtml(item.observaciones || '—')}</p>
      <p class="hint">Última modificación: ${escapeHtml(item.ultimaModificacion || '—')} por ${escapeHtml(item.modificadoPor || '—')}</p>
    </div>
    <button class="btn primary" id="btn-ficha-editar">Editar</button>
    <button class="btn ghost" id="btn-ficha-rescanear">Volver a escanear</button>
  `;
  modal.classList.remove('hidden');
  document.getElementById('btn-ficha-editar').addEventListener('click', async () => {
    const listas = await getListas();
    renderFichaForm({ ...item }, listas, true);
  });
  document.getElementById('btn-ficha-rescanear').addEventListener('click', async () => {
    closeModal();
    await startScanner();
  });
}

function opcionesSelect(valores, actual) {
  const base = valores.includes(actual) || !actual ? valores : [actual, ...valores];
  return ['<option value="">Elegir…</option>']
    .concat(base.map((v) => `<option value="${escapeHtml(v)}" ${v === actual ? 'selected' : ''}>${escapeHtml(v)}</option>`))
    .join('');
}

function renderFichaForm(data, listas, esEdicion) {
  const avisoFormato = data.valido === false
    ? '<p class="error-text">⚠️ El código no tiene el formato esperado (2-3-3-6 dígitos). Se puede guardar igual.</p>'
    : '';
  modalContent.innerHTML = `
    <h2>${esEdicion ? 'Editar equipo' : 'Nuevo equipo'}</h2>
    <p class="hint">Código: <strong>${escapeHtml(data.codigo)}</strong></p>
    ${avisoFormato}
    <form id="form-ficha">
      <label>Categoría</label>
      <select name="categoria" id="ficha-categoria" class="${data.categoriaSugeridaPorDiccionario ? 'field-highlight' : ''}">
        ${opcionesSelect(listas.categorias, data.categoria)}
      </select>

      <label>Ubicación</label>
      <select name="ubicacion">${opcionesSelect(listas.ubicaciones, data.ubicacion)}</select>

      <label>Marca</label>
      <input type="text" name="marca" list="lista-marcas" value="${escapeHtml(data.marca || '')}">
      <datalist id="lista-marcas">${listas.marcas.map((m) => `<option value="${escapeHtml(m)}">`).join('')}</datalist>

      <label>Modelo</label>
      <input type="text" name="modelo" value="${escapeHtml(data.modelo || '')}">

      <label>N.º de serie</label>
      <input type="text" name="numeroSerie" value="${escapeHtml(data.numeroSerie || '')}">

      <label>Condición</label>
      <select name="condicion">${opcionesSelect(listas.condiciones, data.condicion)}</select>

      <label>Observaciones</label>
      <textarea name="observaciones">${escapeHtml(data.observaciones || '')}</textarea>

      <button type="submit" class="btn primary" style="margin-top:16px;">Guardar y escanear otro</button>
      <button type="button" class="btn ghost" id="btn-ficha-cancelar">Cancelar</button>
    </form>
  `;
  modal.classList.remove('hidden');

  const catSelect = document.getElementById('ficha-categoria');
  catSelect.addEventListener('change', () => catSelect.classList.remove('field-highlight'));

  document.getElementById('btn-ficha-cancelar').addEventListener('click', async () => {
    closeModal();
    await startScanner();
  });

  document.getElementById('form-ficha').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const nuevaCategoria = (fd.get('categoria') || '').trim();
    const categoriaOriginalSugerida = data.categoriaSugeridaPorDiccionario ? data.categoria : null;

    const registro = {
      codigo: data.codigo,
      prefijo: data.prefijo,
      correlativo: data.correlativo,
      categoria: nuevaCategoria,
      ubicacion: (fd.get('ubicacion') || '').trim(),
      marca: (fd.get('marca') || '').trim(),
      modelo: (fd.get('modelo') || '').trim(),
      numeroSerie: (fd.get('numeroSerie') || '').trim(),
      condicion: (fd.get('condicion') || '').trim(),
      observaciones: (fd.get('observaciones') || '').trim(),
      cargadoPor: esEdicion ? data.cargadoPor : (CONFIG.userName || ''),
      fechaAlta: esEdicion ? data.fechaAlta : nowIso(),
      ultimaModificacion: nowIso(),
      modificadoPor: CONFIG.userName || '',
    };

    await guardarRegistro(registro, esEdicion);

    // Aprendizaje del diccionario
    const dicc = await idbGet('diccionario', data.prefijo);
    const sinReglaPrevia = !dicc;
    const categoriaCambiada = categoriaOriginalSugerida && categoriaOriginalSugerida !== nuevaCategoria;
    if (nuevaCategoria && (sinReglaPrevia || categoriaCambiada)) {
      preguntarAprenderDiccionario(data.prefijo, nuevaCategoria);
    }

    // Marca nueva -> se agrega sola a la lista
    if (registro.marca && !listas.marcas.includes(registro.marca)) {
      const nuevasListas = await getListas();
      if (!nuevasListas.marcas.includes(registro.marca)) {
        nuevasListas.marcas.push(registro.marca);
        await setListas(nuevasListas);
        await enqueueListaUpdate(nuevasListas);
      }
    }

    updateConfig({
      lastLocation: registro.ubicacion || CONFIG.lastLocation,
      lastByCategory: {
        ...(CONFIG.lastByCategory || {}),
        [nuevaCategoria]: { marca: registro.marca, condicion: registro.condicion },
      },
    });

    closeModal();
    toast(esEdicion ? 'Equipo actualizado' : 'Equipo guardado');
    await refreshTopbar();
    await startScanner();
  });
}

async function guardarRegistro(registro, esEdicion) {
  await idbPut('inventario', registro);
  if (!CONFIG.demoMode) {
    await enqueueOp(esEdicion ? 'modificacion' : 'alta', registro);
    processQueue();
  }
}

async function enqueueListaUpdate(listas) {
  if (CONFIG.demoMode) return;
  await enqueueOp('listas', listas);
  processQueue();
}

function preguntarAprenderDiccionario(prefijo, categoria) {
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  back.innerHTML = `
    <div class="modal">
      <h2>Aprender regla</h2>
      <p>¿Recordar que los códigos que empiezan con <strong>${escapeHtml(prefijo)}</strong> son <strong>${escapeHtml(categoria)}</strong>?</p>
      <div class="btn-row">
        <button class="btn ghost" id="aprender-no">No</button>
        <button class="btn primary" id="aprender-si">Sí</button>
      </div>
    </div>`;
  document.body.appendChild(back);
  back.querySelector('#aprender-no').addEventListener('click', () => back.remove());
  back.querySelector('#aprender-si').addEventListener('click', async () => {
    const entrada = { prefijo, categoria, notas: '', actualizado: nowIso() };
    await idbPut('diccionario', entrada);
    if (!CONFIG.demoMode) {
      await enqueueOp('diccionario', entrada);
      processQueue();
    }
    toast('Regla guardada en el Diccionario');
    back.remove();
  });
}

/* ======================================================================
   Pantalla: Buscar / Listado
   ====================================================================== */

async function renderBuscar() {
  const linkSheet = document.getElementById('link-abrir-planilla');
  if (CONFIG.sheetUrl && esUrlSheetValida(CONFIG.sheetUrl)) {
    linkSheet.href = CONFIG.sheetUrl;
    linkSheet.style.display = '';
  } else {
    linkSheet.style.display = 'none';
  }
  const listas = await getListas();
  const catSel = document.getElementById('filtro-categoria');
  const ubiSel = document.getElementById('filtro-ubicacion');
  if (!catSel.dataset.filled) {
    catSel.innerHTML = '<option value="">Todas las categorías</option>' +
      listas.categorias.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    catSel.dataset.filled = '1';
  }
  if (!ubiSel.dataset.filled) {
    ubiSel.innerHTML = '<option value="">Todas las ubicaciones</option>' +
      listas.ubicaciones.map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`).join('');
    ubiSel.dataset.filled = '1';
  }
  await aplicarFiltrosBuscar();
}

async function aplicarFiltrosBuscar() {
  const q = document.getElementById('input-buscar').value.trim().toLowerCase();
  const cat = document.getElementById('filtro-categoria').value;
  const ubi = document.getElementById('filtro-ubicacion').value;
  const agrupar = document.getElementById('chk-agrupar-prefijo').checked;

  let items = await idbGetAll('inventario');
  if (q) {
    items = items.filter((i) =>
      (i.codigo || '').toLowerCase().includes(q) ||
      (i.marca || '').toLowerCase().includes(q) ||
      (i.modelo || '').toLowerCase().includes(q));
  }
  if (cat) items = items.filter((i) => i.categoria === cat);
  if (ubi) items = items.filter((i) => i.ubicacion === ubi);

  const cont = document.getElementById('lista-resultados');

  if (!items.length) {
    cont.innerHTML = '<p class="center-pad">No se encontraron equipos.</p>';
    return;
  }

  if (agrupar) {
    const grupos = {};
    items.forEach((i) => { (grupos[i.prefijo] = grupos[i.prefijo] || []).push(i); });
    cont.innerHTML = Object.entries(grupos)
      .sort((a, b) => b[1].length - a[1].length)
      .map(([prefijo, arr]) => `
        <div class="list-item">
          <div>
            <div class="code">${escapeHtml(prefijo)}</div>
            <div class="meta">${escapeHtml(arr[0].categoria || 'Sin categoría')}</div>
          </div>
          <span class="badge">${arr.length} equipo${arr.length === 1 ? '' : 's'}</span>
        </div>`).join('');
    return;
  }

  items.sort((a, b) => (a.codigo || '').localeCompare(b.codigo || ''));
  cont.innerHTML = items.map((i) => `
    <div class="list-item" data-codigo="${escapeHtml(i.codigo)}" style="cursor:pointer">
      <div>
        <div class="code">${escapeHtml(i.codigo)}</div>
        <div class="meta">${escapeHtml(i.categoria || '—')} · ${escapeHtml(i.ubicacion || '—')} · ${escapeHtml(i.marca || '')}</div>
      </div>
      <span class="badge">${escapeHtml(i.condicion || '—')}</span>
    </div>`).join('');

  cont.querySelectorAll('.list-item').forEach((el) => {
    el.addEventListener('click', async () => {
      const item = await idbGet('inventario', el.dataset.codigo);
      if (item) renderFichaExistente(item);
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('input-buscar').addEventListener('input', aplicarFiltrosBuscar);
  document.getElementById('filtro-categoria').addEventListener('change', aplicarFiltrosBuscar);
  document.getElementById('filtro-ubicacion').addEventListener('change', aplicarFiltrosBuscar);
  document.getElementById('chk-agrupar-prefijo').addEventListener('change', aplicarFiltrosBuscar);
  document.getElementById('btn-descargar-excel').addEventListener('click', descargarExcel);
});

async function descargarExcel() {
  const items = await idbGetAll('inventario');
  if (!items.length) { toast('No hay datos para exportar'); return; }
  const headers = ['Código', 'Prefijo', 'Correlativo', 'Categoría', 'Ubicación', 'Marca', 'Modelo',
    'N.º de serie', 'Condición', 'Observaciones', 'Cargado por', 'Fecha de alta', 'Última modificación', 'Modificado por'];
  const rows = items.map((i) => [
    i.codigo, i.prefijo, i.correlativo, i.categoria, i.ubicacion, i.marca, i.modelo,
    i.numeroSerie, i.condicion, i.observaciones, i.cargadoPor, i.fechaAlta, i.ultimaModificacion, i.modificadoPor,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  // Forzar texto en Código, Prefijo, Correlativo para no perder ceros a la izquierda
  for (let r = 1; r <= rows.length; r++) {
    for (const col of [0, 1, 2]) {
      const addr = XLSX.utils.encode_cell({ r, c: col });
      if (ws[addr]) { ws[addr].t = 's'; ws[addr].z = '@'; }
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Inventario');
  XLSX.writeFile(wb, 'inventario-qr.xlsx');
}

/* ======================================================================
   Pantalla: Ajustes
   ====================================================================== */

async function renderAjustes() {
  document.getElementById('ajustes-usuario').value = CONFIG.userName || '';
  document.getElementById('ajustes-scripturl').value = CONFIG.scriptUrl || '';
  document.getElementById('ajustes-token').value = CONFIG.token || '';
  document.getElementById('ajustes-sheeturl').value = CONFIG.sheetUrl || '';
  document.getElementById('ajustes-demo').checked = !!CONFIG.demoMode;
  const pendientes = await queueCount();
  let textoPendientes = CONFIG.demoMode ? 'Modo demo (sin sincronización)' : `${pendientes} operación(es) pendiente(s)`;
  if (!CONFIG.demoMode && CONFIG.ultimoErrorSync) {
    textoPendientes += ` — último error: "${CONFIG.ultimoErrorSync.mensaje}" (${new Date(CONFIG.ultimoErrorSync.fecha).toLocaleString('es-AR')})`;
  }
  document.getElementById('ajustes-pendientes').textContent = textoPendientes;
  await renderDiccionarioAjustes();
}

async function renderDiccionarioAjustes() {
  const dicc = await idbGetAll('diccionario');
  const inv = await idbGetAll('inventario');
  const conteo = {};
  inv.forEach((i) => { conteo[i.prefijo] = (conteo[i.prefijo] || 0) + 1; });
  const cont = document.getElementById('lista-diccionario');
  if (!dicc.length) {
    cont.innerHTML = '<p class="hint">Todavía no hay reglas.</p>';
    return;
  }
  cont.innerHTML = dicc.sort((a, b) => a.prefijo.localeCompare(b.prefijo)).map((d) => `
    <div class="dict-row">
      <div>
        <div class="code">${escapeHtml(d.prefijo)}</div>
        <div class="meta">${escapeHtml(d.categoria)} · ${conteo[d.prefijo] || 0} equipo(s)</div>
      </div>
      <div class="btn-row" style="width:auto;">
        <button class="btn small ghost" data-editar="${escapeHtml(d.prefijo)}">Editar</button>
        <button class="btn small danger" data-borrar="${escapeHtml(d.prefijo)}">Borrar</button>
      </div>
    </div>`).join('');

  cont.querySelectorAll('[data-borrar]').forEach((btn) => btn.addEventListener('click', async () => {
    const prefijo = btn.dataset.borrar;
    await idbDelete('diccionario', prefijo);
    if (!CONFIG.demoMode) { await enqueueOp('diccionario_borrar', { prefijo }); processQueue(); }
    await renderDiccionarioAjustes();
  }));
  cont.querySelectorAll('[data-editar]').forEach((btn) => btn.addEventListener('click', async () => {
    const prefijo = btn.dataset.editar;
    const nueva = prompt('Nueva categoría para ' + prefijo + ':', conteo[prefijo] ? '' : '');
    if (!nueva) return;
    const entrada = { prefijo, categoria: nueva.trim(), notas: '', actualizado: nowIso() };
    await idbPut('diccionario', entrada);
    if (!CONFIG.demoMode) { await enqueueOp('diccionario', entrada); processQueue(); }
    await renderDiccionarioAjustes();
  }));
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('form-ajustes-usuario').addEventListener('submit', (e) => {
    e.preventDefault();
    updateConfig({ userName: document.getElementById('ajustes-usuario').value.trim() });
    refreshTopbar();
    toast('Nombre actualizado');
  });

  document.getElementById('form-ajustes-conexion').addEventListener('submit', (e) => {
    e.preventDefault();
    const scriptUrl = document.getElementById('ajustes-scripturl').value.trim();
    const token = document.getElementById('ajustes-token').value.trim();
    const sheetUrl = document.getElementById('ajustes-sheeturl').value.trim();
    if (!scriptUrl || !token) { toast('Completá la URL del script y el token'); return; }
    if (!esUrlScriptValida(scriptUrl)) { toast('La URL del script debe ser de script.google.com'); return; }
    if (!esUrlSheetValida(sheetUrl)) { toast('La URL de la planilla debe ser de docs.google.com'); return; }
    updateConfig({ scriptUrl, token, sheetUrl, demoMode: false });
    toast('Conexión guardada, sincronizando…');
    pullServerData().then(() => { renderAjustes(); refreshTopbar(); });
  });

  document.getElementById('ajustes-demo').addEventListener('change', async (e) => {
    const activar = e.target.checked;
    if (activar) {
      updateConfig({ demoMode: true });
      await seedDemoData();
      toast('Modo demo activado: datos de ejemplo cargados');
    } else {
      updateConfig({ demoMode: false });
      await idbClear('inventario');
      await idbClear('diccionario');
      await idbClear('cola');
      await setListas({ categorias: [], ubicaciones: [], condiciones: [], marcas: [] });
      toast('Modo demo desactivado. Configurá la conexión para sincronizar.');
      await pullServerData();
    }
    await renderAjustes();
    await refreshTopbar();
  });

  document.getElementById('btn-sincronizar-ahora').addEventListener('click', async () => {
    toast('Sincronizando…');
    await processQueue();
    await renderAjustes();
    toast('Sincronización completa');
  });

  document.getElementById('btn-compartir-config').addEventListener('click', mostrarCompartirConfig);

  document.getElementById('btn-escanear-config').addEventListener('click', async () => {
    showScreen('screen-escanear');
    await startScanner();
    toast('Escaneá el QR de configuración compartido por otro usuario');
  });

  document.getElementById('form-diccionario-nuevo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const prefijo = document.getElementById('dicc-prefijo').value.trim();
    const categoria = document.getElementById('dicc-categoria').value.trim();
    if (!prefijo || !categoria) return;
    const entrada = { prefijo, categoria, notas: '', actualizado: nowIso() };
    await idbPut('diccionario', entrada);
    if (!CONFIG.demoMode) { await enqueueOp('diccionario', entrada); processQueue(); }
    document.getElementById('dicc-prefijo').value = '';
    document.getElementById('dicc-categoria').value = '';
    await renderDiccionarioAjustes();
    toast('Regla agregada');
  });

  document.getElementById('form-diccionario-pegar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = document.getElementById('dicc-pegar-texto').value;
    const lineas = texto.split('\n').map((l) => l.trim()).filter(Boolean);
    let agregadas = 0;
    for (const linea of lineas) {
      const partes = linea.split(/[\t,;]+/).map((p) => p.trim()).filter(Boolean);
      if (partes.length < 2) continue;
      const [prefijo, categoria] = partes;
      const entrada = { prefijo, categoria, notas: '', actualizado: nowIso() };
      await idbPut('diccionario', entrada);
      if (!CONFIG.demoMode) await enqueueOp('diccionario', entrada);
      agregadas++;
    }
    if (agregadas && !CONFIG.demoMode) processQueue();
    document.getElementById('dicc-pegar-texto').value = '';
    await renderDiccionarioAjustes();
    toast(`${agregadas} regla(s) importada(s)`);
  });
});

function mostrarCompartirConfig() {
  if (!CONFIG.scriptUrl || !CONFIG.token) { toast('Primero configurá la conexión'); return; }
  const payload = { scriptUrl: CONFIG.scriptUrl, token: CONFIG.token, sheetUrl: CONFIG.sheetUrl || '' };
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  const link = `${location.origin}${location.pathname}#cfg=${b64}`;

  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  back.innerHTML = `
    <div class="modal">
      <h2>Compartir configuración</h2>
      <p class="hint">Otro usuario puede escanear este QR (desde Ajustes → "Escanear QR de configuración") o abrir el link para configurarse solo.</p>
      <div id="qr-compartir" style="display:flex;justify-content:center;margin:14px 0;"></div>
      <textarea readonly style="font-size:11px;">${escapeHtml(link)}</textarea>
      <button class="btn primary" id="btn-cerrar-compartir" style="margin-top:12px;">Cerrar</button>
    </div>`;
  document.body.appendChild(back);
  new QRCode(back.querySelector('#qr-compartir'), { text: link, width: 220, height: 220 });
  back.querySelector('#btn-cerrar-compartir').addEventListener('click', () => back.remove());
}

async function revisarConfigCompartida() {
  const hash = location.hash;
  const m = hash.match(/#cfg=(.+)/);
  if (!m) return;
  history.replaceState(null, '', location.pathname);
  try {
    const payload = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    if (!payload.scriptUrl || !payload.token) return;
    if (!esUrlScriptValida(payload.scriptUrl) || !esUrlSheetValida(payload.sheetUrl)) {
      toast('El link de configuración no es válido (URL inesperada)');
      return;
    }
    if (CONFIG.scriptUrl && CONFIG.scriptUrl !== payload.scriptUrl) {
      toast('Ya tenés una conexión configurada; andá a Ajustes para reemplazarla si querés usar esta');
      return;
    }
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `
      <div class="modal">
        <h2>Configuración recibida</h2>
        <p>¿Usar esta configuración de conexión?</p>
        <p class="hint">Servidor: ${escapeHtml(payload.scriptUrl)}<br>Planilla: ${escapeHtml(payload.sheetUrl || '—')}<br>Token: ${'•'.repeat(6)}</p>
        <div class="btn-row">
          <button class="btn ghost" id="cfg-no">Cancelar</button>
          <button class="btn primary" id="cfg-si">Usar esta configuración</button>
        </div>
      </div>`;
    document.body.appendChild(back);
    back.querySelector('#cfg-no').addEventListener('click', () => back.remove());
    back.querySelector('#cfg-si').addEventListener('click', async () => {
      updateConfig({ scriptUrl: payload.scriptUrl, token: payload.token, sheetUrl: payload.sheetUrl || '', demoMode: false });
      back.remove();
      toast('Configuración aplicada, sincronizando…');
      await pullServerData();
      await refreshTopbar();
    });
  } catch (e) { console.warn('Config compartida inválida', e); }
}

/* ======================================================================
   Inicio de la app
   ====================================================================== */

async function pedirNombreSiFalta() {
  if (CONFIG.userName) return;
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `
      <div class="modal">
        <h2>¡Bienvenido/a!</h2>
        <p>¿Cómo te llamás? Se va a usar para registrar quién cargó cada equipo.</p>
        <input type="text" id="input-nombre-inicial" placeholder="Tu nombre">
        <button class="btn primary" id="btn-nombre-inicial" style="margin-top:14px;">Continuar</button>
      </div>`;
    document.body.appendChild(back);
    const guardar = () => {
      const val = document.getElementById('input-nombre-inicial').value.trim();
      if (!val) return;
      updateConfig({ userName: val });
      back.remove();
      resolve();
    };
    back.querySelector('#btn-nombre-inicial').addEventListener('click', guardar);
    document.getElementById('input-nombre-inicial').addEventListener('keydown', (e) => { if (e.key === 'Enter') guardar(); });
  });
}

async function mostrarBienvenidaSiHaceFalta() {
  if (CONFIG.demoMode || (CONFIG.scriptUrl && CONFIG.token)) return;
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `
      <div class="modal">
        <h2>Inventario QR</h2>
        <p>Todavía no está conectada a una planilla. Podés probar la app con datos de ejemplo,
           o configurar la conexión ahora (la podés hacer después desde Ajustes también).</p>
        <button class="btn primary" id="btn-bienvenida-demo">Probar modo demo</button>
        <button class="btn ghost" id="btn-bienvenida-config">Configurar conexión</button>
      </div>`;
    document.body.appendChild(back);
    back.querySelector('#btn-bienvenida-demo').addEventListener('click', async () => {
      updateConfig({ demoMode: true });
      await seedDemoData();
      back.remove();
      resolve();
    });
    back.querySelector('#btn-bienvenida-config').addEventListener('click', () => {
      back.remove();
      resolve();
      showScreen('screen-ajustes');
    });
  });
}

async function initApp() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('No se pudo registrar el service worker', e));
  }

  await ensureListas();
  await revisarConfigCompartida();
  await pedirNombreSiFalta();
  await mostrarBienvenidaSiHaceFalta();

  await refreshTopbar();

  document.querySelectorAll('nav.tabbar button[data-screen]').forEach((btn) => {
    btn.addEventListener('click', () => showScreen(btn.dataset.screen));
  });

  showScreen('screen-escanear');
  await startScanner();

  if (!CONFIG.demoMode) processQueue();
  setInterval(() => { if (!CONFIG.demoMode) processQueue(); }, 60000);
}

document.addEventListener('DOMContentLoaded', initApp);
