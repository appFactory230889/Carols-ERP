// Espejo de utils/Envio.java y de Montos/FechaUtils de la app Android: los textos que se guardan
// en Firebase deben ser idénticos en las dos versiones.

export const DELIVERY = "Delivery Santa Ana";
export const EXPRESS = "Express El Salvador";
export const ENCOMIENDA = "Pedidos Express";

export const MEDIOS = [DELIVERY, EXPRESS, ENCOMIENDA];
export const OPCIONES = {
  [DELIVERY]: "Delivery en Santa Ana ($3.00)",
  [EXPRESS]: "Empresa de transporte: Express El Salvador ($4.50)",
  [ENCOMIENDA]: "Encomienda: Pedidos Express ($1.00 por prenda)",
};

// Pedidos anteriores a los medios de envío: siempre llevaron $4.50.
export const ENVIO_HISTORICO = 4.5;

export function esMedioValido(medio) {
  return MEDIOS.includes(medio);
}

export function costoEnvio(medio, prendas) {
  if (medio === DELIVERY) return 3;
  if (medio === EXPRESS) return 4.5;
  if (medio === ENCOMIENDA) return Math.max(prendas, 0);
  return ENVIO_HISTORICO;
}

export function descripcionDeCosto(medio, prendas) {
  if (medio === ENCOMIENDA) return `$1.00 x ${prendas} ${prendas === 1 ? "prenda" : "prendas"}`;
  return "$" + costoEnvio(medio, prendas).toFixed(2);
}

/* ---------- Montos (se guardan como texto) ---------- */
export function aNumero(texto) {
  const limpio = String(texto ?? "").trim().replace(",", ".");
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

export function redondear(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// "57", "57.5", "57.75": sin ceros sobrantes, como Montos.texto().
export function montoTexto(n) {
  return String(redondear(n));
}

/* ---------- Fechas "d/M/yyyy" sin ceros ---------- */
export function fechaTexto(fecha) {
  return `${fecha.getDate()}/${fecha.getMonth() + 1}/${fecha.getFullYear()}`;
}

export function parsearFecha(texto) {
  const [d, m, y] = String(texto || "").trim().split("/").map(Number);
  return d && m && y ? new Date(y, m - 1, d) : null;
}

export function fechaMasProxima(fechas) {
  let mejor = "";
  for (const f of fechas) {
    const fecha = parsearFecha(f);
    if (fecha && (!mejor || fecha < parsearFecha(mejor))) mejor = f;
  }
  return mejor;
}
