import { describe, test, before, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import sharp from 'sharp';
import { hayBaseDeDatos, motivoOmision, prepararBase, limpiarBase, partirNombre } from './helpers/db.js';
import { costoUsd, precioDe } from '../src/modules/solicitudes/ia/precios.js';

// SPEC-IA-01: control del consumo de la IA de visión (docs/especificaciones/SPEC-IA-01-control-consumo-ia.md).
// Cada prueba indica la regla de la especificación que verifica. Nunca se llama a la IA real.
describe('Precios de la IA (SPEC-IA-01, R2)', () => {
  test('calcula el costo con el precio por millón de tokens del modelo', () => {
    // 1.000 tokens de entrada a US$0,25 y 200 de salida a US$1,50 por millón
    assert.equal(costoUsd('gemini-3.1-flash-lite', { entrada: 1000, salida: 200 }), 0.00055);
    assert.equal(costoUsd('gemini-3.1-flash-lite', null), 0);
  });

  test('reconoce la versión exacta que informa Gemini y cobra el precio más alto a un modelo desconocido', () => {
    assert.deepEqual(precioDe('gemini-3.1-flash-lite-001'), precioDe('gemini-3.1-flash-lite'));
    assert.deepEqual(precioDe('modelo-nuevo'), { entrada: 1.5, salida: 9 });
  });
});

describe('Control del consumo de la IA (SPEC-IA-01)', { skip: !hayBaseDeDatos && motivoOmision }, () => {
  let app, pool, usarAnalizadorFotos, firmarToken;
  let cliente, otroCliente, admin;
  let foto;
  let n = 0;
  const ENV = ['IA_PRESUPUESTO_MENSUAL_USD', 'IA_CUOTA_MENSUAL_USUARIO'];
  const respaldoEnv = {};

  before(async () => {
    pool = await prepararBase();
    ({ usarAnalizadorFotos } = await import('../src/modules/solicitudes/interpreteFoto.js'));
    ({ firmarToken } = await import('../src/modules/auth/auth.servicio.js'));
    const { crearApp } = await import('../src/app.js');
    app = crearApp();
    foto = (await sharp({ create: { width: 400, height: 300, channels: 3, background: '#777777' } }).jpeg().toBuffer()).toString('base64');
    for (const k of ENV) respaldoEnv[k] = process.env[k];
  });
  after(() => pool.end());
  afterEach(() => {
    usarAnalizadorFotos(null);
    for (const k of ENV) {
      if (respaldoEnv[k] === undefined) delete process.env[k];
      else process.env[k] = respaldoEnv[k];
    }
  });

  async function registrar(nombre) {
    n++;
    const { body } = await request(app).post('/api/auth/registro')
      .send({ rol: 'cliente', ...partirNombre(nombre), email: `consumo${n}@test.cl`, password: 'clave1234', acepta_terminos: true, comuna: 'Chillán' });
    return { id: body.usuario.id, token: body.token };
  }
  const como = (u) => (req) => req.set('Authorization', `Bearer ${u.token}`);
  const analizar = (u) => como(u)(request(app).post('/api/solicitudes/analizar-fotos')).send({ fotos: [foto, foto] });
  const respuesta = {
    categoria: 'electricidad', confianza: 'alta', descripcion: 'El enchufe tiene marcas de quemado.',
    peligro: null, pregunta: null, fotos_principal: [1], otros_trabajos: [],
  };
  const conIa = (uso = { entrada: 2000, salida: 300 }) =>
    usarAnalizadorFotos(async () => respuesta, { uso, modelo: 'gemini-3.1-flash-lite' });
  const registros = async () => (await pool.query('SELECT * FROM consumo_ia ORDER BY id')).rows;

  beforeEach(async () => {
    await limpiarBase(pool);
    cliente = await registrar('Ana Pérez');
    otroCliente = await registrar('Berta Soto');
    const { rows } = await pool.query(
      "INSERT INTO usuarios (rol, nombre, email, password_hash) VALUES ('admin', 'Equipo', 'admin@test.cl', 'x') RETURNING id, rol");
    admin = { id: rows[0].id, token: firmarToken(rows[0]) };
  });

  test('R1 y R2: registra el modelo, las fotos, los tokens y el costo de cada análisis, sin guardar las fotos', async () => {
    conIa();
    const res = await analizar(cliente);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const [r] = await registros();
    assert.equal(r.usuario_id, cliente.id);
    assert.equal(r.modelo, 'gemini-3.1-flash-lite');
    assert.equal(r.fotos, 2);
    assert.equal(r.tokens_entrada, 2000);
    assert.equal(r.tokens_salida, 300);
    assert.equal(Number(r.costo_usd), 0.00095);   // 2.000 × 0,25 + 300 × 1,50, por millón
    assert.equal(r.exito, true);
    assert.deepEqual(Object.keys(r).sort(),
      ['costo_usd', 'creado_en', 'exito', 'fotos', 'id', 'modelo', 'tokens_entrada', 'tokens_salida', 'usuario_id']);
  });

  test('R3: con el presupuesto del mes agotado no llama a la IA y la app vuelve al pedido escrito', async () => {
    process.env.IA_PRESUPUESTO_MENSUAL_USD = '0.001';
    let llamadas = 0;
    usarAnalizadorFotos(async () => { llamadas++; return respuesta; }, { uso: { entrada: 4000, salida: 0 }, modelo: 'gemini-3.1-flash-lite' });
    assert.equal((await analizar(cliente)).status, 200);   // gasta US$0,001
    const res = await analizar(otroCliente);
    assert.equal(res.status, 503);
    assert.equal(res.body.error.codigo, 'IA_NO_DISPONIBLE');
    assert.equal(llamadas, 1);
  });

  test('R4: el cliente que llegó a su cuota recibe 503 y otro cliente sigue pudiendo', async () => {
    process.env.IA_CUOTA_MENSUAL_USUARIO = '2';
    conIa();
    assert.equal((await analizar(cliente)).status, 200);
    assert.equal((await analizar(cliente)).status, 200);
    const res = await analizar(cliente);
    assert.equal(res.status, 503);
    assert.equal(res.body.error.codigo, 'IA_NO_DISPONIBLE');
    assert.match(res.body.error.mensaje ?? res.body.error.message ?? JSON.stringify(res.body), /análisis por foto de este mes/);
    assert.equal((await analizar(otroCliente)).status, 200);
  });

  test('R5: un análisis que falla cuenta para la cuota, con costo cero', async () => {
    process.env.IA_CUOTA_MENSUAL_USUARIO = '1';
    usarAnalizadorFotos(async () => { throw new Error('falla simulada'); });
    assert.equal((await analizar(cliente)).status, 503);
    const [r] = await registros();
    assert.equal(r.exito, false);
    assert.equal(Number(r.costo_usd), 0);
    conIa();
    const res = await analizar(cliente);
    assert.equal(res.status, 503);
    assert.match(JSON.stringify(res.body), /análisis por foto de este mes/);
  });

  test('R6: el resumen del mes suma tokens y costo por modelo, y solo lo ve la administración', async () => {
    conIa();
    await analizar(cliente);
    await analizar(otroCliente);
    assert.equal((await como(cliente)(request(app).get('/api/admin/consumo-ia'))).status, 403);

    const res = await como(admin)(request(app).get('/api/admin/consumo-ia'));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const c = res.body.consumo;
    assert.equal(c.analisis, 2);
    assert.equal(c.exitosos, 2);
    assert.equal(c.tokens_entrada, 4000);
    assert.equal(c.tokens_salida, 600);
    assert.equal(c.costo_usd, 0.0019);
    assert.equal(c.costo_promedio_usd, 0.00095);
    assert.equal(c.costo_clp, 2);
    assert.equal(c.por_modelo.length, 1);
    assert.equal(c.por_modelo[0].modelo, 'gemini-3.1-flash-lite');

    const vacio = await como(admin)(request(app).get('/api/admin/consumo-ia?mes=2020-01'));
    assert.equal(vacio.body.consumo.analisis, 0);
    assert.equal((await como(admin)(request(app).get('/api/admin/consumo-ia?mes=2026-13'))).status, 422);
  });
});
