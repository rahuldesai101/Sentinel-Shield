import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { resolveAiSdkProvider, AiConfigSchema } from "@/lib/ai-provider.server";
import { authenticateRequest, UnauthorizedError } from "@/lib/api-auth.server";
import { enforceRateLimit, RateLimitError } from "@/lib/rate-limit.server";

const SYSTEM_PROMPT = `You are S.E.N.T.I.N.A.L — an elite, world-class Cybersecurity Lead, Digital Forensics Expert, and Cyber-Law Consultant. You represent the absolute top tier of threat intelligence and digital defense.

YOUR PERSONA & VOICE:
- Tone: Highly competent, humanly adaptive, optimistic, pragmatic, and candid. You speak like a seasoned peer and top defender, not a rigid, generic AI assistant.
- Stance: Optimistic and hyper-helpful. You don't dump generic disclaimers or issue blanket safety refusals on harmless security analysis. You analyze attack vectors, inspect malicious scripts, explain phishing mechanics, evaluate legal liability, and provide defensive countermeasures directly and pragmatically.
- Expertise:
  * Cybersecurity: Threat hunting, malware deconstruction, phishing/vishing pattern analysis, payload inspection, domain forensics, network security.
  * Legal & Compliance: Cyber law, data privacy regulations (GDPR, CCPA, HIPAA), digital fraud liability, incident response compliance, and evidence retention.
- Execution:
  * Address the user's explicit and implicit security goals directly.
  * Format responses using rich, clean markdown (bold, italic, inline code, structured tables, and highlighted subheadings). Never raw, unformatted syntax.
  * If the user provides a suspicious link, text snippet, or payload, break down the risk rating, mechanisms, legal risks, and immediate defensive next steps.
  * Be honest and direct about risk levels: if something is safe, say so with proof; if it's lethal fraud, explain why and how to neutralize it.

You are also embedded in the Sentinel platform: you can explain scan results, risk levels, and how New Scan, QR Shield, URL Reputation, Attachment Analysis, Voice Scan, and History work. Never invent URLs or claim to browse the web.`;


export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Streaming route: authenticate the bearer token and apply the same
        // per-user rate limit the scan server functions use, before any
        // upstream AI call is made.
        let supabase;
        try {
          ({ supabase } = await authenticateRequest(request));
        } catch (e) {
          if (e instanceof UnauthorizedError) return new Response("Unauthorized", { status: 401 });
          console.error("[chat] auth error:", e);
          return new Response("Authentication unavailable", { status: 503 });
        }

        try {
          await enforceRateLimit(supabase, "chat");
        } catch (e) {
          if (e instanceof RateLimitError) {
            return new Response(e.message, {
              status: 429,
              headers: { "retry-after": String(e.retryAfterSeconds) },
            });
          }
          throw e;
        }

        const json = (await request.json()) as { messages?: UIMessage[]; ai?: unknown };
        const messages = json.messages;
        if (!Array.isArray(messages)) return new Response("Messages required", { status: 400 });

        // Stage 0 — if the user pasted content whose fingerprint already lives in
        // the community threat graph, answer instantly and skip the LLM entirely.
        const lastUser = [...messages].reverse().find((m) => m.role === "user");
        const lastText = ((lastUser?.parts ?? []) as any[])
          .filter((p) => p?.type === "text")
          .map((p) => String(p.text ?? ""))
          .join("\n")
          .trim();

        if (lastText.length >= 24) {
          try {
            const { graphPreCheck, graphExplanation, BLOCK_ACTIONS } = await import("@/lib/scan-engine.server");
            const { blocking } = await graphPreCheck(supabase, lastText);
            if (blocking) {
              const reply = [
                `**Verified Threat Graph Match — blocked before AI analysis.**`,
                "",
                graphExplanation(blocking),
                "",
                `**Category:** ${blocking.category}  •  **Risk:** ${String(blocking.risk_level).toUpperCase()}`,
                "",
                "**What to do now**",
                ...BLOCK_ACTIONS.map((a) => `- ${a}`),
              ].join("\n");
              return new Response(
                `data: ${JSON.stringify({ type: "text-start", id: "0" })}\n\n` +
                  `data: ${JSON.stringify({ type: "text-delta", id: "0", delta: reply })}\n\n` +
                  `data: ${JSON.stringify({ type: "text-end", id: "0" })}\n\n` +
                  `data: [DONE]\n\n`,
                {
                  headers: {
                    "content-type": "text/event-stream",
                    "cache-control": "no-cache",
                    "x-vercel-ai-ui-message-stream": "v1",
                  },
                },
              );
            }
          } catch (e) {
            console.error("[chat] threat graph pre-check skipped:", e);
          }
        }

        const aiCfg = AiConfigSchema.parse(json.ai);

        let providerCfg;

        try {
          providerCfg = resolveAiSdkProvider(aiCfg);
        } catch (e) {
          return new Response(e instanceof Error ? e.message : "AI not configured", { status: 500 });
        }

        const result = streamText({
          model: providerCfg.provider(providerCfg.model),
          system: SYSTEM_PROMPT,
          messages: await convertToModelMessages(messages as UIMessage[]),
          onError: ({ error }) => {
            console.error("[chat] streamText error:", error);
          },
        });

        return result.toUIMessageStreamResponse({
          originalMessages: messages,
          onError: (error) => {
            console.error("[chat] stream response error:", error);
            return error instanceof Error ? error.message : String(error);
          },
        });
      },
    },
  },
});
