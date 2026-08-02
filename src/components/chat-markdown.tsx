import { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

function CodeTray({ code, children }: { code: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group relative my-3 overflow-hidden border border-border/50 bg-muted/30">
      <button
        type="button"
        aria-label="Copy code"
        onClick={() => {
          navigator.clipboard?.writeText(code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          });
        }}
        className="no-min-target absolute right-2 top-2 grid h-7 w-7 place-items-center border border-border/60 bg-background/70 opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
      >
        {copied ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
      </button>
      <pre className="overflow-x-auto p-3 pr-10 font-mono text-[0.72rem] leading-relaxed">{children}</pre>
    </div>
  );
}

/** Renders streamed assistant markdown in the Sentinel design system. */
export const ChatMarkdown = memo(function ChatMarkdown({ children }: { children: string }) {
  return (
    <div className="min-w-0 text-sm leading-relaxed [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mb-2 mt-4 border-b border-[color-mix(in_oklab,var(--neon)_45%,transparent)] pb-1 font-mono text-[0.85rem] font-bold uppercase tracking-[0.14em] text-foreground">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-2 mt-4 border-b border-border/70 pb-1 font-mono text-[0.78rem] font-bold uppercase tracking-[0.14em] text-foreground">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-1.5 mt-3 font-mono text-[0.72rem] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="my-2 break-words">{children}</p>,
          strong: ({ children }) => <strong className="font-bold text-foreground">{children}</strong>,
          em: ({ children }) => <em className="italic text-foreground/90">{children}</em>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--neon)] underline decoration-[color-mix(in_oklab,var(--neon)_50%,transparent)] underline-offset-2 transition-[text-shadow] hover:[text-shadow:0_0_12px_color-mix(in_oklab,var(--neon)_70%,transparent)]"
            >
              {children}
            </a>
          ),
          ul: ({ children }) => <ul className="my-2 space-y-1 pl-1">{children}</ul>,
          ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 marker:font-mono marker:text-[var(--neon)]">{children}</ol>,
          li: ({ children, ...props }) => {
            const ordered = "ordered" in props && (props as { ordered?: boolean }).ordered;
            if (ordered) return <li className="pl-1">{children}</li>;
            return (
              <li className="relative pl-4 before:absolute before:left-0 before:top-[0.55em] before:h-1.5 before:w-1.5 before:bg-[var(--neon)] before:content-['']">
                {children}
              </li>
            );
          },
          blockquote: ({ children }) => (
            <blockquote className="my-3 border-l-2 border-[var(--neon)] bg-muted/20 py-1 pl-3 text-muted-foreground">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-border/60" />,
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto border border-border/50">
              <table className="w-full border-collapse text-[0.75rem]">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-muted/40">{children}</thead>,
          th: ({ children }) => (
            <th className="border-b border-border/50 px-2.5 py-1.5 text-left font-mono text-[0.65rem] uppercase tracking-[0.12em]">
              {children}
            </th>
          ),
          td: ({ children }) => <td className="border-b border-border/30 px-2.5 py-1.5 align-top">{children}</td>,
          code: ({ className, children, ...props }) => {
            const isBlock = /language-/.test(className ?? "") || String(children).includes("\n");
            if (!isBlock) {
              return (
                <code className="border border-border/50 bg-muted/40 px-1 py-0.5 font-mono text-[0.75em] text-[var(--neon)]" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <CodeTray code={String(children).replace(/\n$/, "")}>
                <code className={className}>{children}</code>
              </CodeTray>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
});
