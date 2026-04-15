import { useState, useRef, useCallback, useEffect } from "react";
import { Mic, MicOff, Phone, PhoneOff, Send, Trash2, Bell } from "lucide-react";
import TranscriptPanel from "./TranscriptPanel";
import LatencyPanel from "./LatencyPanel";
import StatusBadge from "./StatusBadge";
import OrderPanel from "./OrderPanel";
import ReasoningPanel from "./ReasoningPanel";

type ConnectionStatus = "disconnected" | "connecting" | "connected";
type Language = "en";

interface LoggedInUser {
  customer_id: number;
  name: string;
  phone: string;
  language?: Language;
}

interface LatencyData {
  stt_ms?: number;
  llm_ms?: number;
  tool_ms?: number;
  tts_ms?: number;
  total_ms?: number;
}

interface TranscriptEntry {
  role: "user" | "assistant" | "system";
  text: string;
  timestamp: number;
}

const isLocal =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";
const WS_PROTOCOL = window.location.protocol === "https:" ? "wss:" : "ws:";
const WS_URL = isLocal
  ? "ws://127.0.0.1:7860/ws/voice"
  : `${WS_PROTOCOL}//${window.location.host}/ws/voice`;
const API_BASE = isLocal
  ? ""
  : `${window.location.protocol}//${window.location.host}`;

const WAVEFORM_BARS = 24;

const VoiceAgent = () => {
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [isRecording, setIsRecording] = useState(false);
  const [language, setLanguage] = useState<Language>("en");
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [partialText, setPartialText] = useState("");
  const [currentState, setCurrentState] = useState("IDLE");
  const [latency, setLatency] = useState<LatencyData>({});
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [apptRefresh, setApptRefresh] = useState(0);
  const [latestReasoning, setLatestReasoning] = useState<any>(null);
  const [user, setUser] = useState<LoggedInUser>({
    customer_id: 1,
    name: "Guest",
    phone: "0000000000",
    language: "en",
  });

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const playbackContextRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef<number>(0);
  const audioQueueRef = useRef<Promise<void>>(Promise.resolve());

  const addTranscript = useCallback(
    (role: TranscriptEntry["role"], text: string) => {
      setTranscript((prev) => [...prev, { role, text, timestamp: Date.now() }]);
    },
    [],
  );

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    setStatus("connecting");
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.binaryType = "arraybuffer";

    ws.onopen = () => {
      setStatus("connected");
      addTranscript("system", "Connected to Voice AI Agent");
      ws.send(
        JSON.stringify({
          type: "config",
          language,
          customer_id: user?.customer_id,
          customer_name: user?.name,
          customer_phone: user?.phone,
        }),
      );
    };

    ws.onmessage = (event) => {
      if (typeof event.data === "string") {
        const msg = JSON.parse(event.data);
        handleServerMessage(msg);
      } else {
        playAudioChunk(event.data);
      }
    };

    ws.onclose = () => {
      setStatus("disconnected");
      setIsRecording(false);
      addTranscript("system", "Disconnected");
    };

    ws.onerror = () => {
      setStatus("disconnected");
      addTranscript("system", "Connection error — is the server running?");
    };
  }, [language, addTranscript, user]);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    stopRecording();
    setStatus("disconnected");
    setSessionId(null);
  }, []);

  const handleServerMessage = useCallback(
    (msg: any) => {
      switch (msg.type) {
        case "session_start":
          setSessionId(msg.session_id);
          break;
        case "partial":
          if (!isEditing) {
            setPartialText(msg.text);
          }
          break;
        case "transcript":
          setPartialText("");
          addTranscript("user", msg.text);
          break;
        case "response":
          addTranscript("assistant", msg.text || "");
          setCurrentState(msg.state || "ACTIVE");
          if (msg.latency) setLatency(msg.latency);
          if (msg.reasoning) setLatestReasoning(msg.reasoning);

          // Trigger Appointment refresh if text indicates sub-actions, or payload explicitly has booking/cancellation
          const txt = (msg.text || "").toLowerCase();
          if (
            txt.includes("order") ||
            txt.includes("confirmed") ||
            txt.includes("cancelled") ||
            msg.reasoning?.booking?.success ||
            msg.reasoning?.cancelled
          ) {
            setApptRefresh((r) => r + 1);
          }
          break;
        case "barge_in":
          addTranscript("system", "⚡ Barge-in detected — TTS interrupted");
          break;
        case "audio_end":
          if (msg.tts_latency_ms) {
            setLatency((prev) => ({ ...prev, tts_ms: msg.tts_latency_ms }));
          }
          break;
        case "config_ack":
          addTranscript("system", `Language set to ${msg.language}`);
          break;
        case "error":
          addTranscript("system", `Error: ${msg.message}`);
          break;
      }
    },
    [addTranscript],
  );

  const stopPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    });
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;
    audioQueueRef.current = Promise.resolve();
    if (playbackContextRef.current) {
      playbackContextRef.current.close().catch(() => {});
      playbackContextRef.current = null;
    }
  }, []);

  const startRecording = useCallback(async () => {
    try {
      // Stop any TTS audio that is currently playing (barge-in)
      stopPlayback();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { sampleRate: 16000, channelCount: 1, echoCancellation: true },
      });
      mediaStreamRef.current = stream;

      const audioContext = new AudioContext({ sampleRate: 16000 });
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(8192, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (wsRef.current?.readyState !== WebSocket.OPEN) return;
        const float32 = e.inputBuffer.getChannelData(0);
        const int16 = new Int16Array(float32.length);
        for (let i = 0; i < float32.length; i++) {
          int16[i] = Math.max(
            -32768,
            Math.min(32767, Math.round(float32[i] * 32767)),
          );
        }
        wsRef.current.send(int16.buffer);
      };

      source.connect(processor);
      processor.connect(audioContext.destination);
      setIsRecording(true);
    } catch (err) {
      addTranscript("system", "Microphone access denied");
    }
  }, [addTranscript, stopPlayback]);

  const stopRecording = useCallback(() => {
    try {
      processorRef.current?.disconnect();
    } catch (e) {
      console.error("Error disconnecting processor", e);
    }
    try {
      audioContextRef.current?.close();
    } catch (e) {
      console.error("Error closing audio context", e);
    }
    try {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch (e) {
      console.error("Error stopping tracks", e);
    }
    setIsRecording(false);
  }, []);

  const playAudioChunk = useCallback((data: ArrayBuffer) => {
    if (!playbackContextRef.current) {
      playbackContextRef.current = new AudioContext({ sampleRate: 24000 });
      nextPlayTimeRef.current = 0;
    }
    const ctx = playbackContextRef.current;

    audioQueueRef.current = audioQueueRef.current.then(() => {
      return new Promise<void>((resolve) => {
        ctx.decodeAudioData(
          data.slice(0),
          (buffer) => {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            activeSourcesRef.current.add(source);
            source.onended = () => activeSourcesRef.current.delete(source);

            const currentTime = ctx.currentTime;
            let startTime = Math.max(currentTime, nextPlayTimeRef.current);
            source.start(startTime);
            nextPlayTimeRef.current = startTime + buffer.duration;
            resolve();
          },
          (err) => {
            console.error("Failed to decode audio stream from TTS", err);
            resolve();
          },
        );
      });
    });
  }, []);

  const sendManualMessage = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "send_message", text: partialText.trim() }),
      );
      setPartialText("");
      stopRecording();
    }
  }, [partialText, stopRecording]);

  const clearBuffer = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "clear_buffer" }));
      setPartialText("");
    }
  }, []);

  const triggerCampaign = async () => {
    if (!user?.customer_id) return;
    try {
      await fetch(
        `${API_BASE}/api/customer/${user.customer_id}/trigger-campaign`,
        { method: "POST" },
      );
      connect();
    } catch (e) {
      console.error("Failed to trigger campaign", e);
    }
  };

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return (
    <>
      {/* Animated gradient background */}
      <div className="glass-bg">
        <div className="glass-blob-3" />
      </div>

      {/* Main layout */}
      <div className="relative z-10 flex flex-col h-screen w-full px-4 py-4 gap-4">
        {/* ═══ HEADER ═══ */}
        <header className="flex items-center justify-between border-b-[6px] border-black pb-4 mb-2 bg-white p-4 uppercase glass-card">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-[#ff0066] border-2 border-black flex items-center justify-center shadow-[4px_4px_0px_#000]">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth="3"
                strokeLinecap="square"
                strokeLinejoin="miter"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
            </div>
            <div>
              <h1 className="text-3xl display-font text-black uppercase tracking-tighter leading-none">
                INSIDER AGENT
              </h1>
              <p className="text-[10px] font-bold text-black uppercase tracking-widest mt-1">
                Real-Time Voice Network
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={status} state={currentState} />
            {sessionId && (
              <span className="text-xs font-bold text-black border-2 border-black px-2 py-1 bg-[#ffff00] shadow-[2px_2px_0px_#000]">
                ID: {sessionId.slice(0, 8)}
              </span>
            )}
          </div>
        </header>

        {/* ═══ MAIN CONTENT (3-column) ═══ */}
        <div className="flex-1 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,2fr)] gap-6 min-h-0">
          {/* LEFT: Command Center */}
          <div className="flex flex-col glass-card bg-[#edede8] overflow-hidden relative">
            {/* Top label bar */}
            <div className="bg-black text-white px-4 py-2 flex items-center justify-between shrink-0 border-b-2 border-black">
              <span className="font-black text-[9px] uppercase tracking-[0.3em]">
                ⬛ VOICE CORE
              </span>
              <span className="font-mono text-[9px] text-white/50">
                {new Date().toLocaleTimeString("en-US", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>

            {/* Decorative grid background */}
            <div
              className="absolute inset-0 pointer-events-none opacity-[0.06]"
              style={{
                backgroundImage:
                  "linear-gradient(#000 1px, transparent 1px), linear-gradient(90deg, #000 1px, transparent 1px)",
                backgroundSize: "24px 24px",
              }}
            />

            {/* Main Content */}
            <div className="flex-1 flex flex-col items-center justify-center gap-5 relative z-10 px-5 py-4">
              {/* Giant star — the AI brain */}
              <div className="relative flex items-center justify-center">
                {/* Outer orbit rings */}
                <div
                  className={`absolute w-44 h-44 border-2 border-black ${isRecording ? "animate-spin" : ""}`}
                  style={{ animationDuration: "8s", borderStyle: "dashed" }}
                />
                <div
                  className={`absolute w-32 h-32 border-2 border-black ${isRecording ? "animate-spin" : ""}`}
                  style={{
                    animationDuration: "5s",
                    animationDirection: "reverse",
                    borderStyle: "dotted",
                  }}
                />

                {/* The star shape */}
                <div
                  className={`relative flex items-center justify-center w-24 h-24 border-4 border-black shadow-[6px_6px_0px_#000] transition-all duration-200 ${
                    isRecording
                      ? "bg-black scale-110 rotate-[15deg]"
                      : "bg-white rotate-0"
                  }`}
                  style={{
                    clipPath:
                      "polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)",
                  }}
                >
                  <span
                    className={`font-black text-3xl select-none transition-colors ${isRecording ? "text-white" : "text-black"}`}
                  >
                    {isRecording ? "◉" : "✦"}
                  </span>
                </div>
              </div>

              {/* Status label below orb */}
              <div
                className={`border-4 border-black shadow-[4px_4px_0px_#000] px-5 py-2 text-center transition-all ${
                  isRecording
                    ? "bg-[#ff0066] text-white"
                    : status === "connected"
                      ? "bg-black text-white"
                      : "bg-white text-black"
                }`}
              >
                <p className="font-black text-lg uppercase tracking-tight leading-none">
                  {isRecording
                    ? "LISTENING"
                    : status === "connected"
                      ? "STANDBY"
                      : status === "connecting"
                        ? "LINKING"
                        : "OFFLINE"}
                </p>
                <p className="text-[9px] font-bold uppercase tracking-[0.25em] opacity-60 mt-0.5">
                  {isRecording
                    ? "voice active"
                    : status === "connected"
                      ? "ready for input"
                      : "awaiting connection"}
                </p>
              </div>

              {/* Waveform bars */}
              <div className="waveform-container w-full px-2">
                {Array.from({ length: WAVEFORM_BARS }).map((_, i) => (
                  <div
                    key={i}
                    className={`waveform-bar ${isRecording ? "active" : ""}`}
                    style={{
                      height: isRecording ? undefined : "4px",
                      animationDelay: `${i * 0.05}s`,
                    }}
                  />
                ))}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col items-stretch w-full gap-2 z-10">
                {status === "disconnected" ? (
                  <>
                    <button
                      onClick={connect}
                      className="gradient-btn flex items-center justify-center gap-2"
                    >
                      <Phone className="h-4 w-4" /> CONNECT
                    </button>
                    <button
                      onClick={triggerCampaign}
                      className="ghost-btn flex items-center justify-center gap-2 bg-[#00ffff] text-black"
                    >
                      <Bell className="h-4 w-4" /> CAMPAIGN
                    </button>
                  </>
                ) : (
                  <div className="flex gap-2">
                    <button
                      onClick={disconnect}
                      className="ghost-btn flex-1 flex items-center justify-center gap-2 bg-[#ff0066] text-white border-black"
                    >
                      <PhoneOff className="h-4 w-4" /> END
                    </button>
                    <button
                      disabled={status !== "connected"}
                      onClick={isRecording ? stopRecording : startRecording}
                      className={`flex-1 flex items-center justify-center gap-2 border-4 border-black font-black text-xs uppercase py-3 shadow-[4px_4px_0px_#000] transition-all ${
                        isRecording
                          ? "bg-[#ff0066] text-white"
                          : "bg-white text-black hover:bg-[#ffff00]"
                      }`}
                    >
                      {isRecording ? (
                        <MicOff className="h-4 w-4" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
                      {isRecording ? "MUTE" : "SPEAK"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom ticker — CSS-only marquee replacement */}
            <div className="bg-black text-white py-1.5 shrink-0 overflow-hidden border-t-2 border-black">
              <div className="animate-marquee font-mono text-[9px] uppercase tracking-wider text-white/60">
                ✦ VOICE AI ACTIVE &nbsp;&nbsp;&nbsp; ◈ NEURAL ENGINE ONLINE
                &nbsp;&nbsp;&nbsp; ⬛ REAL-TIME STT &nbsp;&nbsp;&nbsp; ✦
                EDGE-TTS READY &nbsp;&nbsp;&nbsp; ◈ CART ENABLED
                &nbsp;&nbsp;&nbsp;
              </div>
            </div>
          </div>

          {/* CENTER: Transcript + Reasoning */}
          <div className="flex flex-col min-h-0">
            <TranscriptPanel
              entries={transcript}
              partialText={partialText}
              setPartialText={setPartialText}
              isEditing={isEditing}
              setIsEditing={setIsEditing}
            />

            {/* Send / Clear controls */}
            <div className="flex items-center gap-2 mt-3">
              <button
                onClick={clearBuffer}
                disabled={status !== "connected" || !partialText.trim()}
                className="ghost-btn flex items-center gap-2 text-sm text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear
              </button>
              <button
                onClick={sendManualMessage}
                disabled={status !== "connected" || !partialText.trim()}
                className="gradient-btn flex items-center gap-2 text-sm"
              >
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            </div>

            <ReasoningPanel reasoning={latestReasoning} />
          </div>

          {/* RIGHT: Order Panel */}
          <OrderPanel
            refreshTrigger={apptRefresh}
            customerId={user.customer_id}
          />
        </div>

        {/* ═══ FOOTER ═══ */}
        <footer className="flex items-center justify-between py-3 px-5 glass-card-sm">
          <span className="text-xs text-white/40 font-medium">
            Voice AI Agent • v2.0
          </span>
          <span className="text-xs font-semibold gradient-text tracking-wide">
            REAL-TIME INTELLIGENCE
          </span>
        </footer>
      </div>
    </>
  );
};

export default VoiceAgent;
