from datetime import datetime, timedelta
from apscheduler.schedulers.background import BackgroundScheduler
from server.models.db import Order, OrderStatus
from server.agent.memory import set_campaign_flag

def check_abandoned_carts():
    print("[CAMPAIGN_WORKER] Scanning database for abandoned carts (PENDING orders)...")
    from server.models.db import SessionLocal 
    session = SessionLocal()
    try:
        now = datetime.utcnow()
        # Find orders that have been pending for more than 5 minutes
        timeout = now - timedelta(minutes=5)
        
        pending_orders = session.query(Order).filter(
            Order.status == OrderStatus.PENDING,
            Order.created_at <= timeout
        ).all()
        
        for order in pending_orders:
            from server.agent.memory import get_campaign_flag
            # Only queue if not already flagged
            if not get_campaign_flag(str(order.customer_id)):
                product_name = order.product.name if order.product else "an item"
                context_prompt = f"OUTBOUND CAMPAIGN TRIGGER: The user has an abandoned cart containing {order.quantity}x {product_name}. Your ONLY goal right now is to proactively greet them and ask: do you want to complete this checkout or cancel the order? You must speak to them first."
                set_campaign_flag(str(order.customer_id), context_prompt)
                print(f"[CAMPAIGN_WORKER] Queued abandoned cart call for Customer {order.customer_id}")
            
    except Exception as e:
        print(f"[CAMPAIGN_WORKER] Error: {e}")
    finally:
        session.close()

def start_campaign_scheduler():
    scheduler = BackgroundScheduler()
    scheduler.add_job(check_abandoned_carts, 'interval', minutes=1)
    scheduler.start()
    print("[System] Background Abandoned Cart Campaign Scheduler started.")
