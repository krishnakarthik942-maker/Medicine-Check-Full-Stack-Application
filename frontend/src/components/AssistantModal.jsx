import { useState } from 'react';
import { X, Send, Volume2, AlertTriangle, Loader2, Mic, RefreshCw, Bot } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAccessibility } from '../context/AccessibilityContext';

export default function AssistantModal({ isOpen, onClose }) {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello! I’m MediBot. Ask me about a medicine in our database, such as Dolo 650, Telma 40, or Glycomet 500. I can also read answers aloud.',
      isEmergency: false,
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const { language, speak, stopSpeaking, t } = useAccessibility();

  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  const sendMessage = async (message, appendUser = true) => {
    const userMsg = message.trim();
    if (!userMsg || loading) return;

    if (appendUser) {
      setMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    }
    setLoading(true);

    try {
      const data = await apiRequest('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({ message: userMsg, language }),
        timeoutMs: 30000,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply || 'I could not create a response. Please try again.',
          isEmergency: Boolean(data.is_emergency),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err.message || 'Unable to reach MediBot right now.',
          isEmergency: false,
          retryFor: userMsg,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const message = input.trim();
    setInput('');
    await sendMessage(message);
  };

  const handleRetry = async (message, errorIndex) => {
    setMessages((prev) => prev.filter((_, index) => index !== errorIndex));
    await sendMessage(message, false);
  };

  const handleVoiceInput = () => {
    if (!speechSupported || listening) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRec();
    const langMap = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', te: 'te-IN' };
    recognition.lang = langMap[language] || 'en-IN';
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInput(transcript);
    };
    recognition.start();
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-end sm:justify-end sm:bg-transparent sm:p-6"
      onClick={onClose}
    >
      <section
        className="flex h-[88dvh] max-h-[760px] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:h-[min(680px,calc(100vh-7rem))] sm:w-[420px] sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-blue-700 to-sky-600 px-5 py-4 text-white dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-white/15 p-2">
              <Bot className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 id="assistant-title" className="font-bold">MediBot</h2>
              <p className="text-xs text-blue-100">Medicine information assistant</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MediBot"
            className="rounded-xl p-2 text-white/90 transition hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950" aria-live="polite">
          <div className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
            MediBot provides general medicine information, not a diagnosis. Confirm treatment decisions with a doctor or pharmacist.
          </div>
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:text-[15px] ${
                  m.role === 'user'
                    ? 'rounded-br-md bg-blue-600 text-white'
                    : m.isEmergency
                    ? 'border border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200'
                    : 'rounded-bl-md bg-white text-slate-800 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                {m.isEmergency && (
                  <div className="mb-1 flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <span>Emergency Notice</span>
                  </div>
                )}
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
                {m.role === 'assistant' && (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => speak(m.text)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('readAloud')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopSpeaking}
                      className="text-xs font-semibold text-slate-500 hover:underline"
                    >
                      {t('stopSpeaking')}
                    </button>
                    {m.retryFor && (
                      <button
                        type="button"
                        onClick={() => handleRetry(m.retryFor, idx)}
                        disabled={loading}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>MediBot is thinking…</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <label htmlFor="assistant-input" className="sr-only">
            Ask MediBot a question about a medicine
          </label>
          <input
            id="assistant-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a medicine…"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:focus:ring-blue-900"
          />
          {speechSupported && (
            <button
              type="button"
              onClick={handleVoiceInput}
              disabled={listening || loading}
              aria-label="Voice input"
              className={`rounded-xl border px-3 transition disabled:opacity-50 ${
                listening
                  ? 'border-red-600 bg-red-600 text-white'
                  : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            className="rounded-xl bg-blue-600 px-4 text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </section>
    </div>
  );
}
