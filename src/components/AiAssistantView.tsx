import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Send, Bot, User, Loader2, AlertCircle, RotateCcw } from 'lucide-react';
import { AiMarkdown } from './AiMarkdown';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface AiAssistantViewProps {
  context: unknown;
}

const QUICK_PROMPTS = [
  'Resumen de este mes',
  'Últimas operaciones',
  'Stock de filamento',
  '¿Qué tengo pendiente de cobrar?',
  'Análisis de beneficios',
];

const INITIAL_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    'Hola. Tengo acceso a TODAS tus operaciones, catálogo, stock de filamentos, resúmenes mensuales y estadísticas. Pregúntame lo que quieras y te responderé con datos reales.',
};

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({ context }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || loading) return;

    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', content },
    ];
    setMessages(nextMessages);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextMessages, context }),
      });
      const data: any = await response.json().catch(() => ({}));
      if (!response.ok || data?.error) {
        throw new Error(data?.error || `Error ${response.status}`);
      }
      const reply = String(data?.reply || '').trim();
      if (!reply) throw new Error('La IA devolvió una respuesta vacía.');
      setMessages([...nextMessages, { role: 'assistant', content: reply }]);
    } catch (err: any) {
      setError(
        err?.message || 'No se pudo conectar con el asistente. Inténtalo de nuevo.'
      );
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setMessages([INITIAL_MESSAGE]);
    setInput('');
    setError(null);
  };

  return (
    <div className="ai-workspace h-full min-h-0 flex flex-col">
      <div className="ai-chat-panel flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* IA shortcut — plain icon, top right */}
        <button
          type="button"
          onClick={reset}
          title="Nueva conversación"
          className="absolute top-4 right-4 z-10 w-10 h-10 rounded-2xl grid place-items-center cursor-pointer bg-white/[0.04] ring-1 ring-white/10 text-zinc-300 hover:bg-white/[0.09] hover:text-white transition-colors"
        >
          <Sparkles className="w-5 h-5" />
        </button>

        {/* Messages */}
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-6 space-y-5 ai-scroll"
        >
          {messages.map((message, index) => {
            const isUser = message.role === 'user';
            return (
              <div
                key={`${index}-${message.role}`}
                className={`flex items-end gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="shrink-0 w-8 h-8 rounded-xl grid place-items-center bg-[#0f1218] ring-1 ring-white/10">
                    <Bot className="w-4 h-4 text-sky-300" />
                  </div>
                )}
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm ${
                    isUser
                      ? 'bg-sky-500/15 ring-1 ring-sky-400/25 text-zinc-100 rounded-br-md'
                      : 'bg-white/[0.045] ring-1 ring-white/[0.08] text-zinc-100 rounded-bl-md'
                  }`}
                >
                  {isUser ? (
                    <p className="leading-relaxed whitespace-pre-wrap">{message.content}</p>
                  ) : (
                    <AiMarkdown content={message.content} />
                  )}
                </div>
                {isUser && (
                  <div className="shrink-0 w-8 h-8 rounded-xl grid place-items-center bg-white/[0.06] ring-1 ring-white/10">
                    <User className="w-4 h-4 text-zinc-300" />
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-end gap-3 justify-start">
              <div className="shrink-0 w-8 h-8 rounded-xl grid place-items-center bg-[#0f1218] ring-1 ring-white/10">
                <Bot className="w-4 h-4 text-sky-300" />
              </div>
              <div className="bg-white/[0.045] ring-1 ring-white/[0.08] rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-2 text-sm text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                Analizando tus datos...
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-2xl ring-1 ring-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 px-4 sm:px-6 pt-3 pb-4">
          <div className="flex gap-2 overflow-x-auto pb-3 ai-scroll">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => send(prompt)}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-zinc-200 bg-white/[0.04] ring-1 ring-white/10 hover:bg-white/[0.09] hover:text-white transition-colors cursor-pointer disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                {prompt}
              </button>
            ))}
          </div>
          <form
            className="flex items-end gap-2.5"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <div className="shrink-0 w-12 h-12 rounded-2xl grid place-items-center bg-white/[0.04] ring-1 ring-white/10 text-zinc-300">
              <Bot className="w-5 h-5" />
            </div>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              rows={1}
              placeholder="Pregúntale cualquier cosa sobre tu negocio..."
              className="flex-1 resize-none rounded-2xl bg-[#11141b] ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-sky-400/40 px-4 py-3.5 text-sm text-white placeholder:text-zinc-600 min-h-[52px] max-h-40 ai-scroll"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="shrink-0 w-12 h-12 rounded-2xl grid place-items-center bg-sky-500/20 ring-1 ring-sky-400/30 text-sky-200 hover:bg-sky-500/30 transition-colors cursor-pointer disabled:opacity-35"
              title="Enviar mensaje"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </form>
          <p className="text-[10px] text-zinc-600 mt-2 text-center">
            Enter para enviar · Mayús + Enter para salto de línea
          </p>
        </div>
      </div>
    </div>
  );
};
