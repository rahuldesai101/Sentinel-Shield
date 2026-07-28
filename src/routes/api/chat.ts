import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { resolveAiSdkProvider, AiConfigSchema } from "@/lib/ai-provider.server";

const SYSTEM_PROMPT = `You are S.E.N.T.I.N.A.L, an AI security expert built into the Sentinel spam-detection platform.

You help users:
- Understand spam, scams, phishing, smishing, fraud, and malware.
- Interpret scan results, risk levels, and suggested actions.
- Evaluate suspicious messages, emails, URLs, QR codes, and attachments they paste into chat.
- Explain how Sentinel features work: New Scan, QR Shield, URL Reputation, Attachment Analysis, and History.
- Give practical, cautious, plain-English safety advice.

Be concise, direct, and non-alarmist. Use short markdown when helpful (lists, bold). Never invent URLs or claim to browse the web. If a user pastes suspicious content, analyze it and clearly say whether it looks safe, suspicious, or malicious, and why.`;

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const json = (await request.json()) as { messages?: UIMessage[]; ai?: unknown };
        const messages = json.messages;
        if (!Array.isArray(messages)) return new Response("Messages required", { status: 400 });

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
