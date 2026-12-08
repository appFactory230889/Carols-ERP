import { db } from "./firebase-config.js";
import { ref as dbRef, onValue, get } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-database.js";
import { escapeHtml, money, formatPrecio, qsGet, qsBuild, snapshotToEntries, snapshotToArray, toast, confirmar, copiarTexto } from "./utils.js";
import { costoEnvio, esMedioValido, descripcionDeCosto, aNumero, redondear } from "./envio.js";
import { pintarConIcono } from "./envio-iconos.js";
import * as cpc from "./cuentas-por-cobrar.js";
import { mostrarDatosDePieza, abrirGuiasDelPedido, registrarConAviso, marcarSiExiste, marcarRegistrada } from "./guias.js";

const codigoCliente = qsGet("codigoCliente");
const codigoPedido = qsGet("codigoPedido");
const codVendedora = qsGet("codVendedora");
const nombreVendedora = qsGet("nombreVendedora");
let nombreCliente = qsGet("nombreDeCliente");
let fechaDeEntrega = qsGet("fechaDeEntrega");

const esCarols = nombreVendedora === "Carol´s" || nombreVendedora === "Carol's";
// Datos de envío y guías: solo desde el panel interno, nunca en el enlace que ve la clienta.
const esPanel = qsGet("panel") === "1";

document.getElementById("nombre-cliente").textContent = nombreCliente || "Cliente";
document.getElementById("fecha-entrega").textContent = "Fecha de entrega: " + fechaDeEntrega;

// El botón "Copiar enlace" y el de "Agregar prenda" solo se muestran cuando se llega
// desde el panel interno (Ventas/Clientes agregan &panel=1 al link). Así, el link que
// le compartes al cliente no trae esa marca y estos botones no aparecen en su versión.
if (esPanel) {
  document.getElementById("btn-copiar-enlace").hidden = false;
  document.getElementById("btn-exportar").hidden = false;

  const btnAgregarPrenda = document.getElementById("btn-agregar-prenda");
  btnAgregarPrenda.hidden = false;
  btnAgregarPrenda.href =
    "crear-pedido.html?" +
    qsBuild({
      tel: codigoCliente,
      nombre: nombreCliente,
      nombreVendedora,
      codVendedora,
      fechaDeEntrega,
      codigoPedido, // presencia de este parámetro = modo "agregar piezas a un pedido ya existente"
    });
}

function urlParaCompartir() {
  const url = new URL(window.location.href);
  url.searchParams.delete("panel");
  return url.toString();
}

// Muestra el resultado en el propio botón durante un momento.
function mostrarListo(boton, texto) {
  const etiqueta = boton.querySelector(".accion-texto");
  if (!etiqueta) return;
  boton.dataset.original ||= etiqueta.textContent;
  etiqueta.textContent = texto;
  boton.classList.add("lista");
  clearTimeout(boton.temporizador);
  boton.temporizador = setTimeout(() => {
    etiqueta.textContent = boton.dataset.original;
    boton.classList.remove("lista");
  }, 2200);
}

document.getElementById("btn-copiar-enlace").addEventListener("click", async (evento) => {
  const boton = evento.currentTarget;
  const url = urlParaCompartir();
  if (await copiarTexto(url)) {
    mostrarListo(boton, "¡Enlace copiado!");
    toast("Enlace copiado. Pégalo en WhatsApp para enviárselo al cliente.", "success");
  } else {
    window.prompt("Copia este enlace manualmente:", url);
  }
});

/* ---------- Exportar a Excel (mismas columnas que DetalleDePedidoCliente.java) ---------- */
let piezas = []; // [[nodoID, datos]]
let piezasCargadas = false;
let resumen = null; // PEDIDOS/{cliente}/mis pedidos/{pedido}

document.getElementById("btn-exportar").addEventListener("click", async (evento) => {
  const boton = evento.currentTarget;
  if (!piezas.length) {
    toast("No hay piezas para exportar.", "error");
    return;
  }
  boton.disabled = true;
  boton.classList.add("cargando");
  try {
    const XLSX = await import("https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs");
    const filas = [["Talla", "Color", "Tela", "Cliente", "Vendedora", "Pedido", "ID prenda"]];
    piezas.forEach(([nodoID, p]) => {
      filas.push(
        [p.talla, p.color, p.tipoDeTela, nombreCliente, nombreVendedora, codigoPedido, `${p.codigoDePedido || codigoPedido}-${p.nodoID || nodoID}`].map(
          (v) => String(v ?? "")
        )
      );
    });

    const hoja = XLSX.utils.aoa_to_sheet(filas);
    hoja["!cols"] = filas[0].map((_, i) => ({ wch: Math.max(...filas.map((f) => f[i].length)) + 2 }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Pedidos");
    const nombreArchivo = `Pedido-${codigoPedido}-${nombreCliente}`.replace(/[\\/:*?"<>|]/g, "").trim();
    XLSX.writeFile(libro, nombreArchivo + ".xlsx");
    mostrarListo(boton, "¡Excel descargado!");
    toast("Excel descargado.", "success");
  } catch (e) {
    toast("Error al exportar: " + e.message, "error");
  } finally {
    boton.disabled = false;
    boton.classList.remove("cargando");
  }
});

/* ---------- Piezas del pedido ---------- */
onValue(dbRef(db, `PEDIDOS/${codigoCliente}/${codigoPedido}`), (snapshot) => {
  const cont = document.getElementById("lista-piezas");
  const entradas = snapshotToEntries(snapshot);
  piezas = entradas;
  piezasCargadas = true;
  pintarMontos();
  if (!entradas.length) {
    cont.innerHTML = '<div class="empty-state">Sin piezas registradas.</div>';
    return;
  }
  cont.innerHTML = entradas
    .map(
      ([nodoID, p]) => `
      <div class="card">
        <div class="card-row">
          ${p.foto ? `<a href="${p.foto}" target="_blank"><img class="pieza-foto" src="${p.foto}" alt="Foto de la prenda" style="width:160px;height:160px;" /></a>` : ""}
          <div style="flex:1;">
            <h3>${escapeHtml(p.talla)} · ${escapeHtml(p.color)}</h3>
            <p>${escapeHtml(p.tipoDeTela)}</p>
            <p>${escapeHtml(p.especificaciones)}</p>
            <p>${escapeHtml(p.codigoDePedido)}-${escapeHtml(nodoID)}</p>
            ${esPanel && p.destinatarioNombre ? `<button class="btn btn-outline btn-sm" data-ver-datos="${escapeHtml(nodoID)}"><svg class="ico" aria-hidden="true"><use href="#i-persona"/></svg>Ver datos</button>` : ""}
          </div>
          <div style="text-align:right;">
            <div class="value">${formatPrecio(p.precio)}</div>
          </div>
        </div>
      </div>`
    )
    .join("");
  cont.querySelectorAll("[data-ver-datos]").forEach((btn) => {
    btn.addEventListener("click", () => mostrarDatosDePieza(piezasIndividuales().find((p) => p.nodoID === btn.dataset.verDatos)));
  });
});

// Piezas con destinataria propia, con sus claves completas.
function piezasIndividuales() {
  return piezas
    .filter(([, p]) => p.destinatarioNombre)
    .map(([nodoID, p]) => ({ codigoDeCliente: codigoCliente, codigoDePedido: codigoPedido, ...p, nodoID }));
}

/* ---------- Monto / envío / anticipos / saldo ---------- */
const esIndividual = () => resumen?.tipoPedido === "individual";

// Individual: suma del envío de cada pieza. Normal: según el medio (sin medio = $4.50).
function envioActual() {
  if (esIndividual()) return piezas.reduce((acc, [, p]) => acc + (aNumero(p.costoEnvio) || 0), 0);
  return costoEnvio(resumen?.medioDeEnvio, piezas.length);
}

function saldoPorCobrar() {
  return redondear((aNumero(resumen?.monto) || 0) + envioActual() - (aNumero(resumen?.anticipos) || 0));
}

function pintarMontos() {
  // Hasta tener resumen y piezas no se sabe el envío.
  if (!resumen || !piezasCargadas) return;
  const monto = aNumero(resumen.monto) || 0;
  const envio = envioActual();
  document.getElementById("v-monto").textContent = money(monto);
  document.getElementById("v-anticipos").textContent = money(aNumero(resumen.anticipos) || 0);
  document.getElementById("l-envio").textContent = `Más envío (${money(envio)})`;
  document.getElementById("v-monto-envio").textContent = money(monto + envio);
  document.getElementById("v-saldo").textContent = money(saldoPorCobrar());
  pintarEstadoDelSaldo(monto, saldoPorCobrar());

  const info = document.getElementById("info-envio");
  info.hidden = !esIndividual() && !esMedioValido(resumen.medioDeEnvio);
  pintarConIcono(
    info,
    esIndividual() ? "" : resumen.medioDeEnvio,
    esIndividual()
      ? "Piezas individuales: cada una se envía por separado."
      : `Envío: ${resumen.medioDeEnvio} (${descripcionDeCosto(resumen.medioDeEnvio, piezas.length)})`,
    44
  );
}

// Naranja mientras se debe; verde con check cuando ya está pagado.
function pintarEstadoDelSaldo(monto, saldo) {
  const caja = document.getElementById("caja-saldo");
  if (!caja) return;
  const pagado = monto > 0 && saldo <= 0;
  caja.classList.toggle("pagado", pagado);
  caja.classList.toggle("pendiente", saldo > 0);
  document.getElementById("l-saldo").textContent = !pagado ? "Saldo pendiente" : saldo < 0 ? "Saldo a favor" : "Pagado";
  document.getElementById("i-saldo").setAttribute("href", pagado ? "#i-check" : "#i-reloj");
}

onValue(dbRef(db, `PEDIDOS/${codigoCliente}/mis pedidos/${codigoPedido}`), (snapshot) => {
  if (!snapshot.exists()) return;
  resumen = snapshot.val();
  pintarMontos();
});

/* ---------- Datos del cliente (dirección) ---------- */
// Clientes de vendedoras viven anidados bajo el teléfono de la vendedora (ver README:
// "Decisiones tomadas al portar" — el nodo plano CLIENTES está vacío en la base real).
const rutaCliente = esCarols
  ? `TODOS LOS CLIENTES/CAROLS/${codigoCliente}`
  : `TODOS LOS CLIENTES/VENDEDORAS/${codVendedora}/${codigoCliente}`;
let datosCliente = {};
get(dbRef(db, rutaCliente)).then((snap) => {
  if (snap.exists()) datosCliente = snap.val();
});

document.getElementById("btn-datos-cliente").addEventListener("click", () => {
  const texto = `${nombreCliente}\n\nDirección:\n${datosCliente.direccion || "N/D"}\n\n${datosCliente.municipio || ""}, ${datosCliente.departamento || ""}\n\nTeléfono: ${codigoCliente}`;
  document.getElementById("datos-cliente-texto").textContent =
    texto + (esPanel && esIndividual() ? '\n\nPedido de piezas individuales: cada pieza es un paquete. Con "Guías creadas" se registran varias a la vez.' : "");
  prepararBotonGuia();
  document.getElementById("modal-datos-cliente").hidden = false;
});

/* ---------- Guía creada ---------- */
const btnGuia = document.getElementById("btn-guia");

function prepararBotonGuia() {
  btnGuia.hidden = !esPanel;
  if (!esPanel) return;
  if (esIndividual()) {
    btnGuia.textContent = "Guías creadas";
    btnGuia.dataset.registrada = "";
    btnGuia.dataset.id = "";
  } else {
    marcarSiExiste(cpc.idPedido(codigoCliente, codigoPedido), btnGuia);
  }
}

btnGuia.addEventListener("click", async () => {
  if (!resumen || !piezasCargadas) {
    toast("El pedido todavía está cargando. Intente de nuevo.", "error");
    return;
  }
  if (esIndividual()) {
    document.getElementById("modal-datos-cliente").hidden = true;
    abrirGuiasDelPedido(piezasIndividuales());
    return;
  }
  if (btnGuia.dataset.registrada) {
    toast("Esta guía ya está registrada en Cuentas por cobrar");
    return;
  }
  const saldo = saldoPorCobrar();
  if (saldo <= 0) {
    toast("Este pedido no tiene saldo pendiente: no hay nada que registrar en Cuentas por cobrar.", "error");
    return;
  }
  const cliente = nombreCliente || resumen.nombreCliente || "";
  if (!confirmar(`¿La guía ya está creada?\n\n${cliente}\n\nMonto por cobrar: ${money(saldo)}\n(monto + envío - anticipos)\n\nSe guardará en Cuentas por cobrar.`)) return;

  const texto = (v) => String(v ?? "").trim().replace(",", ".") || "0";
  const datos = {
    ...cpc.base("pedido", saldo.toFixed(2)),
    codigoDeCliente: codigoCliente,
    nombreCliente: cliente,
    codigoDePedido: codigoPedido,
    montoMercancia: texto(resumen.monto),
    costoEnvio: envioActual().toFixed(2),
    anticipos: texto(resumen.anticipos),
    ...(resumen.medioDeEnvio ? { medioDeEnvio: resumen.medioDeEnvio } : {}),
    ...(nombreVendedora ? { nombreVendedora } : {}),
  };
  btnGuia.disabled = true;
  if (await registrarConAviso(cpc.idPedido(codigoCliente, codigoPedido), datos)) marcarRegistrada(btnGuia);
  btnGuia.disabled = false;
});
document.getElementById("btn-cerrar-datos").addEventListener("click", () => {
  document.getElementById("modal-datos-cliente").hidden = true;
});

/* ---------- Anticipos (solo lectura) ---------- */
function renderAnticipos(lista) {
  const cont = document.getElementById("lista-anticipos");
  if (!lista.length) {
    cont.innerHTML = '<div class="empty-state">Sin anticipos registrados.</div>';
    return;
  }
  cont.innerHTML = lista
    .map(
      (a) => `
      <div class="anticipo-item">
        ${a.fotoComprobante ? `<a href="${a.fotoComprobante}" target="_blank"><img src="${a.fotoComprobante}" /></a>` : ""}
        <div class="meta">
          <strong>${money(a.monto)}</strong> · ${escapeHtml(a.fecha)}
        </div>
        <span class="estatus">${escapeHtml(a.estatus || "")}</span>
      </div>`
    )
    .join("");
}

onValue(dbRef(db, `PEDIDOS/${codigoCliente}/mis pedidos/${codigoPedido}/registroDeAnticipos`), (snapshot) => {
  renderAnticipos(snapshotToArray(snapshot));
});
