import { useRef, useEffect } from "react";

interface TranscriptEntry {
  role: "user" | "assistant" | "system";
  text: string;
  timestamp: number;
}

const ROLE_CONFIG: Record<
  string,
  { label: string; bg: string; accent: string; textColor: string }
> = {
  user: {
    label: "YOU",
    bg: "bg-white",
    accent: "border-l-[6px] border-black",
    textColor: "text-black",
  },
  assistant: {
    label: "AGENT",
    bg: "bg-black",
    accent: "border-l-[6px] border-[#ff0066]",
    textColor: "text-white",
  },
  system: {
    label: "SYS",
    bg: "bg-[#ffff00]/50",
    accent: "border-l-[6px] border-[#ffff00]",
    textColor: "text-black",
  },
};

const TranscriptPanel = ({
  entries,
  partialText,
  setPartialText,
  isEditing,
  setIsEditing,
}: {
  entries: TranscriptEntry[];
  partialText: string;
  setPartialText?: (text: string) => void;
  isEditing?: boolean;
  setIsEditing?: (val: boolean) => void;
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries, partialText]);

  return (
    <div className="flex-1 flex flex-col glass-card overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3 border-b-[3px] border-black flex items-center justify-between shrink-0 bg-black">
        <span className="text-xs font-black text-white uppercase tracking-[0.3em]">
          ▶ LIVE TRANSCRIPT
        </span>
        <span className="text-[10px] font-mono text-white/60 border border-white/30 px-2 py-0.5">
          {entries.length} messages
        </span>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2 bg-[#f5f5f0]"
      >
        {entries.length === 0 && !partialText && (
          <div className="flex flex-col items-center justify-center h-full text-center gap-4 py-12">
            <div className="w-16 h-16 bg-white border-4 border-black shadow-[6px_6px_0px_#000] flex items-center justify-center">
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="black"
                strokeWidth="3"
                strokeLinecap="square"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
            </div>
            <p className="text-black/50 text-sm font-bold uppercase tracking-wider max-w-[200px]">
              Connect and start speaking
            </p>
          </div>
        )}

        {entries.map((entry, i) => {
          const config = ROLE_CONFIG[entry.role];
          return (
            <div
              key={i}
              className={`px-4 py-3 ${config.bg} ${config.accent} border-2 border-black shadow-[3px_3px_0px_#000]`}
              style={{ animationDelay: `${i * 50}ms` }}
            >
              <span
                className={`text-[9px] font-black uppercase tracking-[0.3em] block mb-1.5 ${config.textColor} opacity-60`}
              >
                {config.label}
              </span>
              <span
                className={`text-sm leading-relaxed font-medium ${config.textColor} ${entry.role === "system" ? "italic opacity-70" : ""}`}
              >
                {entry.text}
              </span>
            </div>
          );
        })}

        {/* Partial / Live input */}
        {partialText && (
          <div className="px-4 py-3 bg-white border-l-[6px] border-black border-2 border-black shadow-[3px_3px_0px_#000] flex items-start gap-3">
            <div className="flex-1">
              <span className="text-[9px] font-black uppercase tracking-[0.3em] block mb-1.5 text-black/50">
                YOU ►
              </span>
              <textarea
                value={partialText}
                onChange={(e) =>
                  setPartialText && setPartialText(e.target.value)
                }
                onFocus={() => setIsEditing?.(true)}
                onBlur={() => setIsEditing?.(false)}
                rows={Math.max(1, Math.ceil(partialText.length / 55))}
                className="bg-transparent border-none outline-none focus:ring-0 text-black text-sm p-0 m-0 w-full placeholder:text-black/30 resize-none leading-relaxed font-medium"
                placeholder="Correct transcription here..."
                spellCheck="false"
              />
            </div>
            <span className="inline-block w-1 h-5 bg-black animate-pulse shrink-0 mt-5" />
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
};

export default TranscriptPanel;
