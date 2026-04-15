# ✦ INSIDER AGENT — Neo-Brutalist Voice AI Shopping Assistant

Insider Agent is a high-performance, real-time voice AI designed for consultative e-commerce. Built with a radical **Neo-Brutalist** aesthetic, it features sub-second latency, agentic reasoning for cart management, and a persistent memory system for personalized shopping experiences.

![Insider Agent Hero Image Placeholder](product_demo.png)
_Architecture and Interface Overview_

## 🚀 Key Features

### 1. Real-Time Voice Interface

- **STT:** High-performance streaming speech-to-text via **Vosk**.
- **LLM:** Powered by **Groq Cloud (Llama 3.1)** for ultra-fast conversational reasoning and tool calling.
- **TTS:** High-fidelity neural speech via **Edge-TTS**.
- **Neo-Brutalist UI:** A striking, high-contrast interface designed for maximum visual impact, featuring animated geometric orbs and editorial typography.
- **Barge-In:** Intelligent audio handling that allows users to interrupt the agent mid-sentence.

### 2. Consultative Sales Logic

- **Dynamic Cart Management:** The agent manages complex, multi-item shopping carts through natural conversation.
- **Sales Persona:** Engineered to act as a helpful consultant, guiding users through product selection rather than just taking orders.
- **Agentic Tool Calling:** strictly executes backend checkout and cart logic.

### 3. Persistent Memory System

- **Session Memory (Redis):** Maintains active carts and conversation state with automated TTL purging.
- **Long-Term Storage (SQLite):** Stores customer profiles, order history, and preferences across sessions.
- **Contextual Awareness:** Returning users are recognized, and their previous preferences inform new interactions.

### 4. Background Campaign Engine

- **Proactive Engagement:** Integrated `APScheduler` for background tasks like abandoned cart recovery.
- **Live Demo Triggers:** UI includes a "Campaign" button to instantly simulate outbound engagement.

---

## ⚡ Performance Benchmarks

Optimized for **< 450ms perception latency**.

- **STT Processing:** ~80ms
- **LLM Reasoning:** ~150ms (via Groq Cloud)
- **Tool Execution:** ~20ms (Local SQL/Redis)
- **Audio Synthesis:** ~100ms (Streaming Edge-TTS)

---

## 🛠️ Tech Stack

- **Backend:** FastAPI, Python, Redis, SQLite, APScheduler
- **Frontend:** React, Vite, Vanilla CSS (Neo-Brutalist Design System)
- **AI/ML:** Vosk (STT), Groq/Llama 3.1 (LLM), Edge-TTS (TTS)
- **Infra:** Docker & Docker Compose

---

## 🎁 Bonus Features Implemented

- [x] **Radical UI Redesign:** Fully custom Neo-Brutalist architectural design.
- [x] **Multi-Item Support:** Advanced cart logic beyond simple one-off ordering.
- [x] **Containerized Microservices:** Fully orchestrated with Docker Compose.
- [x] **Low-Latency Edge Streaming:** Real-time audio pipeline.

---

## 🚀 Getting Started

### Prerequisites

- Docker & Docker Compose
- Groq API Key

### Installation

1. Create a `.env` file based on `.env.example`:

   ```bash
   GROQ_API_KEY=your_key_here
   ```

2. Launch the application:

   ```bash
   ./start.sh
   ```

3. Open your browser:
   Visit `http://localhost:7860`

---

## 🏛️ System Architecture

![System Architecture Placeholder](architecture.png)

---

_Created by Kanishk Ranjan_
