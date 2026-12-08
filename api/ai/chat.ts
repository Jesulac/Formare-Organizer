import { processAiChatRequest } from '../../src/server/aiChatService';

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido. Usa POST.' });
  }

  try {
    const { messages, context } = req.body || {};
    const result = await processAiChatRequest({ messages, context });
    return res.status(200).json({ ok: true, ...result });
  } catch (err: any) {
    return res.status(500).json({
      error:
        err?.message ||
        'No se pudo hablar con el asistente de IA. Inténtalo de nuevo.',
    });
  }
}
