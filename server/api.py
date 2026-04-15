from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel
from server.models.db import Order, Product
from server.models.db import SessionLocal, Customer

router = APIRouter(prefix="/api/customer") # changed prefix to customer

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()



@router.post("/{customer_id}/trigger-campaign")
async def trigger_manual_campaign(customer_id: str):
    """Manual trigger to place a demo outbound call in the queue for the current user."""
    from server.agent.memory import set_campaign_flag
    prompt = "SYSTEM DIRECTIVE (OUTBOUND CAMPAIGN): You are proactively calling the customer right now. Tell them they have an abandoned cart with items waiting to be purchased. Ask them if they would like to cancel it or complete the checkout. YOU MUST INITIATE the conversation right now."
    set_campaign_flag(customer_id, prompt)
    return {"status": "campaign_queued"}

@router.get("/orders")
async def get_all_orders(customer_id: int | None = Query(default=None), db: Session = Depends(get_db)):
    """Return orders with product info for the live panel."""
    query = db.query(Order).join(Product, Order.product_id == Product.id, isouter=True)
    if customer_id is not None:
        query = query.filter(Order.customer_id == customer_id)
    orders = query.all()
    return [
        {
            "id": o.id,
            "product": o.product.name if o.product else "Unknown",
            "quantity": o.quantity,
            "address": o.shipping_address,
            "date": o.created_at.isoformat(),
            "status": o.status.value if hasattr(o.status, "value") else str(o.status),
        }
        for o in reversed(orders)
    ]

@router.delete("/orders/{order_id}")
async def delete_order(order_id: int, db: Session = Depends(get_db)):
    """Delete an order entirely from the database and refund stock."""
    from server.agent.tools import cancel_order
    result = cancel_order(db, order_id)
    if result.get("success"):
        # CLEAR LLM MEMORY
        order = db.query(Order).filter(Order.id == order_id).first()
        if order:
            from server.agent.memory import clear_session_data, update_state
            clear_session_data(str(order.customer_id))
            update_state(str(order.customer_id), "IDLE", None)
            
        return {"status": "success"}
    return {"status": "error", "message": result.get("error", "Order not found")}
