import React, { useEffect, useRef, useState } from 'react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
}

interface ToolLogItem {
  id: string;
  label: string;
  allowed?: boolean;
}

interface AcpChatPanelProps {
  episodeId: string;
  onEpisodeUpdated: () => void;
}

export const AcpChatPanel: React.FC<AcpChatPanelProps> = ({ episodeId, onEpisodeUpdated }) => {
  const sessionKey = `ep_${episodeId}`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamText, setStreamText] = useState('');
  const [toolLogs, setToolLogs] = useState<ToolLogItem[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [allowPipelineExec, setAllowPipelineExec] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setStreamText('');
    setToolLogs([]);
    setErrorMsg(null);

    const es = new EventSource(`/api/acp/events?sessionKey=${encodeURIComponent(sessionKey)}`);
    es.onmessage = (ev) => {
      try {
        const payload = JSON.parse(ev.data) as { type: string; data: Record<string, any> };
        if (payload.type === 'status') {
          setBusy(Boolean(payload.data?.busy));
        } else if (payload.type === 'chunk') {
          setStreamText((prev) => prev + String(payload.data?.text || ''));
        } else if (payload.type === 'tool_call') {
          const title = String(payload.data?.title || 'tool');
          const status = String(payload.data?.status || 'running');
          setToolLogs((prev) => [
            ...prev.slice(-8),
            { id: `${Date.now()}-${Math.random()}`, label: `[Tool] ${title} (${status})` },
          ]);
        } else if (payload.type === 'permission') {
          const allow = Boolean(payload.data?.allow);
          const reason = String(payload.data?.reason || '');
          setToolLogs((prev) => [
            ...prev.slice(-8),
            {
              id: `${Date.now()}-${Math.random()}`,
              label: `${allow ? '[IZIN]' : '[DITOLAK]'} ${reason}`,
              allowed: allow,
            },
          ]);
        } else if (payload.type === 'done') {
          setStreamText('');
          onEpisodeUpdated();
        } else if (payload.type === 'error') {
          setErrorMsg(String(payload.data?.error || 'Gagal berkomunikasi dengan agy acp.'));
        }
      } catch {
        // ignore malformed event
      }
    };
    return () => {
      es.close();
    };
  }, [sessionKey, onEpisodeUpdated]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText]);

  const sendPrompt = async (customText?: string) => {
    const text = (customText ?? promptInput).trim();
    if (!text || busy) return;
    if (!customText) setPromptInput('');
    setErrorMsg(null);
    setStreamText('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);
    setBusy(true);

    try {
      const resp = await fetch('/api/acp/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionKey, episodeId, text, allowPipelineExec }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Gagal memproses prompt ACP.');
      }
      if (json.reply) {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: 'assistant', text: String(json.reply) },
        ]);
      }
      onEpisodeUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setStreamText('');
    }
  };

  const stopAgent = async () => {
    await fetch('/api/acp/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionKey }),
    });
    setBusy(false);
    setStreamText('');
  };

  return (
    <div className="acp-panel">
      <div className="acp-header">
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={allowPipelineExec}
            onChange={(e) => setAllowPipelineExec(e.target.checked)}
          />
          <span>Izinkan `agy acp` eksekusi script pipeline (`safe_run.sh`)</span>
        </label>
        <div className="quick-prompts">
          <button
            type="button"
            className="btn-chip"
            disabled={busy}
            onClick={() =>
              void sendPrompt(
                `Audit episodes/${episodeId}/episode_manifest.json dengan 01_manifest.py --strict-visual dan perbaiki jika ada ejaan TTS/layar atau timing beat.`
              )
            }
          >
            Audit & Poles Manifest
          </button>
          <button
            type="button"
            className="btn-chip"
            disabled={busy}
            onClick={() =>
              void sendPrompt(
                `Susun naskah & episode_manifest.json lengkap sesuai 5 Hukum Visual Director untuk ${episodeId} bertema nostalgia kampung vs gadget, lalu validasi dengan 01_manifest.py.`
              )
            }
          >
            Draft Naskah + Visual v2
          </button>
        </div>
      </div>

      {toolLogs.length > 0 && (
        <div className="tool-log-box">
          {toolLogs.map((item) => (
            <div
              key={item.id}
              className={`tool-log-line ${
                item.allowed === false ? 'denied' : item.allowed === true ? 'allowed' : ''
              }`}
            >
              {item.label}
            </div>
          ))}
        </div>
      )}

      <div className="chat-scroll">
        {messages.length === 0 && !streamText && (
          <div className="chat-empty">
            Ketik ide cerita, revisi dialog, atau perintah jalankan stage pipeline untuk{' '}
            <strong>{episodeId}</strong>. AI Director (`agy acp`) akan menulis manifest di{' '}
            <code>episodes/{episodeId}/</code> dan dapat menjalankan script yang diizinkan.
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`chat-bubble ${m.role}`}>
            <div className="chat-role">{m.role === 'user' ? 'Anda' : 'AI Director (ACP)'}</div>
            <div className="chat-text">{m.text}</div>
          </div>
        ))}
        {streamText && (
          <div className="chat-bubble assistant">
            <div className="chat-role">AI Director (menulis...)</div>
            <div className="chat-text">{streamText}</div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {errorMsg && <div className="error-banner">{errorMsg}</div>}

      <div className="chat-input-row">
        <textarea
          rows={3}
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder="Contoh: Buatkan cerita 90 detik tentang hujan sore di teras rumah Abah, lalu jalankan Stage 1 & 2..."
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void sendPrompt();
            }
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !promptInput.trim()}
            onClick={() => void sendPrompt()}
          >
            {busy ? 'Proses...' : 'Kirim'}
          </button>
          {busy && (
            <button type="button" className="btn btn-cancel" onClick={() => void stopAgent()}>
              Stop
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
