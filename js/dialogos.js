// Diálogo armado al vuelo con las mismas clases .modal del sitio.
// botones: [{ texto, clase, accion }] — si accion devuelve false, el diálogo queda abierto.
export function abrirDialogo({ titulo, contenido, botones = [] }) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.setAttribute("role", "dialog");

  const h2 = document.createElement("h2");
  h2.textContent = titulo;
  modal.appendChild(h2);
  if (contenido) modal.appendChild(contenido);

  const acciones = document.createElement("div");
  acciones.className = "modal-actions";
  acciones.style.flexWrap = "wrap";
  const cerrar = () => overlay.remove();
  const elementos = botones.map(({ texto, clase = "btn-outline", accion }) => {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "btn " + clase;
    boton.textContent = texto;
    boton.addEventListener("click", () => {
      if (!accion || accion() !== false) cerrar();
    });
    acciones.appendChild(boton);
    return boton;
  });
  modal.appendChild(acciones);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  return { cerrar, modal, botones: elementos };
}

export function parrafo(texto, { negrita = false } = {}) {
  const p = document.createElement("p");
  p.style.margin = "0 0 6px";
  p.style.whiteSpace = "pre-line";
  if (negrita) p.style.fontWeight = "700";
  p.textContent = texto;
  return p;
}

export function bloque(...hijos) {
  const div = document.createElement("div");
  div.append(...hijos.filter(Boolean));
  return div;
}
