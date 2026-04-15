import json
import re
from typing import Dict, Any, Tuple
from sqlalchemy.orm import Session
from datetime import datetime, timedelta

from server.agent.memory import (
    get_state,
    update_state,
    get_session_data,
    update_session_data,
    clear_session_data
)
from server.agent.prompts import SALES_AGENT_PROMPT
from server.agent.llm_caller import call_llm
from server.agent.tools import (
    create_order,
    cancel_order,
    get_customer_orders,
    search_product
)

CANCEL_KEYWORDS = {"cancel", "remove", "delete"}

def _detect_intent(text: str) -> str:
    lowered = text.lower()
    if any(kw in lowered for kw in CANCEL_KEYWORDS) and "order" not in lowered and "buy" not in lowered:
        return "cancel"
    history_phrases = {"my order", "order status", "history"}
    if any(kw in lowered for kw in history_phrases) and "buy" not in lowered and "cancel" not in lowered:
        return "history"
    return "shop"

def _clean_name(name: str) -> str:
    words = name.title().split()
    seen, unique = set(), []
    for w in words:
        if w.lower() not in seen:
            seen.add(w.lower())
            unique.append(w)
    return " ".join(unique)



async def process_user_input(
    session: Session,
    customer_id: int,
    user_input: str
) -> Tuple[str, Dict[str, Any]]:

    session_data = get_session_data(customer_id)
    state_data   = get_state(customer_id)

    async def finish(resp: str, data: dict, state: str) -> Tuple[str, Dict[str, Any]]:
        update_state(customer_id, state, {"user": user_input, "agent": resp})
        return resp, data

    intent = _detect_intent(user_input)

    # ── HISTORY ───────────────────────────────────────────────────────────────
    if intent == "history":
        records = get_customer_orders(session, customer_id)
        if not records:
            response = "You have no orders yet."
        else:
            lines = []
            for r in records[:3]:
                lines.append(f"Order #{r['order_id']}: {r['quantity']}x {r['product_name']} ({r['status']})")
            response = "Here are your recent orders: " + "; ".join(lines)
        return await finish(response, {}, 'IDLE')

    # ── CANCEL ────────────────────────────────────────────────────────────────
    if intent == "cancel":
        records = get_customer_orders(session, customer_id)
        records = [r for r in records if r["status"] == "PENDING"]
        if not records:
            response = "You don't have any pending orders to cancel."
            return await finish(response, {}, 'IDLE')
            
        lower_input = user_input.lower()
        matched = None
        for r in records:
            if r["product_name"].lower() in lower_input:
                matched = r
                break

        if not matched and len(records) == 1:
            matched = records[0]

        if matched:
            result = cancel_order(session, matched["order_id"])
            if result.get("success"):
                response = f"Done! Your order for {result.get('product', 'the item')} has been cancelled."
                return await finish(response, {"cancelled": True}, 'IDLE')
            else:
                response = f"I couldn't cancel the order: {result.get('error', 'Unknown error')}"
                return await finish(response, {}, 'IDLE')
        else:
            lines = []
            for r in records:
                lines.append(f"Order #{r['order_id']} for {r['product_name']}")
            response = "Which order would you like to cancel? " + "; ".join(lines)
            return await finish(response, {}, 'CANCELLING')

    # ── SALES CONSULTATION (SHOPPING) ─────────────────────────────────────────
    # Format chat history
    history_lines = []
    for h in state_data.get("history", [])[-8:]:
        history_lines.append(f"User: {h['user']}")
        history_lines.append(f"Agent: {h['agent']}")
    chat_history = "\n".join(history_lines)

    prompt = SALES_AGENT_PROMPT.format(
        session_data=json.dumps(session_data, indent=2),
        chat_history=chat_history,
        user_input=user_input
    )

    try:
        llm_response = await call_llm(prompt)
    except Exception as e:
        return await finish("I'm sorry, I encountered an issue processing that. Could you repeat?", {}, 'SHOPPING')
        
    agent_reply = llm_response.get("agent_reply", "I'm not sure how to respond to that.")
    cart = llm_response.get("cart", list(session_data.get("cart", [])))
    cust_name = llm_response.get("customer_name") or session_data.get("customer_name")
    address = llm_response.get("shipping_address") or session_data.get("shipping_address")
    ready = llm_response.get("ready_to_checkout", False)
    
    # Clean up name if present
    if cust_name and cust_name.lower() not in ("null", "none"):
        name_match = re.search(r"\b(?:my name is|i am|i'm)\s+([a-z][a-z\s'-]{1,40})", user_input, flags=re.IGNORECASE)
        if name_match:
            cust_name = name_match.group(1).strip(" .,!?:;")
        cust_name = _clean_name(cust_name)

    updates = {
        "cart": cart,
        "customer_name": cust_name,
        "shipping_address": address
    }
    update_session_data(customer_id, updates)

    # ── CHECKOUT ─────────────────────────────────────────────────────────────
    if ready:
        if not cart:
            return await finish("Your cart is empty. What would you like to buy?", {}, 'SHOPPING')
            
        if not cust_name or not address:
            # LLM said ready but missing details
            missing = []
            if not cust_name: missing.append("name")
            if not address: missing.append("address")
            missing_str = " and ".join(missing)
            agent_reply = f"Before we checkout, I just need your {missing_str}."
            return await finish(agent_reply, {}, 'CHECKOUT')
            
        # Place Orders!
        total_price = 0
        ordered_items = []
        for item in cart:
            p_name = item.get("product_name")
            qty = item.get("quantity", 1)
            
            # Zero-friction product search/create
            res = search_product(session, p_name)
            p_id = res["product_id"]
            
            # Create Order
            order_res = create_order(
                session,
                customer_id=customer_id,
                product_id=p_id,
                quantity=qty,
                shipping_address=address
            )
            
            if order_res.get("success"):
                total_price += order_res["total_price"]
                ordered_items.append(f"{qty}x {order_res['product']}")

        clear_session_data(customer_id)
        
        items_str = ", ".join(ordered_items)
        agent_reply = (
            f"All done, {cust_name}! Your order for {items_str} is confirmed. "
            f"The total is ${total_price}. It will be shipped to {address}. Thank you for shopping with us!"
        )
        return await finish(agent_reply, {"booking": True}, 'IDLE')
        
    return await finish(agent_reply, {"extracted_info": llm_response}, 'SHOPPING')
