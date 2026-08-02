import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { recordSimulationEvent } from "@/lib/enterprise.functions";
import { X, MailWarning, Flag, MousePointerClick, GraduationCap, CheckCircle2, XCircle, Lightbulb } from "lucide-react";

export type DrillSim = {
  id: string;
  org_id: string;
  name: string;
  channel: string;
  difficulty: string;
  sender_label: string;
  subject: string;
  body: string;
  lure_label: string;
  red_flags: string[];
  micro_lesson: {
    headline?: string;
    why_it_worked?: string;
    tells?: string[];
    do_instead?: string[];
    quiz?: { question: string; options: string[]; answer_index: number } | null;
  };
};

/**
 * The employee side of the phishing range: renders the inert simulated
 * message, records open / click / report telemetry, and drops the user into an
 * interactive micro-lesson the moment they interact.
 */
export function SimulationDrill({ sim, onClose, onEvent }: { sim: DrillSim; onClose: () => void; onEvent?: () => void }) {
  const record = useServerFn(recordSimulationEvent);
  const [outcome, setOutcome] = useState<"clicked" | "reported" | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);

  const send = (event_type: "delivered" | "opened" | "clicked" | "reported") => {
    void record({ data: { simulation_id: sim.id, org_id: sim.org_id, event_type } as any })
      .then(() => onEvent?.())
      .catch(() => {});
  };

  useEffect(() => {
    send("delivered");
    send("opened");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim.id]);

  const act = (kind: "clicked" | "reported") => {
    setOutcome(kind);
    send(kind);
  };

  const lesson = sim.micro_lesson ?? {};
  const quiz = lesson.quiz ?? null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-6">
      <div className="panel relative w-full max-w-2xl min-w-0 bg-[var(--surface-strong)] backdrop-blur-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <div className="panel-label flex items-center gap-2 text-muted-foreground">
              <MailWarning className="h-3.5 w-3.5" /> Training simulation · {sim.channel} · {sim.difficulty}
            </div>
            <h3 className="mt-1 truncate text-lg font-black uppercase tracking-tight">{sim.name}</h3>
          </div>
          <button onClick={onClose} aria-label="Close drill" className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[var(--hairline)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {!outcome ? (
          <div className="space-y-4 p-4 sm:p-6">
            <div className="rounded-md border border-border bg-[var(--surface)] p-4">
              <div className="meta text-muted-foreground">From</div>
              <div className="truncate font-mono text-sm font-bold">{sim.sender_label}</div>
              <div className="meta mt-3 text-muted-foreground">Subject</div>
              <div className="break-words text-sm font-bold">{sim.subject}</div>
              <div className="mt-3 whitespace-pre-wrap break-words border-t border-border pt-3 text-sm leading-relaxed">{sim.body}</div>
            </div>

            <p className="meta text-muted-foreground">
              This message is synthetic and completely inert — no links resolve and nothing is sent anywhere. Respond as you would in your inbox.
            </p>

            <div className="flex flex-wrap gap-2">
              <button onClick={() => act("clicked")} className="btn-mono min-h-11 flex-1">
                <MousePointerClick className="h-4 w-4" /> {sim.lure_label || "Open the link"}
              </button>
              <button onClick={() => act("reported")} className="btn-mono min-h-11 flex-1 border-[var(--success)] text-[var(--success)]">
                <Flag className="h-4 w-4" /> Report as phishing
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5 p-4 sm:p-6">
            <div className={`flex items-start gap-3 rounded-md border p-4 ${outcome === "reported" ? "status-safe" : "status-danger"}`}>
              {outcome === "reported" ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0" />}
              <div className="min-w-0">
                <div className="text-lg font-black uppercase tracking-tight">
                  {outcome === "reported" ? "Correctly reported" : "You took the bait"}
                </div>
                <p className="meta mt-1 break-words opacity-90">
                  {outcome === "reported"
                    ? "In a real campaign this would have alerted your security team within seconds."
                    : "In a real campaign this click would have handed over credentials or dropped a payload. Here it only unlocks the lesson."}
                </p>
              </div>
            </div>

            <div className="min-w-0">
              <h4 className="panel-label mb-2 flex items-center gap-2 text-muted-foreground">
                <GraduationCap className="h-3.5 w-3.5" /> {lesson.headline || "What gave it away"}
              </h4>
              {lesson.why_it_worked && <p className="text-sm leading-relaxed break-words">{lesson.why_it_worked}</p>}
            </div>

            {!!lesson.tells?.length && (
              <div className="min-w-0">
                <h4 className="panel-label mb-2 text-muted-foreground">Tells you could have spotted</h4>
                <ul className="space-y-1.5">
                  {lesson.tells.map((t, i) => (
                    <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
                      <span className="break-words">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!!lesson.do_instead?.length && (
              <div className="min-w-0">
                <h4 className="panel-label mb-2 text-muted-foreground">Do this instead</h4>
                <ul className="space-y-1.5">
                  {lesson.do_instead.map((t, i) => (
                    <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-sm">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" />
                      <span className="break-words">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {quiz && (
              <div className="min-w-0 rounded-md border border-border p-4">
                <h4 className="panel-label mb-2 text-muted-foreground">Quick check</h4>
                <p className="text-sm font-bold break-words">{quiz.question}</p>
                <div className="mt-3 space-y-2">
                  {quiz.options.map((o, i) => {
                    const chosen = answer === i;
                    const correct = i === quiz.answer_index;
                    const tone = answer === null ? "" : correct ? "status-safe" : chosen ? "status-danger" : "opacity-50";
                    return (
                      <button
                        key={i}
                        onClick={() => setAnswer(i)}
                        disabled={answer !== null}
                        className={`flex w-full items-center gap-2 rounded-md border border-border px-3 py-3 text-left text-sm transition-colors hover:bg-white/5 ${tone}`}
                      >
                        <span className="font-mono text-xs opacity-70">{String.fromCharCode(65 + i)}</span>
                        <span className="break-words">{o}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button onClick={onClose} className="btn-mono min-h-11 w-full">Finish lesson</button>
          </div>
        )}
      </div>
    </div>
  );
}
