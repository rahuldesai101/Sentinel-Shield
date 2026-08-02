<p align="center">
  <img src="./public/sentinel.png" alt="Sentinel Logo" width="180" />
</p>

<h1 align="center">SENTINEL</h1>

<p align="center">
  <strong>Active Threat Intelligence, Synthetic Counter-Offensives & Decoupled Fraud Detection System</strong>
</p>

<p align="center">
  <a href="https://github.com/your-org/sentinel/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-000000.svg?style=for-the-badge" alt="License: MIT" />
  </a>
  <a href="https://react.dev/">
    <img src="https://img.shields.io/badge/React_19-000000?style=for-the-badge&logo=react" alt="React 19" />
  </a>
  <a href="https://vitejs.dev/">
    <img src="https://img.shields.io/badge/Vite_6-000000?style=for-the-badge&logo=vite" alt="Vite 6" />
  </a>
  <a href="https://tanstack.com/start">
    <img src="https://img.shields.io/badge/TanStack_Start-000000?style=for-the-badge" alt="TanStack Start" />
  </a>
  <a href="https://tailwindcss.com/">
    <img src="https://img.shields.io/badge/Tailwind_v4-000000?style=for-the-badge&logo=tailwindcss" alt="Tailwind CSS" />
  </a>
  <a href="https://supabase.com/">
    <img src="https://img.shields.io/badge/Supabase-000000?style=for-the-badge&logo=supabase" alt="Supabase" />
  </a>
</p>

---

## 📌 Problem Statement

Modern digital fraud, phishing, social engineering, and AI vishing operate at unprecedented speed and low marginal cost. Standard legacy security solutions suffer from critical flaws:

1. **Passive & Reactive:** Traditional scanners act like log readers—notifying users *after* credentials have been leaked or malicious payloads executed.
2. **High Latency & Heavy API Dependency:** Pure LLM security tools route every micro-payload to cloud APIs, incurring massive latency and ballooning API costs while remaining vulnerable to zero-day edge cases.
3. **Privacy Compromise:** Inspecting raw payloads, text logs, and uploaded media often means storing sensitive PII (passwords, credit card numbers, personal identifiers) in central databases.
4. **Isolated Defense Platforms:** Phishing and scam indicators reported by one user take hours or days to propagate to central security blocklists, leaving other users exposed.

---

## 💡 Solution

**Sentinel** is an ultra-fast, active-defense threat intelligence network built on top of **TanStack Start (React 19)**, **Lovable Cloud (Postgres/Auth)**, and a **Dual-AI Provider Layer**. 

Sentinel moves beyond passive scanning to offer **active counter-offensives, sub-5ms local hash lookup, deepfake audio inspection, and decentralized threat sharing**.


```

[ Incoming Payload ] ──► [ Stage 0: Community Threat Graph ] ──► [ Matched? Sub-5ms Cached Verdict ]
│
(Uncached Vector)
▼
[ Stage 1: Static Heuristics ]
│
▼
[ Stage 2: Dual-AI Classification ]
(Lovable Gateway OR Groq)
│
▼
[ Live Verdict Card + Active Honey-Payload ]

```

### Key Highlights
* **Active Counter-Offensive (Honey-Payloads):** Deploys synthetic credit card numbers, canary tracking links, and dummy data directly to scammer forms to poison their databases.
* **Hybrid 2-Stage Pipeline:** Runs static heuristics and zero-latency regex pre-filtering before invoking LLMs, saving up to 80% in API costs.
* **Privacy-First (Edge PII Sanitization):** Automatically redacts sensitive identifiers and credentials prior to database persistence.
* **Dual-AI Execution Engine:** Zero lock-in. Toggle seamlessly between server-side **Lovable AI Gateway** (`gemini-3-flash-preview`) or client-managed **Groq Keys** (`llama-3/mixtral`).

---

## 🏗️ System Architecture

Sentinel leverages TanStack Start's SSR edge worker model to enforce strict separation between public landing surfaces and authenticated client spaces while running typed RPC functions.


```
              ┌─────────────────────────────────────────────────────────┐
              │                 BROWSER / CLIENT SURFACE                │
              │  ┌───────────────────────────┐ ┌──────────────────────┐  │
              │  │   Public Routes (SSR)     │ │ Authenticated Shell  │  │
              │  │  index.tsx / auth.tsx     │ │ _authenticated/ (SSR:│  │
              │  │                           │ │  false, localStorage)│  │
              │  └─────────────┬─────────────┘ └──────────┬───────────┘  │
              └────────────────┼──────────────────────────┼──────────────┘
                               │                          │
                               ▼                          ▼
              ┌─────────────────────────────────────────────────────────┐
              │          TANSTACK START SERVER (Edge Worker)            │
              │  ┌───────────────────────────────────────────────────┐  │
              │  │ Middleware: requireSupabaseAuth (Bearer Check)    │  │
              │  └─────────────────────────┬─────────────────────────┘  │
              │                            ▼                            │
              │  ┌───────────────────────────────────────────────────┐  │
              │  │ Server Fns: scans.functions & security.functions  │  │
              │  └─────────────┬──────────────────────────┬──────────┘  │
              └────────────────┼──────────────────────────┼─────────────┘
                               │                          │
     ┌─────────────────────────┴────────┐        ┌────────┴─────────────────────────┐
     ▼                                  ▼        ▼                                  ▼

┌──────────────────┐               ┌───────────────────┐               ┌──────────────────┐
│   STAGE 0 & 1    │               │     STAGE 2:      │               │  LOVABLE CLOUD   │
│ Static Regex &   │               │ DUAL AI PROVIDERS │               │ (Postgres + Auth)│
│ Threat Hash Lookup               │                   │               │                  │
└──────────────────┘               │ ┌───────────────┐ │               └──────────────────┘
│ │Lovable Gateway│ │              │ │ scan_history  │ │
│ └───────────────┘ │              │ └───────────────┘ │
│ ┌───────────────┐ │              │ ┌───────────────┐ │
│ │   Groq API    │ │              │ │ global_threat │ │
│ └───────────────┘ │              │ └───────────────┘ │
└───────────────────┘              └───────────────────┘

```

---

## 🔄 User Workflow


```

1. SUBMIT PAYLOAD ──► User submits text, URL, QR code, file, or audio snippet.
│
2. STAGE 0 FILTER  ──► Sub-5ms SHA-256 hash check against `global_threat_graph`.
│
3. HYBRID LLM SCAN ──► If uncached, routes payload + metadata to selected AI provider.
│
4. VERDICT & PII   ──► PII is masked; verdict, confidence (0-100%), and threats are rendered.
│
5. COUNTER-DEFENSE ──► If Critical/High, user triggers Active Honey-Payloads on scammer.
│
6. BROADCAST       ──► Anonymized threat signature propagates to global threat network.

```

---

## ⚡ Features & Explanations

### 1. Multi-Vector Scanners
* **Text & Email Scan (`/scan`):** Analyzes raw body text, phishing email headers, and SMS messages for extortion patterns and urgency traps.
* **URL Phishing Guard (`/url-scan`):** Inspects suspicious URLs, lookalike domains (homograph attacks), and target redirection cascades.
* **QR Payload Shield (`/qr-shield`):** Decodes QR payloads, checking destination parameters for malicious intent before navigation.
* **File & Document Inspection (`/file-scan`):** Scans file attachments for embedded malicious scripts, macros, and executable payloads.
* **Vishing & Deepfake Audio Sniffer (`/voice-scan`):** Processes audio uploads or live microphone streams using speech-to-text (STT) and spectral frequency checks to flag synthetic AI voice patterns and impersonation scams.

### 2. Active Defense & Counter-Offensive Engine
* **Honey-Payload Generator:** Creates Luhn-valid fake credit card numbers, synthetic credentials, and canary tracking links.
* **Scammer Database Poisoning:** Allows users to submit automated garbage form responses to phishing landing pages, degrading the scammer's collected data quality.

### 3. Community Threat Graph (Decentralized Defense)
* Automatically converts confirmed high-risk scan signatures into privacy-preserving SHA-256 pattern hashes.
* Intercepts recurring attack vectors globally for all Sentinel users in <5ms without triggering an LLM call.

### 4. S.E.N.T.I.N.A.L AI Assistant (`/chat`)
* Powered by a streaming system prompt calibrating the assistant as a top-tier cybersecurity investigator and legal privacy consultant.
* Supports rich GFM markdown rendering (formatted code trays, highlighted inline warnings, interactive links, and structured breakdown tables).

### 5. Edgy Monolithic-Minimal UI
* High-contrast black/white palette (`#08090C` dark canvas), `--radius: 0` sharp 90° corners, and heavy architectural grid lines.
* Sticky, collapsible sidebar navigation with hidden custom scrollbars across all viewports.
* Fully GPU-accelerated glassmorphism containers (`will-change: transform`).

---

## 🛠️ Tech Stack

* **Framework:** [TanStack Start](https://tanstack.com/start) (React 19 + Vite 6 + Server Functions)
* **Styling & Design System:** [Tailwind CSS v4](https://tailwindcss.com/) + Lucide React + Custom Monolithic Utility Tokens
* **Database & Auth:** [Supabase](https://supabase.com/) / Lovable Cloud (Postgres with Row Level Security & Google OAuth)
* **AI Provider Layer:** 
  * Lovable AI Gateway (`google/gemini-3-flash-preview`)
  * Groq SDK (`llama-3.3-70b`, `mixtral-8x7b`)
* **State & Data Fetching:** TanStack Query (React Query v5) + Zod validation
* **Charts:** Recharts (custom monochrome styling)

---

## 🚀 Setup & Installation

### Prerequisites
* **Node.js:** `^20.0.0` or higher
* **pnpm** or **npm**
* **Supabase Instance:** Lovable Cloud or local Supabase CLI setup

### Local Setup

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/your-org/sentinel.git](https://github.com/your-org/sentinel.git)
   cd sentinel

```

2. **Install dependencies:**
```bash
npm install
# or
pnpm install

```


3. **Configure Environment Variables:**
Create a `.env` file in the root directory:
```env
VITE_SUPABASE_URL=[https://your-supabase-project.supabase.co](https://your-supabase-project.supabase.co)
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
LOVABLE_API_KEY=your-lovable-gateway-key-if-applicable

```


4. **Run Database Migrations / Schema Setup:**
Ensure `profiles`, `scan_history`, and `global_threat_graph` tables are initialized with proper RLS policies in your Supabase project.
5. **Start the Development Server:**
```bash
npm run dev
# or
pnpm dev

```


Navigate to `http://localhost:3000` to access Sentinel.


---

## 🤝 Contributing

Contributions are welcome! If you'd like to improve Sentinel-Shield:

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git checkout -b feature/AmazingFeature`)
5. Open a Pull Request

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.

---
