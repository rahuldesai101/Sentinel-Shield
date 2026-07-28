import { createFileRoute } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useRef, useState } from "react";
import { Bot, User, Send, Loader2, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getAiConfig } from "@/lib/ai-config";

const STORAGE_KEY = "sentinel:chat:messages";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [{ title: "S.E.N.T.I.N.A.L — Sentinel" }] }),
  component: ChatPage,
});

function loadMessages(): UIMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as UIMessage[]) : [];
  } catch { return []; }
}

function ChatPage() {
  const [initial] = useState<UIMessage[]>(() => loadMessages());
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const { messages, sendMessage, status, setMessages } = useChat({
    id: "sentinel-main",
    messages: initial,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      prepareSendMessagesRequest: ({ messages }) => ({ body: { messages, ai: getAiConfig() } }),
    }),
    onError: (e) => toast.error(e.message || "Chat failed"),
  });

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(messages)); } catch {}
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => { inputRef.current?.focus(); }, [status]);

  const busy = status === "submitted" || status === "streaming";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    sendMessage({ text });
    setInput("");
  };

  const clear = () => {
    setMessages([]);
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    toast.success("Conversation cleared");
  };

  const suggestions = [
    "Is this message a scam? [paste it]",
    "How do I spot a phishing email?",
    "What's the safest way to open unknown attachments?",
    "Explain my last scan result",
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] md:h-[calc(100vh-6rem)]">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" /> S.E.N.T.I.N.A.L</h1>
          <p className="text-sm text-muted-foreground">Ask about scams, paste suspicious content, or get help using Sentinel.</p>
        </div>
        {messages.length > 0 && (
          <button onClick={clear} className="text-xs inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border hover:bg-muted">
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto rounded-2xl border bg-card p-4 space-y-4">
        {messages.length === 0 && (
          <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center gap-4 p-6">
            <div className="h-14 w-14 rounded-2xl bg-primary text-primary-foreground grid place-items-center"><Bot className="h-7 w-7" /></div>
            <div>
              <div className="font-semibold">S.E.N.T.I.N.A.L</div>
              <div className="text-sm text-muted-foreground max-w-md mt-1">Powered by Lovable AI. Ask me anything about spam, scams, or your scan results.</div>
            </div>
            <div className="grid sm:grid-cols-2 gap-2 w-full max-w-lg mt-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => setInput(s)} className="text-left text-xs px-3 py-2 rounded-lg border bg-background hover:bg-muted transition">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => {
          const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
          const isUser = m.role === "user";
          return (
            <div key={m.id} className={`flex gap-3 ${isUser ? "justify-end" : ""}`}>
              {!isUser && <div className="h-8 w-8 shrink-0 rounded-lg bg-primary text-primary-foreground grid place-items-center"><Bot className="h-4 w-4" /></div>}
              <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${isUser ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                {text || <span className="opacity-60">…</span>}
              </div>
              {isUser && <div className="h-8 w-8 shrink-0 rounded-lg bg-muted grid place-items-center"><User className="h-4 w-4" /></div>}
            </div>
          );
        })}

        {status === "submitted" && (
          <div className="flex gap-3">
            <div className="h-8 w-8 shrink-0 rounded-lg bg-primary text-primary-foreground grid place-items-center"><Bot className="h-4 w-4" /></div>
            <div className="rounded-2xl px-4 py-3 bg-muted text-sm flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Thinking…
            </div>
          </div>
        )}
      </div>

      <form onSubmit={submit} className="mt-3 flex gap-2 items-end">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(e); } }}
          placeholder="Ask Sentinel anything…"
          rows={1}
          maxLength={4000}
          className="flex-1 resize-none rounded-xl border bg-card px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-ring max-h-40"
        />
        <button type="submit" disabled={busy || !input.trim()} className="h-11 w-11 grid place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50 hover:opacity-90">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}
