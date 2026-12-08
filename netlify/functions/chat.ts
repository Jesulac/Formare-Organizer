import { processAiChatRequest } from '../../src/server/aiChatService';

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export const handler = async (event: any) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: JSON_HEADERS, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { ...JSON_HEADERS, Allow: 'POST' },
      body: JSON.stringify({ error: 'Método no permitido. Usa POST.' }),
    };
  }

  const startedAt = Date.now();
  let messageCount = 0;

  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event.body || '{}';
    const body = JSON.parse(rawBody);
    messageCount = Array.isArray(body?.messages) ? body.messages.length : 0;

    const result = await processAiChatRequest({
      messages: body?.messages,
      context: body?.context,
    });

    console.log(`[ai-chat] ok ${Date.now() - startedAt}ms messages=${messageCount}`);

    return {
      statusCode: 200,
      headers: JSON_HEADERS,
      body: JSON.stringify({ ok: true, ...result }),
    };
  } catch (err: any) {
    const message =
      err?.message || 'No se pudo hablar con el asistente de IA. Inténtalo de nuevo.';
    console.error(
      `[ai-chat] error ${Date.now() - startedAt}ms messages=${messageCount}: ${message}`
    );

    return {
      statusCode: 500,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: message }),
    };
  }
};
