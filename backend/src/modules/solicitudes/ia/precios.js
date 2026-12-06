// Precios de la IA de visión en dólares por millón de tokens (SPEC-IA-01, R2). Revisados el 06-12-2026:
// gemini-3.1-flash-lite según el anuncio de Google; gemini-3.5-flash según la lista de precios de Vertex AI.
// Un modelo sin precio conocido se cobra con el precio más alto de la tabla, para no subestimar el gasto.
export const PRECIOS_IA = {
  'gemini-3.1-flash-lite': { entrada: 0.25, salida: 1.5 },
  'gemini-3.5-flash': { entrada: 1.5, salida: 9 },
};

const MAS_CARO = Object.values(PRECIOS_IA).reduce((a, b) => (b.entrada + b.salida > a.entrada + a.salida ? b : a));

// Gemini informa la versión exacta (por ejemplo «gemini-3.1-flash-lite-001»): se busca el precio por prefijo.
export function precioDe(modelo = '') {
  const clave = Object.keys(PRECIOS_IA).sort((a, b) => b.length - a.length).find((m) => modelo.startsWith(m));
  return clave ? PRECIOS_IA[clave] : MAS_CARO;
}

export function costoUsd(modelo, uso) {
  if (!uso) return 0;
  const p = precioDe(modelo);
  return ((uso.entrada ?? 0) * p.entrada + (uso.salida ?? 0) * p.salida) / 1_000_000;
}
