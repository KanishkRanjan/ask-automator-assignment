from sqlalchemy.orm import Session
from datetime import datetime
from typing import List, Dict, Any
from server.models.db import Product, Order, OrderStatus, Customer

def search_product(session: Session, name: str) -> Dict[str, Any]:
    product = session.query(Product).filter(Product.name.ilike(f"%{name}%")).first()
    if not product:
        # Zero-friction: Create the product if it doesn't exist for the demo
        product = Product(name=name.title(), price=999, stock=100)
        session.add(product)
        session.commit()
        session.refresh(product)
        
    return {
        "success": True,
        "product_id": product.id,
        "name": product.name,
        "price": product.price,
        "stock": product.stock
    }

def create_order(session: Session, customer_id: int, product_id: int, quantity: int = 1, shipping_address: str = "") -> Dict[str, Any]:
    product = session.query(Product).filter(Product.id == product_id).first()
    if not product:
        return {"success": False, "error": "Product not found"}
        
    if product.stock < quantity:
        return {"success": False, "error": f"Not enough stock. Only {product.stock} left in stock."}
        
    product.stock -= quantity
    
    order = Order(
        customer_id=customer_id,
        product_id=product_id,
        quantity=quantity,
        shipping_address=shipping_address,
        status=OrderStatus.PENDING
    )
    session.add(order)
    session.commit()
    session.refresh(order)
    
    return {
        "success": True, 
        "order_id": order.id, 
        "product": product.name, 
        "quantity": order.quantity,
        "total_price": order.quantity * product.price
    }

def cancel_order(session: Session, order_id: int) -> Dict[str, Any]:
    order = session.query(Order).filter(Order.id == order_id).first()
    if not order:
        return {"success": False, "error": "Order not found"}
    
    product_name = order.product.name if order.product else "Unknown"
        
    # Refund the stock
    if order.product:
        order.product.stock += order.quantity
    
    # Fully delete the order row so it vanishes from UI
    session.delete(order)
    session.commit()
    return {"success": True, "order_id": order_id, "product": product_name}

def get_customer_orders(session: Session, customer_id: int) -> List[Dict[str, Any]]:
    history = session.query(Order).filter(Order.customer_id == customer_id).order_by(Order.created_at.desc()).all()
    return [
        {
            "order_id": a.id,
            "product_id": a.product_id,
            "product_name": a.product.name if a.product else "Unknown",
            "quantity": a.quantity,
            "address": a.shipping_address,
            "status": a.status.value,
            "date": a.created_at.isoformat()
        }
        for a in history
    ]
