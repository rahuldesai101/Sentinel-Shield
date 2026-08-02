import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import sentinelLogo from "@/assets/sentinel-logo.png.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sentinel — AI spam, scam & phishing detection" },
      { name: "description", content: "Paste any message, email, URL, QR code, or attachment. Sentinel returns an instant AI verdict, confidence score, risk level, and safe next steps." },
      { property: "og:title", content: "Sentinel — AI spam, scam & phishing detection" },
      { property: "og:description", content: "Instant AI verdicts on suspicious messages, emails, URLs, QR codes and attachments — with a clear risk score and what to do next." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <Hero />
      <Marquee />
      <Capabilities />
      <VerdictBlock />
      <Process />
      <Threats />
      <Stats />
      <Voices />
      <FAQ />
      <CTA />
      <Footer />
    </div>
  );
}

/* ------------------------------- Header --------------------------------- */

function Header() {
  return (
    <header className="sticky top-0 z-50 bg-[var(--surface)] backdrop-blur-xl border-b border-[var(--hairline)]">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-3">
          <img src={sentinelLogo.url} alt="Sentinel logo" className="h-8 w-8 object-contain" />
          <span className="font-black tracking-tight text-lg">SENTINEL</span>
        </Link>
        <nav className="hidden md:flex items-center gap-8 eyebrow">
          <a href="#capabilities" className="hover:opacity-60">Capabilities</a>
          <a href="#process" className="hover:opacity-60">Process</a>
          <a href="#threats" className="hover:opacity-60">Threats</a>
          <a href="#faq" className="hover:opacity-60">FAQ</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/auth" search={{ mode: "signin" }} className="hidden sm:inline-flex px-4 py-2 eyebrow border border-transparent hover:border-[var(--hairline)]">Sign in</Link>
          <Link to="/auth" search={{ mode: "signup" }} className="inline-flex items-center gap-2 px-4 py-2 mono-invert eyebrow">
            Start free <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}

/* --------------------------------- Hero --------------------------------- */

function Hero() {
  return (
    <section className="border-b border-[var(--hairline)]">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 pt-20 pb-16 md:pt-32 md:pb-24">
        <div className="grid md:grid-cols-12 gap-8">
          <div className="md:col-span-8">
            <img src={sentinelLogo.url} alt="Sentinel logo" className="h-20 w-20 md:h-28 md:w-28 object-contain mb-8" />
            <div className="eyebrow mb-8">◼ 001 — Threat detection engine</div>
            <h1 className="display-xl">
              SEE THE<br />SCAM<br />BEFORE<br />IT SEES YOU.
            </h1>
          </div>
          <div className="md:col-span-4 flex flex-col justify-end">
            <p className="text-base md:text-lg leading-snug max-w-sm border-l border-[var(--hairline)] pl-5">
              Sentinel reads any message, email, link, QR code or file and returns a verdict in under three seconds. No noise. No decoration. Just a decision.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link to="/auth" search={{ mode: "signup" }} className="inline-flex items-center justify-between px-5 py-4 mono-invert eyebrow group">
                <span>Scan something now</span>
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </Link>
              <a href="#capabilities" className="inline-flex items-center justify-between px-5 py-4 border border-[var(--hairline)] eyebrow glass-hover">
                <span>What it detects</span>
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </div>
      <div className="border-t border-[var(--hairline)] grid grid-cols-2 md:grid-cols-4 divide-x divide-[var(--hairline)]">
        {[
          ["17+", "Threat categories"],
          ["<3s", "Verdict latency"],
          ["97%", "Detection accuracy"],
          ["24/7", "Always running"],
        ].map(([n, l]) => (
          <div key={l} className="px-6 md:px-10 py-8">
            <div className="text-4xl md:text-5xl font-black tracking-tight">{n}</div>
            <div className="eyebrow mt-2 text-muted-foreground">{l}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* --------------------------------- Marquee ------------------------------ */

function Marquee() {
  const items = ["EMAIL", "SMS", "URL", "QR CODE", "ATTACHMENT", "DM", "PHISHING", "FRAUD", "CRYPTO SCAM", "FAKE JOB", "IMPERSONATION"];
  return (
    <section className="hairline-b bg-[var(--surface)] backdrop-blur-xl overflow-hidden">
      <div className="whitespace-nowrap py-4 flex gap-12 eyebrow animate-[marquee_40s_linear_infinite]">
        {[...items, ...items, ...items].map((t, i) => (
          <span key={i} className="flex items-center gap-12">
            {t} <span className="opacity-40">◼</span>
          </span>
        ))}
      </div>
      <style>{`@keyframes marquee { from { transform: translateX(0) } to { transform: translateX(-33.33%) } }`}</style>
    </section>
  );
}

/* ------------------------------ Capabilities ---------------------------- */

function Capabilities() {
  const rows = [
    { n: "01", t: "Message scan", d: "Paste any text — SMS, WhatsApp, DMs, emails — and get a categorised verdict with a risk score." },
    { n: "02", t: "URL reputation", d: "Resolve redirects, inspect hosting, and expose phishing kits before a single click." },
    { n: "03", t: "QR shield", d: "Decode QR payloads and flag hijacked landing pages, wallets or credential harvesters." },
    { n: "04", t: "Attachment analysis", d: "Parse PDFs, invoices and documents for hidden macros, cloaked links and social-engineering cues." },
    { n: "05", t: "Sentinal AI chat", d: "Interrogate anything suspicious in a live conversation. Context follows across scans." },
    { n: "06", t: "History & drill-down", d: "Filter every scan by verdict, category, day or confidence. Click a chart, land on the evidence." },
  ];
  return (
    <section id="capabilities" className="border-b border-[var(--hairline)]">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-20 md:py-28">
        <div className="grid md:grid-cols-12 gap-8 mb-16">
          <div className="md:col-span-4 eyebrow">◼ 002 — Capabilities</div>
          <div className="md:col-span-8">
            <h2 className="display-lg">One engine.<br />Every surface.</h2>
          </div>
        </div>
        <div className="grid md:grid-cols-2 border-t border-l border-[var(--hairline)]">
          {rows.map((r) => (
            <div key={r.n} className="border-b border-r border-[var(--hairline)] p-8 md:p-10 min-h-[220px] flex flex-col justify-between glass-hover">
              <div className="eyebrow">{r.n}</div>
              <div>
                <h3 className="text-3xl md:text-4xl font-black tracking-tight leading-none">{r.t}</h3>
                <p className="mt-4 text-sm text-muted-foreground max-w-md leading-relaxed">{r.d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ Verdict Block --------------------------- */

function VerdictBlock() {
  return (
    <section className="hairline-b bg-[var(--surface)] backdrop-blur-xl">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-20 md:py-28 grid md:grid-cols-12 gap-8">
        <div className="md:col-span-5">
          <div className="eyebrow mb-8 opacity-70">◼ 003 — Verdict format</div>
          <h2 className="display-lg">Yes. No.<br />Nothing between.</h2>
          <p className="mt-6 text-base opacity-70 max-w-md">
            Every scan returns a single decision, a confidence score, a category, and the next safe action. No dashboards to interpret. No hedged language.
          </p>
        </div>
        <div className="md:col-span-7">
          <div className="border border-[var(--hairline)]">
            <div className="border-b border-[var(--hairline)] px-6 py-3 flex items-center justify-between eyebrow">
              <span>SCAN #A7-2410</span>
              <span>0.42s</span>
            </div>
            <div className="p-8 md:p-12">
              <div className="eyebrow opacity-60">Verdict</div>
              <div className="mt-2 display-lg">SCAM</div>
              <div className="mt-8 grid grid-cols-3 border-t border-[var(--hairline)]">
                <Cell label="Confidence" value="98%" />
                <Cell label="Risk" value="High" bordered />
                <Cell label="Category" value="Phishing" bordered />
              </div>
              <div className="mt-8 border-t border-[var(--hairline)] pt-6">
                <div className="eyebrow opacity-60 mb-3">Next action</div>
                <div className="text-lg font-semibold">Do not click. Report and delete.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
function Cell({ label, value, bordered = false }: { label: string; value: string; bordered?: boolean }) {
  return (
    <div className={`px-4 py-5 ${bordered ? "border-l border-[var(--hairline)]" : ""}`}>
      <div className="eyebrow opacity-60">{label}</div>
      <div className="mt-1 text-2xl font-black">{value}</div>
    </div>
  );
}

/* --------------------------------- Process ------------------------------ */

function Process() {
  const steps = [
    { n: "STEP 01", t: "Paste", d: "Drop the text, link, QR image or file into a single input." },
    { n: "STEP 02", t: "Analyse", d: "The engine cross-checks patterns, reputation, structure and intent." },
    { n: "STEP 03", t: "Decide", d: "You get a verdict, a score, a category and instructions — nothing more." },
  ];
  return (
    <section id="process" className="border-b border-[var(--hairline)]">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-20 md:py-28">
        <div className="grid md:grid-cols-12 gap-8 mb-16">
          <div className="md:col-span-4 eyebrow">◼ 004 — Process</div>
          <div className="md:col-span-8">
            <h2 className="display-lg">Three steps.<br />Under three seconds.</h2>
          </div>
        </div>
        <div className="grid md:grid-cols-3 border-t border-l border-[var(--hairline)]">
          {steps.map((s) => (
            <div key={s.n} className="border-b border-r border-[var(--hairline)] p-8 md:p-10">
              <div className="eyebrow">{s.n}</div>
              <div className="mt-8 text-6xl md:text-7xl font-black tracking-tight">{s.t}</div>
              <p className="mt-6 text-sm text-muted-foreground leading-relaxed">{s.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* --------------------------------- Threats ------------------------------ */

function Threats() {
  const cats = [
    "Phishing", "Fake job offer", "Crypto fraud", "Romance scam", "Impersonation",
    "Malware link", "Invoice fraud", "Tech support scam", "Delivery scam", "Bank alert",
    "Prize / lottery", "Investment scam", "Sextortion", "Charity scam", "Fake refund",
    "Account takeover", "Marketplace fraud",
  ];
  return (
    <section id="threats" className="border-b border-[var(--hairline)]">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-20 md:py-28">
        <div className="grid md:grid-cols-12 gap-8 mb-12">
          <div className="md:col-span-4 eyebrow">◼ 005 — Coverage</div>
          <div className="md:col-span-8">
            <h2 className="display-lg">17+ threats.<br />Continuously trained.</h2>
          </div>
        </div>
        <div className="flex flex-wrap border-t border-l border-[var(--hairline)]">
          {cats.map((c) => (
            <div key={c} className="border-r border-b border-[var(--hairline)] px-6 py-4 text-sm font-medium">
              {c}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* --------------------------------- Stats -------------------------------- */

function Stats() {
  const rows = [
    ["4.2M", "Messages scanned this year"],
    ["112K", "Scams intercepted"],
    ["48", "Countries served"],
    ["99.98%", "Uptime"],
  ];
  return (
    <section className="hairline-b bg-[var(--surface)] backdrop-blur-xl">
      <div className="mx-auto max-w-[1400px] grid grid-cols-2 md:grid-cols-4 divide-x divide-background">
        {rows.map(([n, l]) => (
          <div key={l} className="px-6 md:px-10 py-14">
            <div className="text-5xl md:text-6xl font-black tracking-tight">{n}</div>
            <div className="eyebrow mt-3 opacity-70">{l}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* --------------------------------- Voices ------------------------------- */

function Voices() {
  const items = [
    { q: "Replaces three tools we used to run. The verdict is blunt enough to act on.", n: "Priya M.", r: "Security lead, fintech" },
    { q: "The QR scan alone caught two phishing kits at an event we hosted last month.", n: "David R.", r: "IT director" },
    { q: "Fastest interface I have used all year. Paste, decision, done.", n: "Ana L.", r: "Freelance journalist" },
  ];
  return (
    <section className="border-b border-[var(--hairline)]">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-20 md:py-28">
        <div className="grid md:grid-cols-12 gap-8 mb-16">
          <div className="md:col-span-4 eyebrow">◼ 006 — Voices</div>
          <div className="md:col-span-8">
            <h2 className="display-lg">What people<br />actually say.</h2>
          </div>
        </div>
        <div className="grid md:grid-cols-3 border-t border-l border-[var(--hairline)]">
          {items.map((i, idx) => (
            <figure key={idx} className="border-b border-r border-[var(--hairline)] p-8 md:p-10 flex flex-col justify-between min-h-[300px]">
              <blockquote className="text-xl md:text-2xl font-semibold leading-tight tracking-tight">“{i.q}”</blockquote>
              <figcaption className="mt-8 eyebrow">
                <div className="text-foreground">{i.n}</div>
                <div className="text-muted-foreground mt-1">{i.r}</div>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------- FAQ --------------------------------- */

function FAQ() {
  const qs = [
    ["Is my content stored?", "Scans are private to your account and can be deleted at any time from History."],
    ["Do I need to install anything?", "No. Sentinel runs in the browser. Sign up and paste — that's it."],
    ["Which AI models do you use?", "The default engine runs on the Lovable AI gateway. You can also bring your own Groq API key from the AI Provider tab."],
    ["Can I scan files and links?", "Yes. Message, URL, QR, and attachment surfaces are covered by dedicated scanners."],
    ["How fast are results?", "Verdicts return in under three seconds for the vast majority of inputs."],
    ["Is there a free tier?", "Yes. You can create an account and start scanning immediately at no cost."],
  ];
  return (
    <section id="faq" className="border-b border-[var(--hairline)]">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-20 md:py-28">
        <div className="grid md:grid-cols-12 gap-8 mb-12">
          <div className="md:col-span-4 eyebrow">◼ 007 — Questions</div>
          <div className="md:col-span-8">
            <h2 className="display-lg">Questions,<br />answered flatly.</h2>
          </div>
        </div>
        <div className="border-t border-[var(--hairline)]">
          {qs.map(([q, a], i) => (
            <details key={i} className="border-b border-[var(--hairline)] group">
              <summary className="cursor-pointer list-none px-6 md:px-10 py-6 flex items-center justify-between gap-6">
                <span className="text-lg md:text-xl font-semibold tracking-tight">{q}</span>
                <span className="eyebrow shrink-0 transition group-open:rotate-45">＋</span>
              </summary>
              <div className="px-6 md:px-10 pb-8 text-muted-foreground max-w-3xl leading-relaxed">{a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------- CTA --------------------------------- */

function CTA() {
  return (
    <section className="hairline-b bg-[var(--surface)] backdrop-blur-xl">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-24 md:py-40">
        <div className="grid md:grid-cols-12 gap-8 items-end">
          <div className="md:col-span-8">
            <div className="eyebrow opacity-70 mb-8">◼ 008 — Start</div>
            <h2 className="display-xl">DECIDE.<br />DON'T GUESS.</h2>
          </div>
          <div className="md:col-span-4">
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="w-full inline-flex items-center justify-between border border-[var(--hairline)] px-6 py-6 eyebrow glass-hover transition"
            >
              <span>Open Sentinel</span>
              <ArrowUpRight className="h-6 w-6" />
            </Link>
            <p className="mt-4 text-xs opacity-60">Free account. No credit card. Under a minute.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------- Footer -------------------------------- */

function Footer() {
  return (
    <footer className="bg-background">
      <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-12 grid md:grid-cols-12 gap-8">
        <div className="md:col-span-6">
          <div className="flex items-center gap-3">
            <img src={sentinelLogo.url} alt="Sentinel logo" className="h-8 w-8 object-contain" />
            <span className="font-black tracking-tight text-lg">SENTINEL</span>
          </div>
          <p className="mt-4 text-sm text-muted-foreground max-w-sm">AI-powered spam, scam and phishing detection. Built for people who prefer decisions over dashboards.</p>
        </div>
        <div className="md:col-span-2 eyebrow space-y-3">
          <div className="text-muted-foreground">Product</div>
          <div><a href="#capabilities" className="hover:opacity-60">Capabilities</a></div>
          <div><a href="#process" className="hover:opacity-60">Process</a></div>
          <div><a href="#threats" className="hover:opacity-60">Threats</a></div>
        </div>
        <div className="md:col-span-2 eyebrow space-y-3">
          <div className="text-muted-foreground">Account</div>
          <div><Link to="/auth" search={{ mode: "signin" }} className="hover:opacity-60">Sign in</Link></div>
          <div><Link to="/auth" search={{ mode: "signup" }} className="hover:opacity-60">Sign up</Link></div>
        </div>
        <div className="md:col-span-2 eyebrow space-y-3">
          <div className="text-muted-foreground">Legal</div>
          <div><a href="#" className="hover:opacity-60">Privacy</a></div>
          <div><a href="#" className="hover:opacity-60">Terms</a></div>
        </div>
      </div>
      <div className="border-t border-[var(--hairline)]">
        <div className="mx-auto max-w-[1400px] px-6 md:px-10 py-6 flex items-center justify-between eyebrow">
          <span>© {new Date().getFullYear()} Sentinel</span>
          <span className="text-muted-foreground">Monolith / v1</span>
        </div>
      </div>
    </footer>
  );
}
