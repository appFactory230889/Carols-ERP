// Logo de cada medio de envío. Va aparte de envio.js para que una copia vieja en caché no rompa la página.
import { DELIVERY, EXPRESS, ENCOMIENDA } from "./envio.js";

const ICONOS = {
  [DELIVERY]: "img/envio/delivery-santa-ana.png",
  [EXPRESS]: "img/envio/express-el-salvador.png",
  [ENCOMIENDA]: "img/envio/pedidos-express.png",
};

// Imagen del medio, o null si el pedido no tiene uno.
export function iconoDeEnvio(medio, lado = 44) {
  if (!ICONOS[medio]) return null;
  const img = document.createElement("img");
  img.className = "icono-envio";
  img.src = ICONOS[medio];
  img.alt = ""; // el nombre del medio siempre va escrito al lado
  img.width = lado;
  img.height = lado;
  return img;
}

// Escribe el texto en el elemento, con el logo delante si corresponde.
export function pintarConIcono(elemento, medio, texto, lado) {
  const img = iconoDeEnvio(medio, lado);
  elemento.textContent = texto;
  elemento.classList.toggle("con-icono-envio", Boolean(img));
  if (img) elemento.prepend(img);
}
