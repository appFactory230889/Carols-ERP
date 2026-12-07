// Resumen en vivo de la página de inicio. Mismos criterios que la app Android:
// "pedidos para hoy" = los que Ventas pinta en rojo (entregan mañana, se envían hoy); saldo de un crédito = monto - abonos.
import { db } from "./firebase-config.js";
import { ref as dbRef, onValue } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-database.js";
import { escapeHtml, money, qsBuild, urgencyClass, snapshotToArray, snapshotToEntries } from "./utils.js";
import { aNumero, redondear, fechaTexto, parsearFecha } from "./envio.js";

const MAXIMO_EN_LISTA = 6;
const ahora = new Date();
const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
const periodo = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
const mes = new Intl.DateTimeFormat("es", { month: "long" }).format(hoy);

const el = (id) => document.getElementById(id);
const conMayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const suma = (lista) => redondear(lista.reduce((acc, n) => acc + n, 0));
const dinero = (n) => (n < 0 ? "-" + money(-n) : money(n));

el("fecha-hoy").textContent = conMayuscula(new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long" }).format(hoy));
el("mes-actual").textContent = `${conMayuscula(mes)} ${hoy.getFullYear()}`;

// Si la página quedó abierta de un día para otro, se recarga al volver a ella.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && fechaTexto(new Date()) !== fechaTexto(hoy)) location.reload();
});

function escuchar(ruta, alRecibir, alFallar) {
  onValue(dbRef(db, ruta), alRecibir, alFallar);
}

/* ---------- Pedidos para hoy ---------- */
function pintarPedidos(sufijo, pedidos, conVendedora) {
  const lista = el("lista-hoy-" + sufijo);
  el("n-" + sufijo).textContent = pedidos.length;
  if (!pedidos.length) {
    lista.innerHTML = '<li class="muted">Sin pedidos para hoy.</li>';
    return;
  }
  const filas = pedidos.slice(0, MAXIMO_EN_LISTA).map((p) => {
    const url =
      "pedido-detalle.html?" +
      qsBuild({
        codigoCliente: p.codigoDeCliente,
        codigoPedido: p.codigoDePedido,
        codVendedora: p.codVendedora,
        nombreDeCliente: p.nombreCliente,
        fechaDeEntrega: p.fechaDeRecepcion,
        nombreVendedora: p.nombreVendedora,
        panel: "1",
      });
    const secundario = conVendedora ? p.nombreVendedora : p.codigoDePedido;
    return `<li><a class="panel-linea" href="${escapeHtml(url)}"><span>${escapeHtml(p.nombreCliente)}</span><span class="muted">${escapeHtml(secundario)}</span></a></li>`;
  });
  const resto = pedidos.length - MAXIMO_EN_LISTA;
  if (resto > 0) filas.push(`<li class="muted">y ${resto} más en Ventas</li>`);
  lista.innerHTML = filas.join("");
}

for (const [sufijo, nodo, conVendedora] of [
  ["carols", "Pedidos Carol´s", false],
  ["vendedoras", "Pedidos de Vendedoras", true],
]) {
  escuchar(
    `VENTAS GLOBALES/${nodo}`,
    (snapshot) => {
      const paraHoy = snapshotToArray(snapshot).filter((p) => urgencyClass(p.fechaDeRecepcion) === "urgencia-roja");
      pintarPedidos(sufijo, paraHoy, conVendedora);
    },
    () => (el("lista-hoy-" + sufijo).innerHTML = '<li class="panel-error">No se pudieron cargar los pedidos.</li>')
  );
}

/* ---------- Balance del mes ---------- */
escuchar(
  `FINANZAS/${periodo}`,
  (snapshot) => {
    const movimientos = snapshotToArray(snapshot);
    const total = (tipo) => suma(movimientos.filter((m) => m.tipo === tipo).map((m) => aNumero(m.monto) || 0));
    const entradas = total("Entrada");
    const salidas = total("Salida");
    const balance = redondear(entradas - salidas);
    el("v-entradas").textContent = money(entradas);
    el("v-salidas").textContent = money(salidas);
    el("v-balance").textContent = dinero(balance);
    el("v-balance").classList.toggle("positivo", balance > 0);
    el("v-balance").classList.toggle("negativo", balance < 0);
    el("nota-balance").hidden = movimientos.length > 0;
    el("nota-balance").textContent = `Sin movimientos registrados en ${mes}.`;
  },
  () => {
    el("nota-balance").hidden = false;
    el("nota-balance").textContent = "No se pudieron cargar los movimientos.";
  }
);

/* ---------- Cuentas por cobrar (guías en estatus CPC) ---------- */
escuchar(
  "CUENTAS_POR_COBRAR",
  (snapshot) => {
    const pendientes = snapshotToArray(snapshot).filter((c) => c.estatus === "CPC");
    el("v-cobrar").textContent = money(suma(pendientes.map((c) => aNumero(c.monto) || 0)));
    el("nota-cobrar").textContent = pendientes.length
      ? `${pendientes.length} ${pendientes.length === 1 ? "paquete enviado" : "paquetes enviados"} sin cobrar.`
      : "No hay paquetes pendientes de cobro.";
  },
  (error) => {
    el("v-cobrar").textContent = "–";
    el("nota-cobrar").className = "panel-error";
    el("nota-cobrar").textContent = /permission/i.test(error.message)
      ? "Falta dar permiso en las reglas de Firebase."
      : "No se pudieron cargar las cuentas por cobrar.";
  }
);

/* ---------- Cuentas por pagar (créditos de proveedores) ---------- */
function saldoDeCredito(credito) {
  const abonos = snapshotToEntries({ val: () => credito.abonos }).map(([, a]) => aNumero(a.monto) || 0);
  // Créditos viejos de la app 5.0 guardaban un total en "anticipos" en vez de la lista de abonos.
  const abonado = abonos.length ? suma(abonos) : aNumero(credito.anticipos) || 0;
  return Math.max(redondear((aNumero(credito.montoSolicitado) || 0) - abonado), 0);
}

function textoDeVencimiento(fecha) {
  const dias = Math.round((fecha - hoy) / 86400000);
  if (dias < 0) return { texto: `Vencido hace ${-dias} ${dias === -1 ? "día" : "días"}`, clase: "panel-error" };
  if (dias === 0) return { texto: "Vence hoy", clase: "panel-error" };
  return { texto: `Vence en ${dias} ${dias === 1 ? "día" : "días"}`, clase: "muted" };
}

escuchar(
  "CREDITOS/ACREEDORES",
  (snapshot) => {
    const proveedores = snapshotToArray(snapshot)
      .map((a) => {
        const pendientes = snapshotToEntries({ val: () => a.historialCreditos })
          .map(([, c]) => ({ saldo: saldoDeCredito(c), limite: parsearFecha(c.fechaLimiteDePago) }))
          .filter((c) => c.saldo > 0);
        const fechas = pendientes.map((c) => c.limite).filter(Boolean);
        return {
          nombre: a.nombreEmpresa,
          saldo: suma(pendientes.map((c) => c.saldo)),
          vence: fechas.length ? new Date(Math.min(...fechas)) : null,
        };
      })
      .filter((p) => p.saldo > 0)
      .sort((a, b) => (a.vence ?? Infinity) - (b.vence ?? Infinity));

    el("v-pagar").textContent = money(suma(proveedores.map((p) => p.saldo)));
    el("lista-pagar").innerHTML = proveedores.length
      ? proveedores
          .map((p) => {
            const v = p.vence ? textoDeVencimiento(p.vence) : null;
            return `<li><div class="panel-linea"><span>${escapeHtml(p.nombre)}</span><span>${money(p.saldo)}</span></div>${
              v ? `<div class="panel-nota ${v.clase}">${v.texto}</div>` : ""
            }</li>`;
          })
          .join("")
      : '<li class="muted">Sin deudas con proveedores.</li>';
  },
  () => (el("lista-pagar").innerHTML = '<li class="panel-error">No se pudieron cargar los créditos.</li>')
);
