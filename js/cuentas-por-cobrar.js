// Espejo de utils/CuentasPorCobrar.java. El id es fijo (cliente + pedido [+ pieza]) y "registrar"
// nunca sobrescribe: así no se duplica ni se pierde el estatus cuando pase a "DND" o "DAC".
// Está fuera de FINANZAS a propósito: el reparto diario recorre todo FINANZAS.
import { db } from "./firebase-config.js";
import { ref as dbRef, get, runTransaction } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-database.js";
import { aNumero, fechaTexto } from "./envio.js";

const NODO = "CUENTAS_POR_COBRAR";

// Las claves de Firebase no pueden llevar . # $ [ ] /
function limpio(texto) {
  return String(texto ?? "").replace(/[.#$\[\]\/]/g, "-").trim();
}

export function idPedido(cliente, pedido) {
  return `${limpio(cliente)}_${limpio(pedido)}`;
}

export function idPieza(cliente, pedido, nodo) {
  return `${idPedido(cliente, pedido)}_${limpio(nodo)}`;
}

export function base(tipo, monto) {
  return {
    estatus: "CPC",
    tipo,
    monto,
    fechaGuia: fechaTexto(new Date()),
    creadoEn: String(Date.now()),
  };
}

// Lo que se cobra al entregar una pieza individual: monto de la pieza + su envío.
export function totalDePieza(pieza) {
  return (aNumero(pieza.montoACobrar) || 0) + (aNumero(pieza.costoEnvio) || 0);
}

export function datosDePieza(pieza) {
  return {
    ...base("pieza", totalDePieza(pieza).toFixed(2)),
    codigoDeCliente: String(pieza.codigoDeCliente),
    codigoDePedido: String(pieza.codigoDePedido),
    nodoID: String(pieza.nodoID),
    nombreCliente: String(pieza.destinatarioNombre ?? ""),
    telefonoCliente: String(pieza.destinatarioTelefono ?? ""),
    direccionCliente: String(pieza.destinatarioDireccion ?? ""),
    medioDeEnvio: String(pieza.medioDeEnvio ?? ""),
    montoMercancia: String(pieza.montoACobrar ?? ""),
    costoEnvio: String(pieza.costoEnvio ?? ""),
  };
}

// true/false, o null si no se pudo consultar (sin conexión o sin permiso).
export async function existe(id) {
  try {
    return (await get(dbRef(db, `${NODO}/${id}`))).exists();
  } catch (e) {
    return null;
  }
}

// true: se creó. false: ya existía y no se tocó. Si no se puede guardar, lanza el error.
export async function registrar(id, datos) {
  const r = await runTransaction(dbRef(db, `${NODO}/${id}`), (actual) => (actual === null ? datos : undefined), {
    applyLocally: false,
  });
  return r.committed;
}
