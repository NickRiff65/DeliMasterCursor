# SPEC-IA-01 · Control del consumo de la IA de visión

Estado: aprobada · Fecha: 06-12-2026 · Historia relacionada: HU-08 (pedir con sus palabras o con una foto)

## 1. Problema

La detección del problema por foto (`POST /api/solicitudes/analizar-fotos`) llama a Gemini. Hoy tiene límites de uso
(hasta 3 fotos por análisis, 15 análisis por hora por usuario y fotos reducidas a 1.568 px por lado), pero no mide cuánto consume:
la respuesta de Gemini trae los tokens usados (`usageMetadata`) y el servidor los descarta. Sin esa medición no se puede
saber cuánto cuesta cada análisis, ni poner un tope de gasto, ni llevar ese costo al modelo económico.

## 2. Comportamiento esperado

| ID | Regla |
|---|---|
| R1 | Cada análisis que llega a la IA se registra en `consumo_ia`: usuario, modelo que respondió, número de fotos, tokens de entrada y de salida, costo en dólares y si terminó bien. No se guardan las fotos ni el texto de la respuesta. |
| R2 | El costo se calcula con el precio por millón de tokens de cada modelo (`ia/precios.js`). Un modelo sin precio conocido se cobra con el precio más alto de la tabla, para no subestimar. |
| R3 | Presupuesto mensual del servicio: `IA_PRESUPUESTO_MENSUAL_USD` (por omisión, US$5). Si el gasto del mes calendario (hora de Chile) ya lo alcanzó, no se llama a la IA y se responde 503 `IA_NO_DISPONIBLE`, igual que cuando la IA no está configurada: la app ya sabe volver al pedido escrito. |
| R4 | Cuota mensual por cliente: `IA_CUOTA_MENSUAL_USUARIO` (por omisión, 30 análisis). Al alcanzarla se responde 503 `IA_NO_DISPONIBLE` con un mensaje que lo explica; el cliente sigue pudiendo pedir con sus palabras. |
| R5 | Un análisis que falla también cuenta para la cuota del cliente (evita reintentos sin fin), pero con costo 0 si la IA no informó tokens. |
| R6 | La administración consulta el consumo de un mes en `GET /api/admin/consumo-ia?mes=AAAA-MM`: análisis, tokens, costo en dólares y en pesos, costo promedio por análisis, uso del presupuesto y detalle por modelo. |
| R7 | Si el registro en la base falla, el cliente recibe igual su análisis (el registro no debe romper la función), y el error queda en el log. |

## 3. Interfaz

- Tabla nueva `consumo_ia` (migración 028).
- Variables de entorno opcionales: `IA_PRESUPUESTO_MENSUAL_USD`, `IA_CUOTA_MENSUAL_USUARIO`.
- Endpoint de administración: `GET /api/admin/consumo-ia?mes=AAAA-MM` (solo rol administrador; sin `mes`, el mes actual).

## 4. Plan

1. Migración 028 con la tabla y sus índices por fecha y por usuario.
2. `ia/precios.js`: tabla de precios y función `costoUsd(modelo, uso)`.
3. `ia/consumo.js`: `verificarCupo(usuarioId)`, `registrarConsumo(...)` y `resumenMes(mes)`.
4. Integrar en `analizarFotos`: verificar antes de llamar a la IA y registrar después, también si falla.
5. Endpoint de administración.
6. Pruebas automatizadas (tabla 5) y documentación.

## 5. Pruebas de aceptación

| Prueba | Verifica |
|---|---|
| Registra tokens y costo de un análisis correcto | R1, R2 |
| Un modelo sin precio usa el precio más alto | R2 |
| Con el presupuesto del mes agotado no llama a la IA y responde 503 | R3 |
| El cliente que llegó a su cuota recibe 503; otro cliente sigue pudiendo | R4 |
| Un análisis que falla cuenta para la cuota | R5 |
| El resumen del mes suma tokens y costo por modelo; solo lo ve la administración | R6 |

## 6. Precios usados (06-12-2026)

| Modelo | Entrada (US$ por millón de tokens) | Salida (US$ por millón de tokens) | Fuente |
|---|---|---|---|
| gemini-3.1-flash-lite | 0,25 | 1,50 | Anuncio de Google del modelo (marzo de 2026) |
| gemini-3.5-flash | 1,50 | 9,00 | Lista de precios de Vertex AI y reseñas del lanzamiento (mayo de 2026) |

gemini-3.5-flash-lite no tiene precio confirmado en esta fecha: se cobra con el precio más alto de la tabla (R2) hasta actualizarla.
Los precios hay que revisarlos en la página oficial de Google antes de pasar a producción.
