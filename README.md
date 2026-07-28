# 🛡️ Sentinel-Shield

> **Stop scams before they land in your inbox.**  
> AI-powered detection for phishing, fraud, and every kind of spam.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Built with Lovable](https://img.shields.io/badge/Built_with-Lovable-ff69b4.svg)](https://lovable.dev)
[![React](https://img.shields.io/badge/React-18.x-61dafb.svg?logo=react&logoColor=white)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5.x-646CFF.svg?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.x-06B6D4.svg?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![shadcn/ui](https://img.shields.io/badge/UI-shadcn%2Fui-000000.svg?logo=shadcnui&logoColor=white)](https://ui.shadcn.com/)
[![GitHub issues](https://img.shields.io/github/issues/rahuldesai101/Sentinel-Shield?style=flat&logo=github)](https://github.com/rahuldesai101/Sentinel-Shield/issues)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat&logo=github)](https://github.com/rahuldesai101/Sentinel-Shield/pulls)
[![Maintenance](https://img.shields.io/badge/Maintained%3F-yes-green.svg)](#)

---

## 📌 Overview

**Sentinel-Shield** is a real-time, AI-driven security application designed to analyze emails, messages, and suspicious URLs to block threats before they reach your inbox or compromise your personal data. By leveraging advanced machine learning algorithms and pattern recognition, Sentinel-Shield protects users against:

* 🎣 **Phishing Attacks** – Deceptive emails mimicking trusted brands or organizations.
* 💳 **Financial Fraud** – Fake invoices, wire-transfer scams, and identity theft attempts.
* 📩 **Spam & Unsolicited Mail** – High-volume junk messages and malicious attachments.
* 🔗 **Malicious Links & Spoofed Domains** – Suspicious URLs hidden within message content.

---

## ✨ Features

- **⚡ Real-time Threat Analysis:** Scan suspicious text, emails, or links instantly.
- **🤖 AI-Powered Risk Scoring:** Get an immediate safety score and detailed threat report powered by modern AI models.
- **🔍 Explainable Safety Insights:** Understand *why* a message was flagged (e.g., sense of urgency, mismatched domain, suspicious request).
- **🎨 Sleek & Intuitive Dashboard:** A responsive, modern interface built for quick analysis and seamless user experience.

---

## 🛠️ Tech Stack

This application was generated and prototyped with **[Lovable](https://lovable.dev)** and is built on a modern frontend stack:

* **Framework / Build Tool:** [React](https://reactjs.org/) + [Vite](https://vitejs.dev/)
* **Language:** [TypeScript](https://www.typescriptlang.org/)
* **Styling & UI Components:** 
  * [Tailwind CSS](https://tailwindcss.com/)
  * [Shadcn UI](https://ui.shadcn.com/)
  * [Lucide React](https://lucide.dev/) (Icons)
* **State & Routing:** [React Router](https://reactrouter.com/) / [TanStack Query](https://tanstack.com/query)

---

## 🚀 Getting Started

Follow these steps to run **Sentinel-Shield** locally on your machine.

### Prerequisites

Ensure you have the following installed:
* [Node.js](https://nodejs.org/) (v18.0.0 or higher recommended)
* `npm` or `bun` / `yarn` / `pnpm`

### Installation

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/rahuldesai101/Sentinel-Shield.git](https://github.com/rahuldesai101/Sentinel-Shield.git)
   cd Sentinel-Shield

```

2. **Install dependencies:**
```bash
npm install
# or
bun install

```


3. **Set up Environment Variables:**
Create a `.env` file in the root directory (you can copy `.env.example` if available) and add any required API keys (e.g., AI model API keys, backend endpoints):
```env
VITE_AI_API_KEY=your_api_key_here

```


4. **Start the development server:**
```bash
npm run dev
# or
bun dev

```


5. **Open the app:**
Navigate to `http://localhost:8080` (or the port indicated in your terminal) in your web browser.

---

## 📦 Available Scripts

In the project directory, you can run:

* `npm run dev` – Starts the development server with Hot Module Replacement (HMR).
* `npm run build` – Builds the production-ready static assets into the `dist` folder.
* `npm run preview` – Locally previews the production build.
* `npm run lint` – Runs ESLint to check for code quality and errors.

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
