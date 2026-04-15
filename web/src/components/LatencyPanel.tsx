interface LatencyData {
  stt_ms?: number;
  llm_ms?: number;
  llm_internal_ms?: number;
  tool_ms?: number;
  tts_ms?: number;
  total_ms?: number;
  memory_load?: number;
  memory_save?: number;
}

const getColorClass = (ms: number | undefined, threshold: number): string => {
  if (ms === undefined) return "text-black/20";
  if (ms <= threshold) return "text-[#00aa55]";
  if (ms <= threshold * 2) return "text-[#cc8800]";
  return "text-[#ff0066]";
};

const Metric = ({ label, value, threshold }: { label: string; value?: number; threshold: number }) => (
  <div className="flex flex-col items-center gap-1 border-r-2 border-black last:border-r-0 px-4">
    <span className="text-[8px] uppercase tracking-[0.3em] text-black font-black">{label}</span>
    <span className={`text-sm font-mono font-black ${getColorClass(value, threshold)}`}>
      {value !== undefined ? `${Math.round(value)}ms` : "—"}
    </span>
  </div>
);

const LatencyPanel = ({ data }: { data: LatencyData }) => {
  const hasData = Object.values(data).some((v) => v !== undefined);

  if (!hasData) return null;

  return (
    <div className="flex items-center justify-center glass-card-sm bg-white border-2 border-black shadow-[4px_4px_0px_#000] py-2 px-0">
      <Metric label="STT" value={data.stt_ms} threshold={100} />
      <Metric label="LLM" value={data.llm_ms ?? data.llm_internal_ms} threshold={200} />
      <Metric label="Tool" value={data.tool_ms} threshold={50} />
      <Metric label="TTS" value={data.tts_ms} threshold={100} />
      <Metric label="TOTAL" value={data.total_ms} threshold={450} />
    </div>
  );
};

export default LatencyPanel;
