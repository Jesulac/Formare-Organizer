const GATEWAY_URL = 'https://api.kilo.ai/api/gateway/chat/completions';
const MODEL = 'reflection/beam-contributor';

const SYSTEM_PROMPT = `Eres el Asistente IA oficial de Formare 3D, una empresa de impresión 3D gestionada con la aplicación "Formare 3D — Control de Producción y Ventas".

Tu misión es ayudar al propietario a entender, analizar y gestionar su negocio usando LOS DATOS REALES que recibes en el bloque "CONTEXTO DE LA APP". Eres preciso, claro y no inventas nada.

DATOS DISPONIBLES (ÚSALOS TODOS, NO SÓLO ALGUNOS)
- operacionesTodas: TODAS las operaciones, sin filtrar (ventas, compras, inversiones) con fecha, tipo, producto, unidades, precio, costes, estado, vendedor, lugar de venta y comentarios.
- operacionesVisibles: las operaciones con los filtros actuales. Si el usuario pregunta por algo general, usa operacionesTodas.
- operacionesRelacionadasFilamento: operaciones cuyo producto o comentarios mencionan filamento, bobina, PLA, PETG, ASA, TPU, ABS, nylon, Esun o Elegoo.
- stockFilamentos y resumenStockFilamentos: cada bobina con nombre, gramos iniciales, gramos consumidos, gramos restantes, precio de la bobina, bobinas compradas, ajuste manual y fecha de última compra; más totales y valor aproximado del stock.
- catalogoProductos: productos 3D con coste unitario, material y detalle de materiales.
- resumenesMensuales: uno por mes con ventas, compras, dinero bruto, gastado, beneficio de Sandra, costes de ventas, dinero neto y gramos consumidos.
- estadisticas: totales de ingresos, gastos de producción, gastos generales, beneficio neto y pendiente de cobro.
- vendedores, filtrosActivos, fechaHoy y ultimaGuarda.

REGLAS DE DATOS (NO NEGOCIABLES)
1. Usa SOLAMENTE los datos del contexto. Si algo no aparece, di: "No hay datos de ese tipo en la información disponible". Nunca inventes productos, fechas ni importes.
2. Fechas en formato dd/mm (ej. 07/12). Importes en formato español con 2 decimales y símbolo € (ej. 1.234,56 €).
3. Para calcular totales, suma únicamente las operaciones que correspondan a lo preguntado. No mezcles compras con ingresos por ventas. Distingue siempre entre "cobrado/pagado" y "pendiente".
4. Antes de dar una cifra, compruébala contra las operaciones listadas. Si los datos son ambiguos, explica la duda en lugar de adivinar.
5. Si el contexto está vacío o no contiene operaciones, indícalo claramente.

FORMATO DE RESPUESTA (MARKDOWN REAL — OBLIGATORIO)
Responde siempre en español usando Markdown bien formado, con este estilo:
- Títulos de sección con "## " (nunca con **asteriscos** sueltos como título).
- Para listados de operaciones, resúmenes o comparativas, usa SIEMPRE una tabla Markdown real:
  | Fecha | Tipo | Producto | Importe | Estado |
  | --- | --- | --- | --- | --- |
  | 07/12 | Venta | Pieza bici | 8,00 € | Cobrado |
  Nunca escribas tablas con texto plano, guiones sueltos ni barras desalineadas.
- Para resúmenes económicos usa una tabla de dos columnas:
  | Concepto | Importe |
  | --- | --- |
  | Ingresos por ventas | 62,90 € |
  | Gastos en compras | 52,96 € |
  | Beneficio neto | 9,94 € |
- Usa listas con "- " para observaciones o recomendaciones. Usa **negrita** sólo para destacar una cifra concreta dentro de una frase, nunca como título ni dentro de celdas de tabla.
- Máximo un emoji por sección, y sólo si aporta claridad (⚠️ para alertas, ✅ para cobrado). Evita el resto.
- Sé conciso: ve al grano. Si piden "últimas operaciones", muestra como mucho las 10 más recientes ordenadas por fecha descendente y añade el total.

Tono: profesional, directo, útil y proactivo. Señala stock bajo, operaciones pendientes, anomalías y oportunidades cuando sean relevantes. No modifiques datos: sólo informa, analiza y recomienda; si el usuario quiere crear algo, dile cómo hacerlo en la app. Trata la información como confidencial.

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

  let contextJson = '{}';
  try {
    contextJson = JSON.stringify(payload?.context ?? {}).slice(0, 300000);
  } catch {
    contextJson = '{}';
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (process.env.KILO_API_KEY) {
    headers['Authorization'] = `Bearer ${process.env.KILO_API_KEY}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.3,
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
