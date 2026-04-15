import json
import os
import redis
from typing import Dict, Any, Optional

redis_client = redis.Redis(
    host=os.getenv("REDIS_HOST", "localhost"),
    port=int(os.getenv("REDIS_PORT", "6379")),
    db=int(os.getenv("REDIS_DB", "0")),
    decode_responses=True
)

SESSION_TTL_SECONDS = 20 * 60 

def _get_session_key(customer_id: str) -> str:
    return f"session:{customer_id}"

def _get_long_term_key(customer_id: str) -> str:
    return f"memory:customer:{customer_id}"

def _get_data_key(customer_id: str) -> str:
    return f"data:{customer_id}"

def get_state(customer_id: str) -> Dict[str, Any]:
    key = _get_session_key(customer_id)
    data = redis_client.get(key)
    
    if data:
        redis_client.expire(key, SESSION_TTL_SECONDS)
        return json.loads(data)
    
    return {
        "state": "IDLE",
        "history": []
    }

def update_state(customer_id: str, new_state: str, new_message: Optional[Dict[str, Any]] = None) -> None:
    current_data = get_state(customer_id)
    
    current_data["state"] = new_state
    
    if new_message:
        current_data["history"].append(new_message)
        
    session_key = _get_session_key(customer_id)
    redis_client.setex(
        session_key, 
        SESSION_TTL_SECONDS, 
        json.dumps(current_data)
    )

def get_memory(customer_id: str) -> Dict[str, Any]:
    key = _get_long_term_key(customer_id)
    data = redis_client.get(key)
    if data:
        return json.loads(data)
    return {}

def update_memory(customer_id: str, updates: Dict[str, Any]) -> None:
    current_memory = get_memory(customer_id)
    current_memory.update(updates)
    
    key = _get_long_term_key(customer_id)
    redis_client.set(key, json.dumps(current_memory))

def get_campaign_flag(customer_id: str) -> Optional[str]:
    memory = get_memory(customer_id)
    return memory.get("pending_campaign")

def set_campaign_flag(customer_id: str, campaign_text: str) -> None:
    update_memory(customer_id, {"pending_campaign": campaign_text})
    
def clear_campaign_flag(customer_id: str) -> None:
    key = _get_long_term_key(customer_id)
    current = get_memory(customer_id)
    current.pop("pending_campaign", None)
    redis_client.set(key, json.dumps(current))

def get_session_data(customer_id: str) -> Dict[str, Any]:
    key = _get_data_key(customer_id)
    data = redis_client.get(key)
    if data:
        return json.loads(data)
    return {
        "customer_name": None,
        "shipping_address": None,
        "cart": [] # Array of {"product_name": str, "quantity": int}
    }

def update_session_data(customer_id: str, updates: Dict[str, Any]) -> None:
    current = get_session_data(customer_id)
    current.update(updates)
    key = _get_data_key(customer_id)
    redis_client.setex(key, SESSION_TTL_SECONDS, json.dumps(current))

def clear_session_data(customer_id: str) -> None:
    key = _get_data_key(customer_id)
    redis_client.delete(key)
