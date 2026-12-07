import { db } from "./firebase-config.js";
import { ref as dbRef, onValue, get } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-database.js";
import { escapeHtml, money, formatPrecio, qsGet, qsBuild, snapshotToEntries, snapshotToArray, toast } from "./utils.js";

const codigoCliente = qsGet("codigoCliente");
const codigoPedido = qsGet("codigoPedido");
const codVendedora = qsGet("codVendedora");
const nombreVendedora = qsGet("nombreVendedora");
let nombreCliente = qsGet("nombreDeCliente");
let fechaDeEntrega = qsGet("fechaDeEntrega");

const esCarols = nombreVendedora === "Carol´s" || nombreVendedora === "Carol's";

document.getElementById("nombre-cliente").textContent = nombreCliente || "Cliente";
document.getElementById("fecha-entrega").textContent = "Fecha de entrega: " + fechaDeEntrega;

// El botón "Copiar enlace" y el de "Agregar prenda" solo se muestran cuando se llega
// desde el panel interno (Ventas/Clientes agregan &panel=1 al link). Así, el link que
// le compartes al cliente no trae esa marca y estos botones no aparecen en su versión.
if (qsGet("panel") === "1") {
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

function copiarConFallback(texto) {
  const textarea = document.createElement("textarea");
  textarea.value = texto;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (e) {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

document.getElementById("btn-copiar-enlace").addEventListener("click", async () => {
  const url = urlParaCompartir();
  try {
    await navigator.clipboard.writeText(url);
    toast("Enlace copiado. Pégalo en WhatsApp para enviárselo al cliente.", "success");
    return;
  } catch (e) {
    // Algunos navegadores (Safari en iOS, WebViews embebidos) bloquean la API moderna:
    // se intenta con el método clásico antes de rendirse.
  }
  if (copiarConFallback(url)) {
    toast("Enlace copiado. Pégalo en WhatsApp para enviárselo al cliente.", "success");
  } else {
    window.prompt("Copia este enlace manualmente:", url);
  }
});

/* ---------- Exportar a Excel (mismas columnas que DetalleDePedidoCliente.java) ---------- */
let piezas = []; // [[nodoID, datos]]

document.getElementById("btn-exportar").addEventListener("click", async () => {
  if (!piezas.length) {
    toast("No hay piezas para exportar.", "error");
    return;
  }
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
    toast("Excel descargado.", "success");
  } catch (e) {
    toast("Error al exportar: " + e.message, "error");
  }
});

/* ---------- Piezas del pedido ---------- */
onValue(dbRef(db, `PEDIDOS/${codigoCliente}/${codigoPedido}`), (snapshot) => {
  const cont = document.getElementById("lista-piezas");
  const entradas = snapshotToEntries(snapshot);
  piezas = entradas;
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
          </div>
          <div style="text-align:right;">
            <div class="value">${formatPrecio(p.precio)}</div>
          </div>
        </div>
      </div>`
    )
    .join("");
});

/* ---------- Monto / anticipos / saldo ---------- */
onValue(dbRef(db, `PEDIDOS/${codigoCliente}/mis pedidos/${codigoPedido}`), (snapshot) => {
  if (!snapshot.exists()) return;
  const monto1 = Number(snapshot.child("monto").val() || 0);
  document.getElementById("v-monto").textContent = money(monto1);

  const anticipos = Number(snapshot.child("anticipos").val() || 0);
  document.getElementById("v-anticipos").textContent = money(anticipos);

  const montoMasEnvio = monto1 + 4.5;
  document.getElementById("v-monto-envio").textContent = money(montoMasEnvio);
  document.getElementById("v-saldo").textContent = money(montoMasEnvio - anticipos);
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
  document.getElementById("datos-cliente-texto").textContent = texto;
  document.getElementById("modal-datos-cliente").hidden = false;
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
