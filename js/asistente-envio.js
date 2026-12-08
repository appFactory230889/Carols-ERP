// Menús de envío al crear pedidos (mismos pasos que crearPedidoFragment.java).
import { abrirDialogo, parrafo, bloque } from "./dialogos.js";
import { MEDIOS, OPCIONES, descripcionDeCosto, aNumero, redondear, montoTexto, fechaTexto, parsearFecha } from "./envio.js";
import { iconoDeEnvio } from "./envio-iconos.js";

function listaDeMedios(marcado, alElegir) {
  const div = document.createElement("div");
  div.style.cssText = "display:flex; flex-direction:column; gap:8px;";
  MEDIOS.forEach((medio) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn opcion-envio " + (medio === marcado ? "btn-primary" : "btn-outline");
    const texto = document.createElement("span");
    texto.textContent = OPCIONES[medio];
    b.append(iconoDeEnvio(medio, 56), texto);
    b.addEventListener("click", () => alElegir(medio));
    div.appendChild(b);
  });
  return div;
}

// Devuelve el medio elegido, o null si se cancela.
export function elegirMedioDeEnvio() {
  return new Promise((resolve) => {
    let dialogo;
    const lista = listaDeMedios("", (medio) => {
      dialogo.cerrar();
      resolve(medio);
    });
    dialogo = abrirDialogo({
      titulo: "Seleccione el medio de envío",
      contenido: lista,
      botones: [{ texto: "Cancelar", accion: () => resolve(null) }],
    });
  });
}

function campo(etiqueta, tipo, valor) {
  const div = document.createElement("div");
  div.className = "field";
  const label = document.createElement("label");
  label.textContent = etiqueta;
  const input = document.createElement(tipo === "textarea" ? "textarea" : "input");
  if (tipo === "textarea") input.rows = 2;
  else input.type = tipo;
  input.value = valor || "";
  input.setAttribute("aria-label", etiqueta);
  const error = document.createElement("div");
  error.className = "error-text";
  div.append(label, input, error);
  return {
    div,
    input,
    validar(mensaje) {
      input.classList.toggle("error", Boolean(mensaje));
      error.textContent = mensaje || "";
      error.classList.toggle("visible", Boolean(mensaje));
      return !mensaje;
    },
  };
}

function isoDe(fecha) {
  const p = (n) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}`;
}

// Pasos: 1 medio, 2 datos de la clienta, 3 monto sin envío, 4 fecha. Con "Atrás".
// Devuelve { medio, nombre, telefono, direccion, monto, fecha } o null si se cancela.
export function pedirDatosDePieza(numero, previos) {
  const datos = { medio: "", nombre: "", telefono: "", direccion: "", monto: "", fecha: "", ...previos };
  const titulo = (paso, texto) => `Pieza ${numero} · ${paso}/4 · ${texto}`;

  return new Promise((resolve) => {
    const cancelar = { texto: "Cancelar", accion: () => resolve(null) };

    function pasoMedio() {
      let dialogo;
      const lista = listaDeMedios(datos.medio, (medio) => {
        datos.medio = medio;
        dialogo.cerrar();
        pasoClienta();
      });
      dialogo = abrirDialogo({ titulo: titulo(1, "Medio de envío"), contenido: lista, botones: [cancelar] });
    }

    function pasoClienta() {
      const nombre = campo("Nombre de la clienta", "text", datos.nombre);
      const telefono = campo("Teléfono", "tel", datos.telefono);
      const direccion = campo("Dirección de entrega", "textarea", datos.direccion);
      const leer = () => {
        datos.nombre = nombre.input.value.trim();
        datos.telefono = telefono.input.value.trim();
        datos.direccion = direccion.input.value.trim();
      };
      abrirDialogo({
        titulo: titulo(2, "Datos de la clienta"),
        contenido: bloque(nombre.div, telefono.div, direccion.div),
        botones: [
          cancelar,
          { texto: "Atrás", accion: () => { leer(); pasoMedio(); } },
          {
            texto: "Siguiente",
            clase: "btn-primary",
            accion: () => {
              leer();
              const okNombre = nombre.validar(datos.nombre ? "" : "Ingrese el nombre");
              const okTel = telefono.validar(datos.telefono.replace(/\D/g, "").length >= 8 ? "" : "Ingrese un teléfono válido (mínimo 8 dígitos)");
              const okDir = direccion.validar(datos.direccion ? "" : "Ingrese la dirección");
              if (!(okNombre && okTel && okDir)) return false;
              pasoMonto();
            },
          },
        ],
      });
    }

    function pasoMonto() {
      const monto = campo("Monto a cobrar ($), sin envío", "text", datos.monto);
      monto.input.inputMode = "decimal";
      const aviso = parrafo(`El envío por ${datos.medio} (${descripcionDeCosto(datos.medio, 1)}) se suma aparte.`);
      abrirDialogo({
        titulo: titulo(3, "Monto a cobrar"),
        contenido: bloque(aviso, monto.div),
        botones: [
          cancelar,
          { texto: "Atrás", accion: () => { datos.monto = monto.input.value.trim(); pasoClienta(); } },
          {
            texto: "Siguiente",
            clase: "btn-primary",
            accion: () => {
              const n = aNumero(monto.input.value);
              if (!monto.validar(n !== null && redondear(n) > 0 ? "" : "Ingrese un monto mayor a 0")) return false;
              datos.monto = montoTexto(n);
              pasoFecha();
            },
          },
        ],
      });
    }

    function pasoFecha() {
      const hoy = isoDe(new Date());
      const previa = parsearFecha(datos.fecha);
      const fecha = campo("Fecha en que recibirá el paquete", "date", previa ? isoDe(previa) : hoy);
      fecha.input.min = hoy;
      abrirDialogo({
        titulo: titulo(4, "Fecha de recepción"),
        contenido: fecha.div,
        botones: [
          cancelar,
          { texto: "Atrás", accion: () => pasoMonto() },
          {
            texto: "Listo",
            clase: "btn-primary",
            accion: () => {
              const valor = fecha.input.value;
              if (!fecha.validar(valor && valor >= isoDe(new Date()) ? "" : "Elija una fecha desde hoy")) return false;
              const [y, m, d] = valor.split("-").map(Number);
              datos.fecha = fechaTexto(new Date(y, m - 1, d));
              resolve(datos);
            },
          },
        ],
      });
    }

    pasoMedio();
  });
}
