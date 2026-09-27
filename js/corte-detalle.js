import { db } from "./firebase-config.js";
import { ref as dbRef, onValue, get, runTransaction } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-database.js";
import { escapeHtml, qsGet, snapshotToEntries, toast } from "./utils.js";

// Mismo costo por yarda usado en el descuento de inventario de la app Android
// (cortarPrendaFragment.actualizarPedidoDespuesDelCorte).
const COSTO_POR_YARDA = 1.92;

// La app Android guarda "cantidad" (INVENTARIO GLOBAL) y "costos" (PEDIDOS/mis pedidos) siempre
// como texto (String), y falla (crash) si encuentra un número ahí — ver cortarPrendaFragment.java,
// formatearDecimal(). Hay que escribir con el mismo formato para no romper la app Android.
function formatearDecimal(valor) {
  if (Number.isInteger(valor)) return String(valor);
  return valor.toFixed(2);
}

const codigoCliente = qsGet("codigoCliente");
const codigoPedido = qsGet("codigoPedido");
const nombreCliente = qsGet("nombreDeCliente");
const fechaDeEntrega = qsGet("fechaDeEntrega");

document.getElementById("nombre-cliente").textContent = nombreCliente || "Cliente";
document.getElementById("fecha-entrega").textContent = "Fecha de entrega: " + fechaDeEntrega;

let piezas = []; // [{nodoID, ...datos}]

onValue(dbRef(db, `PEDIDOS/${codigoCliente}/${codigoPedido}`), (snapshot) => {
  piezas = snapshotToEntries(snapshot).map(([nodoID, p]) => ({ nodoID, ...p }));
  renderPiezas();
});

function renderPiezas() {
  const cont = document.getElementById("lista-piezas");
  if (!piezas.length) {
    cont.innerHTML = '<div class="empty-state">Sin piezas registradas.</div>';
    document.getElementById("v-avance-corte").textContent = "0/0 piezas";
    document.getElementById("v-porcentaje-corte").textContent = "0%";
    return;
  }

  const cortadas = piezas.filter((p) => (p.estatusCorte || "").toLowerCase() === "listo").length;
  document.getElementById("v-avance-corte").textContent = `${cortadas}/${piezas.length} piezas`;
  document.getElementById("v-porcentaje-corte").textContent = `${Math.round((cortadas * 100) / piezas.length)}%`;

  cont.innerHTML = piezas
    .map((p) => {
      const lista = (p.estatusCorte || "").toLowerCase() === "listo";
      return `
      <div class="card">
        <div class="card-row">
          ${p.foto ? `<a href="${p.foto}" target="_blank"><img class="pieza-foto" src="${p.foto}" alt="Foto de la prenda" style="width:100px;height:100px;" /></a>` : ""}
          <div style="flex:1;">
            <h3>${escapeHtml(p.talla)} · ${escapeHtml(p.color)}</h3>
            <p>${escapeHtml(p.tipoDeTela)}</p>
            <p>${escapeHtml(p.especificaciones)}</p>
            <p>${escapeHtml(p.codigoDePedido)}-${escapeHtml(p.nodoID)}</p>
          </div>
          <div style="text-align:right;">
            <span class="badge" style="background:${lista ? "#F1FAF1" : "#FFF1F0"}; color:${lista ? "var(--verde)" : "var(--rojo)"};">${lista ? "Listo" : "Pendiente de Corte"}</span>
            ${lista ? "" : `<button class="btn btn-primary btn-sm" data-cortar="${escapeHtml(p.nodoID)}" style="margin-top:8px; display:block;">Cortar</button>`}
          </div>
        </div>
      </div>`;
    })
    .join("");

  cont.querySelectorAll("[data-cortar]").forEach((btn) => {
    btn.addEventListener("click", () => abrirModalCortar(btn.dataset.cortar));
  });
}

/* ---------- Cortar prenda ---------- */
const modal = document.getElementById("modal-cortar");
const btnConfirmar = document.getElementById("btn-confirmar-corte");
const mcError = document.getElementById("mc-error");
let piezaEnCorte = null;

function abrirModalCortar(nodoID) {
  piezaEnCorte = piezas.find((p) => p.nodoID === nodoID);
  if (!piezaEnCorte) return;
  document.getElementById("mc-especificaciones").textContent = piezaEnCorte.especificaciones || "";
  document.getElementById("mc-talla").textContent = "Talla: " + (piezaEnCorte.talla || "");
  document.getElementById("mc-color").textContent = "Color: " + (piezaEnCorte.color || "");
  document.getElementById("mc-tela").textContent = "Tela: " + (piezaEnCorte.tipoDeTela || "");
  mcError.textContent = "";
  btnConfirmar.disabled = false;
  btnConfirmar.textContent = "Confirmar corte";
  modal.hidden = false;
}

document.getElementById("btn-cancelar-corte").addEventListener("click", () => (modal.hidden = true));

async function obtenerTelasADescontar(pieza) {
  const snap = await get(
    dbRef(db, `CALCULO DE TELA/Detalle de tela por prenda/${codigoCliente}/${codigoPedido}/${pieza.nodoID}/telas`)
  );
  const entradas = snapshotToEntries(snap);
  if (entradas.length) {
    return entradas.map(([codColorKey, t]) => ({
      tipoTela: t.tipoTela || pieza.tipoDeTela,
      codColor: t.codColor || codColorKey,
      color: t.color || "",
      imagen: t.imagen || "",
      seo: t.seo || "",
      yardas: Number(t.yardas) || 0,
    }));
  }
  // Sin desglose por tela: se usa el campo "yardas" de la pieza (una sola tela).
  const yardas = Number(pieza.yardas) || 0;
  if (!yardas) return [];
  const codColor = pieza.estampado && pieza.estampado.trim() ? pieza.estampado : pieza.color;
  return [
    {
      tipoTela: pieza.tipoDeTela,
      codColor,
      color: pieza.color || "",
      imagen: pieza.urlEstampado || "",
      seo: "",
      yardas,
    },
  ];
}

btnConfirmar.addEventListener("click", async () => {
  if (!piezaEnCorte) return;
  mcError.textContent = "";
  btnConfirmar.disabled = true;
  btnConfirmar.textContent = "Cortando…";

  try {
    const telas = await obtenerTelasADescontar(piezaEnCorte);
    if (!telas.length) {
      mcError.textContent = "No se encontraron telas para descontar del inventario.";
      btnConfirmar.disabled = false;
      btnConfirmar.textContent = "Confirmar corte";
      return;
    }

    let totalYardas = 0;
    for (const tela of telas) {
      totalYardas += tela.yardas;
      const r = await runTransaction(dbRef(db, `INVENTARIO GLOBAL/${tela.tipoTela}/${tela.codColor}`), (actual) => {
        const cantidadActual = Number((actual && actual.cantidad) || 0);
        return {
          cantidad: formatearDecimal(cantidadActual - tela.yardas),
          codColor: (actual && actual.codColor) || tela.codColor,
          color: (actual && actual.color) || tela.color,
          imagen: (actual && actual.imagen) || tela.imagen,
          seo: (actual && actual.seo) || tela.seo,
          tipoTela: (actual && actual.tipoTela) || tela.tipoTela,
        };
      });
      if (!r.committed) throw new Error(`No se pudo actualizar el inventario de ${tela.tipoTela}`);
    }

    const costoPrenda = totalYardas * COSTO_POR_YARDA;
    const rCosto = await runTransaction(
      dbRef(db, `PEDIDOS/${codigoCliente}/mis pedidos/${codigoPedido}/costos`),
      (actual) => formatearDecimal((Number(actual) || 0) + costoPrenda)
    );
    if (!rCosto.committed) throw new Error("No se pudo actualizar el costo del pedido");

    await runTransaction(dbRef(db, `PEDIDOS/${codigoCliente}/${codigoPedido}/${piezaEnCorte.nodoID}/estatusCorte`), () => "Listo");

    toast("Prenda cortada correctamente.", "success");
    modal.hidden = true;
  } catch (e) {
    mcError.textContent = "Error al cortar: " + e.message;
    btnConfirmar.disabled = false;
    btnConfirmar.textContent = "Confirmar corte";
  }
});
