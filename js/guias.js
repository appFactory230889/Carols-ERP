// "Ver datos" de una pieza individual y registro de guías en Cuentas por cobrar.
import * as cpc from "./cuentas-por-cobrar.js";
import { abrirDialogo, parrafo, bloque } from "./dialogos.js";
import { iconoDeEnvio } from "./envio-iconos.js";
import { copiarTexto, toast, confirmar } from "./utils.js";

const YA_REGISTRADA = "Esta guía ya está registrada en Cuentas por cobrar";

export async function registrarConAviso(id, datos) {
  try {
    const nuevo = await cpc.registrar(id, datos);
    toast(nuevo ? "Guía creada: registrada en Cuentas por cobrar" : "Esta guía ya estaba registrada", "success");
    return true;
  } catch (e) {
    toast("No se pudo registrar: " + e.message, "error");
    return false;
  }
}

// El botón se ve de inmediato; la marca ✓ se agrega solo si la consulta responde que ya existe.
export function marcarSiExiste(id, boton) {
  boton.textContent = "Guía creada";
  boton.dataset.registrada = "";
  boton.dataset.id = id;
  cpc.existe(id).then((existe) => {
    if (existe && boton.dataset.id === id) marcarRegistrada(boton);
  });
}

export function marcarRegistrada(boton) {
  boton.textContent = "Guía creada ✓";
  boton.dataset.registrada = "1";
}

export function mostrarDatosDePieza(pieza) {
  const id = cpc.idPieza(pieza.codigoDeCliente, pieza.codigoDePedido, pieza.nodoID);
  const total = cpc.totalDePieza(pieza).toFixed(2);
  const antes = [
    `Clienta: ${pieza.destinatarioNombre}`,
    `Teléfono: ${pieza.destinatarioTelefono}`,
    `Dirección: ${pieza.destinatarioDireccion}`,
    "",
    `Envío: ${pieza.medioDeEnvio} ($${pieza.costoEnvio})`,
    `Monto a cobrar: $${pieza.montoACobrar} (sin envío)`,
  ].join("\n");
  const lineaTotal = `Total a cobrar (con envío): $${total}`;
  const despues = `Recibe el: ${pieza.fechaDeRecepcion}`;

  const logo = iconoDeEnvio(pieza.medioDeEnvio, 64);
  logo?.classList.add("flotante");

  const dialogo = abrirDialogo({
    titulo: `Datos de envío · pieza ${pieza.nodoID}`,
    contenido: bloque(logo, parrafo(antes), parrafo(lineaTotal, { negrita: true }), parrafo(despues)),
    botones: [
      {
        texto: "Guía creada",
        accion: () => {
          const boton = dialogo.botones[0];
          if (boton.dataset.registrada) {
            toast(YA_REGISTRADA);
            return false;
          }
          const aviso =
            `¿La guía ya está creada?\n\n${pieza.destinatarioNombre} (pieza ${pieza.nodoID})` +
            `\n\nMonto por cobrar: $${total}\n(monto + envío)\n\nSe guardará en Cuentas por cobrar.`;
          if (confirmar(aviso)) {
            registrarConAviso(id, cpc.datosDePieza(pieza)).then((ok) => ok && marcarRegistrada(boton));
          }
          return false;
        },
      },
      {
        texto: "Copiar",
        accion: () => {
          copiarTexto([antes, lineaTotal, despues].join("\n")).then((ok) =>
            toast(ok ? "Datos copiados" : "No se pudo copiar", ok ? "success" : "error")
          );
          return false;
        },
      },
      { texto: "Cerrar", clase: "btn-primary" },
    ],
  });
  marcarSiExiste(id, dialogo.botones[0]);
}

// Lista las piezas sin guía, todas marcadas; se registran las que queden marcadas.
export async function abrirGuiasDelPedido(piezas) {
  if (!piezas.length) {
    toast("Este pedido no tiene piezas individuales", "error");
    return;
  }
  const idDe = (p) => cpc.idPieza(p.codigoDeCliente, p.codigoDePedido, p.nodoID);
  // Las que no se pueden consultar se ofrecen igual: el registro nunca duplica.
  const existentes = await Promise.all(piezas.map((p) => cpc.existe(idDe(p))));
  const pendientes = piezas.filter((p, i) => existentes[i] !== true).sort((a, b) => Number(a.nodoID) - Number(b.nodoID));
  if (!pendientes.length) {
    toast("Todas las guías de este pedido ya están registradas", "success");
    return;
  }

  const lista = document.createElement("div");
  const casillas = pendientes.map((p) => {
    const label = document.createElement("label");
    label.style.cssText = "display:flex; gap:10px; align-items:center; padding:7px 0;";
    const casilla = document.createElement("input");
    casilla.type = "checkbox";
    casilla.checked = true;
    const texto = document.createElement("span");
    texto.textContent = `Pieza ${p.nodoID} · ${p.destinatarioNombre} · $${cpc.totalDePieza(p).toFixed(2)}`;
    label.append(casilla, texto);
    lista.appendChild(label);
    return casilla;
  });
  const elegidas = () => pendientes.filter((p, i) => casillas[i].checked);

  const registradas = piezas.length - pendientes.length;
  const instruccion = parrafo(
    "Desmarque las que todavía no se envían." +
      (registradas ? ` (${registradas} ya ${registradas === 1 ? "registrada no aparece" : "registradas no aparecen"})` : "")
  );
  const dialogo = abrirDialogo({
    titulo: "Guías creadas",
    contenido: bloque(instruccion, lista),
    botones: [
      { texto: "Cancelar" },
      {
        texto: "Registrar",
        clase: "btn-primary",
        accion: () => {
          registrarVarias(elegidas(), idDe);
        },
      },
    ],
  });

  // El botón muestra cuántas guías y cuánto dinero se van a registrar: es la confirmación.
  const boton = dialogo.botones[1];
  const actualizar = () => {
    const sel = elegidas();
    const total = sel.reduce((acc, p) => acc + cpc.totalDePieza(p), 0);
    boton.disabled = !sel.length;
    boton.textContent = sel.length
      ? `Registrar ${sel.length} ${sel.length === 1 ? "guía" : "guías"} · $${total.toFixed(2)}`
      : "Registrar";
  };
  lista.addEventListener("change", actualizar);
  actualizar();
}

async function registrarVarias(elegidas, idDe) {
  const resultados = await Promise.allSettled(elegidas.map((p) => cpc.registrar(idDe(p), cpc.datosDePieza(p))));
  const nuevas = resultados.filter((r) => r.status === "fulfilled" && r.value).length;
  const fallo = resultados.find((r) => r.status === "rejected");
  if (fallo) toast(`No se pudieron registrar todas: ${fallo.reason.message} (registradas: ${nuevas})`, "error");
  else toast(`${nuevas} ${nuevas === 1 ? "guía registrada" : "guías registradas"} en Cuentas por cobrar`, "success");
}
