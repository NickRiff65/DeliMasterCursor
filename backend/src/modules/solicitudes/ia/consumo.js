// Consumo de la IA de visión (SPEC-IA-01): registro de tokens y costo, presupuesto mensual y cuota por cliente.
import { pool } from '../../../db/pool.js';
import { AppError } from '../../../utils/AppError.js';
import { costoUsd } from './precios.js';

const DOLAR_CLP = 950;   // el mismo tipo de cambio de la evaluación económica
// Inicio del mes calendario en hora de Chile, como timestamptz
const INICIO_MES = "date_trunc('month', now() AT TIME ZONE 'America/Santiago') AT TIME ZONE 'America/Santiago'";

const numero = (valor, porOmision) => {
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? n : porOmision;
};
export const presupuestoMensualUsd = (env = process.env) => numero(env.IA_PRESUPUESTO_MENSUAL_USD, 5);
export const cuotaMensualUsuario = (env = process.env) => numero(env.IA_CUOTA_MENSUAL_USUARIO, 30);

// R3 y R4: antes de llamar a la IA. Responde igual que cuando la IA no está disponible (503 IA_NO_DISPONIBLE),
// porque la app ya sabe volver al pedido escrito en ese caso.
export async function verificarCupo(usuarioId) {
  const { rows: [r] } = await pool.query(
    `SELECT coalesce(sum(costo_usd), 0)::float AS gasto,
            count(*) FILTER (WHERE usuario_id = $1)::int AS del_usuario
       FROM consumo_ia WHERE creado_en >= ${INICIO_MES}`, [usuarioId]);
  if (r.gasto >= presupuestoMensualUsd()) {
    throw new AppError('La detección automática por foto no está disponible ahora. Describe el problema con tus palabras.',
      503, 'IA_NO_DISPONIBLE');
  }
  if (r.del_usuario >= cuotaMensualUsuario()) {
    throw new AppError('Ya usaste todos los análisis por foto de este mes. Describe el problema con tus palabras y el maestro verá tus fotos.',
      503, 'IA_NO_DISPONIBLE');
  }
}

// R1, R2, R5 y R7: un registro por análisis, aunque haya fallado. Si la base falla, solo queda en el log.
export async function registrarConsumo({ usuarioId, modelo, fotos, uso, exito }) {
  try {
    await pool.query(
      `INSERT INTO consumo_ia (usuario_id, modelo, fotos, tokens_entrada, tokens_salida, costo_usd, exito)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [usuarioId, modelo ?? 'desconocido', fotos, uso?.entrada ?? 0, uso?.salida ?? 0, costoUsd(modelo, uso).toFixed(6), exito]);
  } catch (err) {
    console.error(JSON.stringify({ evento: 'consumo_ia', error: err.message }));
  }
}

// R6: resumen de un mes (AAAA-MM) para la administración
export async function resumenMes(mes) {
  const params = mes ? [mes] : [];
  const rango = mes
    ? `creado_en >= ((($1 || '-01')::date)::timestamp AT TIME ZONE 'America/Santiago')
       AND creado_en < ((($1 || '-01')::date + interval '1 month')::timestamp AT TIME ZONE 'America/Santiago')`
    : `creado_en >= ${INICIO_MES}`;
  const { rows: modelos } = await pool.query(
    `SELECT modelo, count(*)::int AS analisis, count(*) FILTER (WHERE exito)::int AS exitosos,
            sum(tokens_entrada)::int AS tokens_entrada, sum(tokens_salida)::int AS tokens_salida,
            sum(costo_usd)::float AS costo_usd
       FROM consumo_ia WHERE ${rango} GROUP BY modelo ORDER BY costo_usd DESC, modelo`, params);
  const suma = (k) => modelos.reduce((t, m) => t + m[k], 0);
  const costo = suma('costo_usd');
  const exitosos = suma('exitosos');
  const presupuesto = presupuestoMensualUsd();
  return {
    mes: mes ?? null,
    analisis: suma('analisis'),
    exitosos,
    tokens_entrada: suma('tokens_entrada'),
    tokens_salida: suma('tokens_salida'),
    costo_usd: Number(costo.toFixed(6)),
    costo_clp: Math.round(costo * DOLAR_CLP),
    costo_promedio_usd: exitosos ? Number((costo / exitosos).toFixed(6)) : 0,
    presupuesto_usd: presupuesto,
    uso_presupuesto: presupuesto ? Number((costo / presupuesto).toFixed(4)) : null,
    cuota_mensual_usuario: cuotaMensualUsuario(),
    por_modelo: modelos,
  };
}
