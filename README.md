# LUMA Event AI Host

**AI-powered host for Luma events — automates ice‑breaking, games, and real‑time interaction.**  
Turn any Luma gathering into an unforgettable experience with an AI host that runs the show, keeps the energy high, and lets human hosts shine when it matters most.

## 🚀 Quickstart

```bash
# 1️⃣ Install dependencies
npm install

# 2️⃣ Copy example environment (fill in your OpenAI key, etc.)
cp .env.example .env.local

# 3️⃣ Start dev server
npm run dev
```

Open http://localhost:3000 to see the host dashboard.

## 🌟 Why LUMA Event AI Host?

- **Automatic event analysis** – paste a Luma URL, get theme, audience, and suggested ice‑breakers.
- **Dynamic AI host persona** – generates a matching avatar, tone, and style for each event.
- **Real‑time battles** – players join via QR code and compete in keyword/sketch attacks against the AI host.
- **Human‑in‑the‑loop mode** – introverts can let the AI warm up the crowd, then step in when the energy is high.
- **Easy to extend** – built with Next.js, React, OpenAI SDK, WebSocket, and Zod.

## 📦 Project Structure

```
luma-event-host/
├─ app/                 # Next.js 13+ app router (pages, API routes)
├─ components/          # Reusable UI pieces (HostClient, Realtime panels, etc.)
├─ lib/                 # Utilities, stores, AI wrappers
├─ public/              # Static assets (icons, placeholder images)
├─ scripts/             # Demo & smoke‑test helpers
├─ qa/                  # Quality‑assurance artefacts
└─ docs/                # Specs, handoffs, technical contracts
```

## 🔧 Local Development

| Command               | Description                                 |
|-----------------------|---------------------------------------------|
| `npm install`         | Install dependencies                        |
| `npm run dev`         | Start Next.js dev server (http://localhost:3000) |
| `npm run typecheck`   | Run TypeScript + Next.js type generation    |
| `npm test`            | Run the test suite (Jest/Vitest)            |
| `npm run build`       | Create production bundle                    |
| `npm run demo:smoke`  | Run a quick end‑to‑end smoke test           |

> **Never commit** `.env`, `.env.local`, `.next/`, or `node_modules/`.  
> They are already listed in `.gitignore`.

## 🛡️ Environment Variables

Create `.env.local` (copy from `.env.example`) and fill:

```
OPENAI_API_KEY=sk-...
NEXT_PUBLIC_WS_URL=ws://localhost:3000/api/realtime/session
```

## 📜 License

MIT – feel free to fork, modify, and deploy your own AI‑hosted events!

---

*Built with ❤️ for the LUMA ecosystem.*
