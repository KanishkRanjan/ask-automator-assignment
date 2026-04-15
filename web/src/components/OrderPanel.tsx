import { useEffect, useState } from "react";
import { Package, Clock, ShoppingCart, AlertCircle, Trash2, MapPin } from "lucide-react";

interface Order {
  id: number;
  product: string;
  quantity: number;
  address: string;
  date: string;
  status: string;
}

const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
const API_BASE = isLocal ? "" : `${window.location.protocol}//${window.location.host}`;

const STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-[#ffff00] text-black",
  DELIVERED: "bg-[#00ff88] text-black",
  CANCELLED: "bg-[#ff0066] text-white",
};

const OrderPanel = ({ refreshTrigger, customerId }: { refreshTrigger: number; customerId: number }) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchOrders = async () => {
    if (!customerId) {
      setOrders([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/customer/orders?customer_id=${customerId}`);
      const data = await res.json();
      setOrders(data.slice(0, 5));
    } catch (err) {
      console.error("Failed to fetch orders:", err);
    } finally {
      setLoading(false);
    }
  };

  const [deletingId, setDeletingId] = useState<number | null>(null);

  const deleteOrder = async (id: number) => {
    setDeletingId(id);
    try {
      const res = await fetch(`${API_BASE}/api/customer/orders/${id}`, { method: "DELETE" });
      if (res.ok) await fetchOrders();
    } catch (err) {
      console.error(err);
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [refreshTrigger, customerId]);

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString("en-IN", {
        weekday: "short", month: "short", day: "numeric",
      });
    } catch { return iso; }
  };

  return (
    <div className="flex flex-col glass-card h-full overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3 border-b-[3px] border-black flex items-center justify-between shrink-0 bg-black">
        <div className="flex items-center gap-2">
          <ShoppingCart className="h-4 w-4 text-white" />
          <span className="text-xs font-black text-white uppercase tracking-[0.3em]">
            Recent Orders
          </span>
        </div>
        <button
          onClick={fetchOrders}
          className="text-[10px] text-white/60 hover:text-[#ffff00] transition-colors font-mono uppercase font-bold border border-white/30 px-2 py-0.5 hover:border-[#ffff00]"
        >
          refresh
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-3 bg-[#f5f5f0]">
        {loading && (
          <div className="flex items-center justify-center h-24">
            <div className="w-8 h-8 border-4 border-black border-t-[#ff0066] animate-spin" />
          </div>
        )}

        {!loading && orders.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-4 py-12 text-center">
            <AlertCircle className="h-10 w-10 text-black/20" />
            <p className="text-black/40 text-xs font-bold uppercase tracking- max-w-[160px]">
              No orders yet. Place one using the voice agent.
            </p>
          </div>
        )}

        {orders.map((order) => {
          const statusClass = STATUS_STYLE[order.status] ?? "bg-white text-black";
          return (
            <div
              key={order.id}
              className="p-4 bg-white border-2 border-black shadow-[4px_4px_0px_#000] space-y-3"
            >
              {/* ID + Status */}
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black text-black/40">#{order.id}</span>
                <div className="flex items-center gap-2">
                  <span className={`text-[9px] uppercase tracking-wider font-black px-2 py-0.5 border-2 border-black ${statusClass}`}>
                    {order.status}
                  </span>
                  <button
                    onClick={() => deleteOrder(order.id)}
                    disabled={deletingId === order.id}
                    className="p-1 border-2 border-black hover:bg-[#ff0066] hover:text-white text-black transition-all disabled:opacity-20 flex items-center justify-center cursor-pointer"
                    title="Cancel Order"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Product row */}
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-black shrink-0" />
                <span className="text-sm text-black font-bold capitalize">
                  {order.quantity}x {order.product}
                </span>
              </div>

              {/* Address Row */}
              {order.address && (
                <div className="flex items-center gap-1.5 text-xs text-black/60 border-t-2 border-black/10 pt-2">
                  <MapPin className="h-3 w-3 text-black/30 shrink-0" />
                  <span className="truncate font-medium" title={order.address}>{order.address}</span>
                </div>
              )}

              {/* Date */}
              {order.date && (
                <div className="flex items-center gap-1.5 text-xs text-black/50">
                  <Clock className="h-3 w-3" />
                  <span className="font-mono">{formatDate(order.date)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default OrderPanel;
