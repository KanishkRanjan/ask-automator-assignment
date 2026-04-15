import { BrainCircuit, Database } from "lucide-react";

export default function ReasoningPanel({ reasoning }: { reasoning?: any }) {
  if (!reasoning || Object.keys(reasoning).length === 0) return null;

  return (
    <div className="mt-3 p-3 bg-black border-2 border-black shadow-[4px_4px_0px_rgba(0,0,0,0.4)] text-xs space-y-2 shrink-0">
      <div className="flex gap-2 items-center text-[#ffff00] font-black mb-2 uppercase tracking-wider">
        <BrainCircuit className="w-3.5 h-3.5" /> LLM Reasoning Trace
      </div>

      {reasoning.intent && (
        <div className="flex justify-between items-center border-b border-white/10 pb-1.5">
          <span className="text-white/40 font-bold uppercase text-[9px] tracking-widest">Intent:</span>
          <span className="text-[#00ffff] font-mono font-black text-[10px] uppercase tracking-wider">{reasoning.intent}</span>
        </div>
      )}

      {reasoning.extracted_info && Object.keys(reasoning.extracted_info).length > 0 && typeof reasoning.extracted_info === 'object' && (
        <div className="pt-1.5">
          <span className="text-white/40 block mb-1.5 font-bold uppercase text-[9px] tracking-widest">Parsed Entities:</span>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(reasoning.extracted_info).filter(([_, v]) => v).map(([k, v]) => (
              <span key={k} className="px-2 py-0.5 bg-white text-black border-2 border-white text-[9px] font-black uppercase tracking-wider">
                {k}: {typeof v === 'object' ? JSON.stringify(v) : String(v)}
              </span>
            ))}
          </div>
        </div>
      )}

      {reasoning.tool_name && (
        <div className="mt-2 flex items-center justify-between bg-[#ff0066] border-2 border-white overflow-hidden">
          <div className="flex items-center gap-1.5 px-2 py-1.5 bg-black/30 text-white">
            <Database className="w-3 h-3" />
            <span className="font-mono font-black text-[9px] uppercase tracking-wider">TOOL</span>
          </div>
          <span className="text-white px-2 font-mono font-black text-[9px] uppercase">{reasoning.tool_name}</span>
        </div>
      )}
    </div>
  );
}
