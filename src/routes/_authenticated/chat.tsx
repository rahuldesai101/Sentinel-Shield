import { createFileRoute } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useRef, useState } from "react";
import { Bot, User, Send, Loader2, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { getAiConfig } from "@/lib/ai-config";
import { supabase } from "@/integrations/supabase/client";
import { ChatMarkdown } from "@/components/chat-markdown";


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
      prepareSendMessagesRequest: async ({ messages }) => {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        return {
          body: { messages, ai: getAiConfig() },
          headers: (token ? { Authorization: `Bearer ${token}` } : {}) as Record<string, string>,
        };
      },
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
    <div className="flex min-w-0 flex-col h-[calc(100dvh-10rem)] lg:h-[calc(100dvh-8rem)]">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <div className="panel-label flex items-center gap-2 text-muted-foreground"><Sparkles className="h-3.5 w-3.5" /> Assistant</div>
          <h1 className="display-page mt-2">S.E.N.T.I.N.A.L</h1>
          <p className="meta mt-2 text-muted-foreground">Ask about scams, paste suspicious content, or get help using Sentinel.</p>
        </div>
        {messages.length > 0 && (
          <button onClick={clear} className="btn-mono-ghost shrink-0">
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </header>

      <div ref={scrollRef} className="mt-4 min-w-0 flex-1 space-y-4 overflow-y-auto border border-border p-3 sm:p-4">
        {messages.length === 0 && (
          <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-4 p-4 text-center">
            <div className="grid h-14 w-14 place-items-center border border-border mono-invert"><Bot className="h-7 w-7" /></div>
            <div className="min-w-0">
              <div className="panel-label">S.E.N.T.I.N.A.L</div>
              <p className="meta mt-2 max-w-md text-muted-foreground">Ask me anything about spam, scams, or your scan results.</p>
            </div>
            <div className="mt-2 grid w-full max-w-lg grid-cols-1 border border-border sm:grid-cols-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => setInput(s)} className="-mb-px -mr-px border-b border-r border-border p-3 text-left font-mono text-[0.7rem] leading-relaxed glass-hover">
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
            <div key={m.id} className={`flex min-w-0 gap-3 ${isUser ? "justify-end" : ""}`}>
              {!isUser && <div className="grid h-8 w-8 shrink-0 place-items-center border border-border mono-invert"><Bot className="h-4 w-4" /></div>}
              <div className={`max-w-[82%] min-w-0 border-2 px-3 py-2.5 text-sm leading-relaxed ${isUser ? "border-foreground mono-invert whitespace-pre-wrap" : "border-border bg-background"}`} style={{ overflowWrap: "anywhere" }}>
                {isUser ? (
                  text || <span className="opacity-60">…</span>
                ) : text ? (
                  <ChatMarkdown>{text}</ChatMarkdown>
                ) : (
                  <span className="opacity-60">…</span>
                )}
              </div>
              {isUser && <div className="grid h-8 w-8 shrink-0 place-items-center border border-border"><User className="h-4 w-4" /></div>}
            </div>
          );
        })}


        {status === "submitted" && (
          <div className="flex gap-3">
            <div className="grid h-8 w-8 shrink-0 place-items-center border border-border mono-invert"><Bot className="h-4 w-4" /></div>
            <div className="flex items-center gap-2 border border-border px-3 py-2.5">
              <Loader2 className="h-4 w-4 animate-spin" /> <span className="meta">Thinking…</span>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={submit} className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(e); } }}
          placeholder="Ask Sentinel anything…"
          aria-label="Message"
          rows={1}
          maxLength={4000}
          className="field max-h-40 resize-none"
        />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Send message" className="grid h-12 w-12 shrink-0 place-items-center border border-border mono-invert hover:bg-background hover:text-foreground disabled:opacity-45">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}

