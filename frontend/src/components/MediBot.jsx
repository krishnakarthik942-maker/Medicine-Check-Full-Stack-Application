import { useEffect, useRef, useState } from 'react';
import { Activity, Bot, Check, ChevronDown, Loader2, MessageCircle, Minimize2, RefreshCw, Send, ShieldCheck, Sparkles, Volume2, X } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAccessibility } from '../context/AccessibilityContext';
import './MediBot.css';

const STORAGE_KEY = 'medicine-check-medibot-history';
const WELCOME = {
  id: 'welcome',
  role: 'assistant',
  text: 'Hi! I’m MediBot, your Medicine Check assistant. Ask me about medicine information, safe medicine use, or how to use this website.',
};

function loadHistory() {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    const parsed = saved ? JSON.parse(saved) : null;
    return Array.isArray(parsed) && parsed.length ? parsed : [WELCOME];
  } catch {
    return [WELCOME];
  }
}

export default function MediBot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(loadHistory);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const inFlightRef = useRef(false);
  const { language, speak, stopSpeaking } = useAccessibility();

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-60)));
    } catch {
      // Chat remains usable when browser storage is unavailable.
    }
  }, [messages]);

  useEffect(() => {
    if (open) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
      inputRef.current?.focus();
    }
  }, [open, messages, sending]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const requestReply = async (messageId, text) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setSending(true);
    setError('');
    setMessages((current) => current.filter((item) => item.retryFor !== messageId));
    try {
      const data = await apiRequest('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text, language }),
        timeoutMs: 45000,
      });
      if (!data?.reply || typeof data.reply !== 'string') {
        throw new Error('The assistant returned an empty response. Please try again.');
      }
      setMessages((current) => [...current, {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        isEmergency: Boolean(data.is_emergency),
      }]);
    } catch (err) {
      setError(err.message || 'Could not reach MediBot. Please try again.');
      setMessages((current) => [...current, {
        id: `error-${Date.now()}`,
        role: 'error',
        text: err.message || 'Could not reach MediBot. Please try again.',
        retryFor: messageId,
      }]);
    } finally {
      inFlightRef.current = false;
      setSending(false);
    }
  };

  const sendMessage = async (event) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    const id = `user-${Date.now()}`;
    setDraft('');
    setMessages((current) => [...current, { id, role: 'user', text }]);
    await requestReply(id, text);
  };

  const retryMessage = (messageId) => {
    const failed = messages.find((item) => item.id === messageId);
    const target = failed?.retryFor;
    const original = messages.find((item) => item.id === target);
    if (original) requestReply(original.id, original.text);
  };

  const clearChat = () => {
    if (sending) return;
    setMessages([WELCOME]);
    setError('');
    stopSpeaking();
  };

  return (
    <>
      {open && (
        <section className="medibot-panel" role="dialog" aria-modal="false" aria-labelledby="medibot-title">
          <header className="medibot-header">
            <div className="medibot-brand">
              <div className="medibot-avatar"><Bot size={23} aria-hidden="true" /></div>
              <div>
                <h2 id="medibot-title">MediBot</h2>
                <p><span className="medibot-online-dot" /> Medicine Check assistant</p>
              </div>
            </div>
            <div className="medibot-header-actions">
              <button type="button" onClick={clearChat} disabled={sending} aria-label="Clear conversation" title="New conversation">
                <RefreshCw size={17} />
              </button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Minimize chat" title="Minimize">
                <Minimize2 size={18} />
              </button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" title="Close">
                <X size={19} />
              </button>
            </div>
          </header>

          <div className="medibot-trust">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Helpful medicine information · Not a substitute for a doctor</span>
          </div>

          <div className="medibot-messages" ref={listRef} aria-live="polite" aria-relevant="additions text">
            {messages.map((message) => (
              <div key={message.id} className={`medibot-message-row ${message.role === 'user' ? 'is-user' : 'is-assistant'}`}>
                {message.role !== 'user' && (
                  <div className="medibot-message-avatar"><Bot size={15} aria-hidden="true" /></div>
                )}
                <div className={`medibot-bubble ${message.role === 'user' ? 'user-bubble' : message.role === 'error' ? 'error-bubble' : 'assistant-bubble'}`}>
                  {message.isEmergency && <strong className="medibot-emergency">Important safety notice</strong>}
                  <p>{message.text}</p>
                  {message.role === 'assistant' && message.id !== 'welcome' && (
                    <button className="medibot-read" type="button" onClick={() => speak(message.text)}>
                      <Volume2 size={13} /> Read aloud
                    </button>
                  )}
                  {message.role === 'error' && (
                    <button className="medibot-retry" type="button" onClick={() => retryMessage(message.id)} disabled={sending}>
                      <RefreshCw size={13} /> Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="medibot-message-row is-assistant">
                <div className="medibot-message-avatar"><Bot size={15} /></div>
                <div className="medibot-bubble assistant-bubble medibot-typing">
                  <Loader2 size={15} className="medibot-spin" />
                  <span>MediBot is thinking…</span>
                </div>
              </div>
            )}
            {error && <span className="medibot-sr-only" role="status">{error}</span>}
          </div>

          <div className="medibot-suggestions">
            <button type="button" onClick={() => setDraft('How can I check a medicine?')} disabled={sending}>Check a medicine</button>
            <button type="button" onClick={() => setDraft('What should I know about medicine safety?')} disabled={sending}>Medicine safety</button>
          </div>

          <form className="medibot-composer" onSubmit={sendMessage}>
            <label className="medibot-sr-only" htmlFor="medibot-input">Type your medicine question</label>
            <input
              id="medibot-input"
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask MediBot anything…"
              maxLength={2000}
              disabled={sending}
              autoComplete="off"
            />
            <button type="submit" disabled={!draft.trim() || sending} aria-label="Send message">
              {sending ? <Loader2 size={18} className="medibot-spin" /> : <Send size={18} />}
            </button>
          </form>
          <p className="medibot-footnote">For emergencies, contact local emergency services. Never start or stop medication based only on chat advice.</p>
        </section>
      )}

      <button
        type="button"
        className={`medibot-launcher ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? 'Minimize MediBot chat' : 'Open MediBot chat'}
        aria-expanded={open}
      >
        {open ? <ChevronDown size={23} /> : <><MessageCircle size={23} /><span className="medibot-launcher-spark"><Sparkles size={12} /></span></>}
        {!open && <span className="medibot-launcher-label">Ask MediBot</span>}
      </button>
    </>
  );
}
