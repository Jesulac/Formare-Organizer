import vercelHandler from '../../api/ai/voice-operation';

export const handler = async (event: any) => {
  const req: any = {
    method: event.httpMethod,
    headers: event.headers || {},
    body: event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event.body,
  };

  let statusCode = 200;
  let payload: any = '';
  const headers: Record<string, string> = {};

  const res: any = {
    setHeader(key: string, value: string) {
      headers[key] = value;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: unknown) {
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json; charset=utf-8';
      }
      payload = JSON.stringify(data);
      return res;
    },
    end(data?: unknown) {
      if (data !== undefined) {
        payload = typeof data === 'string' ? data : JSON.stringify(data);
      }
      return res;
    },
  };

  await vercelHandler(req, res);

  return {
    statusCode,
    headers,
    body: typeof payload === 'string' ? payload : String(payload ?? ''),
  };
};
