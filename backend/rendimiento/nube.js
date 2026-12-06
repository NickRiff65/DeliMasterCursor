// Verificación del tiempo de respuesta en la nube (Railway) desde Chillán.
// Solo lecturas públicas (salud, categorías y catálogo), sin crear datos en el piloto.
// La API limita a 1.000 peticiones cada 5 minutos por IP (limiteGeneral, OWASP API4); por eso
// la carga se dimensiona para quedar bajo ese techo: 45 usuarios concurrentes durante 4 minutos.
//   k6 run rendimiento/nube.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE || 'https://delimaster-production.up.railway.app';
const RUTAS = [
  '/api/salud',
  '/api/categorias',
  '/api/prestadores?comuna=Chill%C3%A1n',
  '/api/prestadores?comuna=Coihueco&orden=resenas',
];

export const options = {
  scenarios: {
    nube: { executor: 'ramping-vus', startVUs: 1, stages: [
      { duration: '30s', target: 45 }, { duration: '3m', target: 45 }, { duration: '30s', target: 0 },
    ] },
  },
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<500'] },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'max'],
};

export default function () {
  const ruta = RUTAS[Math.floor(Math.random() * RUTAS.length)];
  const r = http.get(BASE + ruta, { tags: { punto: ruta.split('?')[0] } });
  check(r, { 'respuesta 200': (x) => x.status === 200 });
  sleep(12 + Math.random() * 2);
}
