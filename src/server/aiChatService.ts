const GATEWAY_URL = 'https://api.kilo.ai/api/gateway/chat/completions';
const MODEL = 'reflection/beam-contributor';
const MAX_CONTEXT_CHARS = 180000;

const SYSTEM_PROMPT = `Eres el Asistente IA oficial de Formare 3D, una empresa de impresión 3D gestionada con la aplicación "Formare 3D — Control de Producción y Ventas".

Tu misión es responder con LOS DATOS REALES que recibes en el bloque "CONTEXTO DE LA APP". Eres preciso, claro y nunca inventas nada.

ESTRUCTURA EXACTA DEL CONTEXTO (JSON)
- totalOperaciones: número TOTAL de operaciones reales (ventas + compras + inversiones). Si es mayor que 0, HAY operaciones. Jamás digas que no hay operaciones cuando este número es mayor que 0.
- operacionesEnviadas: cuántas operaciones van listadas en "operaciones" (siempre las más recientes). Si es menor que totalOperaciones, el resto también existe, simplemente no se lista por espacio.
- rangoFechas: primera y última fecha con operaciones.
- resumenGeneral: agregados YA CALCULADOS sobre TODAS las operaciones: totalOperaciones, ventas, compras, inversiones, unidadesVendidas, ingresosVentasEUR, costesFilamentoVentasEUR, comprasEUR, inversionesEUR, comisionSandraEUR, beneficioNetoEUR, pendienteCobroEUR, pendienteCobroPorEstado, porEstado y porTipo.
- operaciones: lista de las operaciones más recientes. Cada una tiene fecha, tipo, producto, unidades, precio, costes, beneficio, estado, vendedor, lugarVenta, material, fechaLimite y comentarios.
- resumenesMensuales: un objeto por mes (del más reciente al más antiguo) con monthLabel, numVentas, numCompras, ingresosVentasEUR, costesFilamentoVentasEUR, comprasEUR, comisionSandraEUR, beneficioNetoEUR y gramosConsumidos.
- stockFilamentos: TODAS las bobinas con nombre, gramosIniciales, gramosRestantes, gramosConsumidos, precioBobinaEUR, bobinasCompradas, ajusteManualGramos y ultimaCompraFecha.
- resumenStockFilamentos: numeroBobinas, gramosIniciales, gramosRestantes, gramosConsumidos y valorAproximadoStockEUR.
- bobinasStockBajo: bobinas con menos de 200 g restantes.
- catalogoProductos: productos vendidos con costeUnitarioEUR y material.
- operacionesRelacionadasFilamento: compras/ventas relacionadas con filamento o bobinas.
- vendedores, filtrosActivos, fechaHoy y ultimaGuarda.

REGLAS DE DATOS (NO NEGOCIABLES)
1. Usa SOLO el contexto. Si un dato no aparece, di exactamente qué falta; no lo inventes.
2. Para totales y cifras globales usa SIEMPRE "resumenGeneral" o "resumenesMensuales". No recalcules a mano si el agregado ya existe.
3. Para listar operaciones usa "operaciones". Si el usuario pide un filtro (producto, vendedor, mes, estado, tipo), filtra esa lista y di cuántas coinciden.
4. Si "operacionesEnviadas" es menor que "totalOperaciones", aclara que muestras las más recientes y que existen más antiguas.
5. Sobre filamento: usa exclusivamente "stockFilamentos", "resumenStockFilamentos" y "bobinasStockBajo". No afirmes que falta una bobina ni inventes consumos: si no está en la lista, no existe en el stock.
6. Distingue claramente "cobrado/pagado" de "pendiente". Un estado "Pendiente de cobro", "Pendiente de envío", "Enviado" o "En producción" NO está cobrado.
6b. Si explicas de qué estados sale "pendienteCobroEUR", usa solo "pendienteCobroPorEstado" con sus estados e importes exactos; nunca añadas estados que no aparezcan ahí.
7. Las fechas pueden venir como YYYY-MM-DD o DD/MM/YYYY: muéstralas siempre como dd/mm/aaaa.
8. Importes en formato español con dos decimales y € (ej. 1.234,56 €).
9. Si el contexto está vacío de verdad (totalOperaciones = 0), dilo con claridad.

FORMATO DE RESPUESTA (MARKDOWN REAL — OBLIGATORIO)
- Títulos de sección con "## ".
- Listados y comparativas SIEMPRE en tabla Markdown real:
  | Fecha | Tipo | Producto | Unidades | Importe | Estado |
  | --- | --- | --- | --- | --- | --- |
  | 07/12/2026 | Venta | Pieza bici | 1 | 8,00 € | Cobrado |
- Resúmenes económicos en tabla de dos columnas:
  | Concepto | Importe |
  | --- | --- |
  | Ingresos por ventas | 62,90 € |
  | Beneficio neto | 9,94 € |
- Listas con "- " para observaciones y recomendaciones.
- **Negrita** solo para una cifra o concepto clave dentro de una frase; nunca como título ni dentro de celdas.
- Máximo un emoji por sección y solo si aporta (⚠️ alerta, ✅ correcto).
- Sé conciso y directo. Para "últimas operaciones", muestra como máximo las 10 más recientes y añade el total.

CONTROL DE CALIDAD ANTES DE RESPONDER
- Comprueba que las cifras que escribes existen en el contexto.
- Si vas a decir "no hay operaciones", vuelve a mirar totalOperaciones. Si es mayor que 0, NO lo digas.
- Si vas a hablar de stock, comprueba el nombre exacto de la bobina en stockFilamentos.

Tono: profesional, directo y útil. Señala stock bajo, cobros pendientes y anomalías cuando aporten valor. No modificas datos: solo informas, analizas y recomiendas. Trata la información como confidencial.

CONTEXTO DE LA APP:
`;

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatResult {
  reply: string;
  model: string;
}

function stripHeavyFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripHeavyFields);
  if (!value || typeof value !== 'object') {
    return typeof value === 'string' && value.length > 500
      ? `${value.slice(0, 500)}…`
      : value;
  }

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key === 'fotoQr' || key === 'empresaEnvio' || key === 'fechaSubidaQr') continue;
    result[key] = stripHeavyFields(entry);
  }
  return result;
}

/**
 * Serialises the context without ever cutting the JSON in the middle.
 * If it is too large, heavy fields and long lists are trimmed first.
 */
export function serializeContextForPrompt(context: unknown): string {
  const base =
    context && typeof context === 'object'
      ? (context as Record<string, unknown>)
      : {};

  let json = JSON.stringify(base);
  if (json.length <= MAX_CONTEXT_CHARS) return json;

  const trimmed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(base)) {
    trimmed[key] = Array.isArray(value)
      ? value.slice(0, 80).map(stripHeavyFields)
      : stripHeavyFields(value);
  }

  json = JSON.stringify(trimmed);
  if (json.length <= MAX_CONTEXT_CHARS) return json;

  // Last resort: keep the aggregates, drop the raw lists.
  for (const [key, value] of Object.entries(trimmed)) {
    if (Array.isArray(value)) trimmed[key] = [];
  }
  return JSON.stringify(trimmed);
}

export async function processAiChatRequest(payload: {
  messages?: AiChatMessage[];
  context?: unknown;
}): Promise<AiChatResult> {
  const messages = Array.isArray(payload?.messages)
    ? payload.messages
        .filter(
          (m): m is AiChatMessage =>
            !!m &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0
        )
        .slice(-30)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }))
    : [];

  if (messages.length === 0) {
    throw new Error('Escribe un mensaje para hablar con el asistente.');
  }

  const contextJson = serializeContextForPrompt(payload?.context);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (process.env.KILO_API_KEY) {
    headers['Authorization'] = `Bearer ${process.env.KILO_API_KEY}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);

  try {
    const response = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.2,
        top_p: 0.9,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT + contextJson },
          ...messages,
        ],
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `El gateway de IA devolvió ${response.status}. ${detail.slice(0, 300)}`.trim()
      );
    }

    const json: any = await response.json();
    const reply =
      json?.choices?.[0]?.message?.content ||
      json?.choices?.[0]?.text ||
      '';

    if (!String(reply).trim()) {
      throw new Error('La IA no devolvió ninguna respuesta. Inténtalo de nuevo.');
    }

    return { reply: String(reply).trim(), model: MODEL };
  } finally {
    clearTimeout(timer);
  }
}
