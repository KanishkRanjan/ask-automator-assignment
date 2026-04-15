type ConnectionStatus = "disconnected" | "connecting" | "connected";

const STATUS_CONFIG: Record<ConnectionStatus, { label: string; bg: string; color: string }> = {
  disconnected: {
    label: "OFFLINE",
    bg: "bg-[#ff0066]",
    color: "text-white",
  },
  connecting: {
    label: "LINKING...",
    bg: "bg-[#ffff00]",
    color: "text-black",
  },
  connected: {
    label: "CONNECTED",
    bg: "bg-black",
    color: "text-white",
  },
};

const StatusBadge = ({ status, state }: { status: ConnectionStatus; state: string }) => {
  const config = STATUS_CONFIG[status];

  return (
    <div className="flex items-center gap-2">
      <div
        className={`flex items-center gap-2 px-3 py-1.5 border-2 border-black shadow-[3px_3px_0px_#000] font-bold text-[11px] uppercase tracking-widest ${config.bg} ${config.color}`}
      >
        {status === "connected" && (
          <span className="w-2 h-2 bg-[#00ff88] border border-black inline-block" />
        )}
        {status === "connecting" && (
          <span className="w-2 h-2 bg-black border border-black inline-block animate-pulse" />
        )}
        {status === "disconnected" && (
          <span className="w-2 h-2 bg-white border border-black inline-block" />
        )}
        {config.label}
      </div>
      {status === "connected" && (
        <div className="px-2 py-1 text-[9px] font-mono font-black bg-white border-2 border-black text-black uppercase shadow-[2px_2px_0px_#000]">
          {state}
        </div>
      )}
    </div>
  );
};

export default StatusBadge;
