// SPEC-IA-01: mide los tokens reales de un análisis por foto con el modelo del piloto y guarda el resultado.
// Usa una imagen de prueba del tamaño de una foto de celular (4.000 × 3.000); los tokens de una imagen dependen de su
// tamaño y no de lo que muestra. No imprime claves ni las respuestas de la IA.
// Uso (desde backend): node --env-file=.env rendimiento/consumo_ia.mjs
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

process.env.GEMINI_MODELO = process.env.GEMINI_MODELO_MEDICION ?? 'gemini-3.1-flash-lite';
process.env.GEMINI_MODELOS_RESPALDO = '';
const { detectarEnFotos } = await import('../src/modules/solicitudes/interpreteFoto.js');
const { costoUsd } = await import('../src/modules/solicitudes/ia/precios.js');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000"><rect width="4000" height="3000" fill="#d8d2c4"/>
<rect x="1700" y="1200" width="600" height="800" rx="40" fill="#f4f4f4" stroke="#999" stroke-width="12"/>
<circle cx="1880" cy="1600" r="40" fill="#333"/><circle cx="2120" cy="1600" r="40" fill="#333"/>
<ellipse cx="2000" cy="1350" rx="260" ry="140" fill="#2b2015" opacity="0.8"/></svg>`;
const foto = (await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()).toString('base64');

const mediciones = [];
for (const fotos of [1, 1, 1, 3, 3]) {
  const r = await detectarEnFotos(Array(fotos).fill(foto));
  mediciones.push({ fotos, modelo: r.modelo, tokens_entrada: r.uso?.entrada, tokens_salida: r.uso?.salida, costo_usd: costoUsd(r.modelo, r.uso) });
  console.log(JSON.stringify(mediciones.at(-1)));
}
const salida = { fecha: new Date().toISOString(), mediciones };
writeFileSync(new URL('./resultados/consumo_ia.json', import.meta.url), JSON.stringify(salida, null, 2));
process.exit(0);
