import asyncio
import json
from dotenv import load_dotenv
load_dotenv()  # Load GROQ_API_KEY and other env vars from .env file
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from server.agent.orchestrator import process_user_input
from server.stt import VoskStreamingSTT
from server.tts import CoquiStreamingTTS
from server.barge_in import BargeInController
from server.models.db import Base
from server.api import router as api_router
from server.latency import LatencyTracker
from server.models.db import Customer
from server.keep_alive import start_keep_alive
import os
from datetime import datetime

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)

# ── Health-check endpoint (used by keep-alive pinger & Render health checks) ──
@app.get("/health")
async def health_check():
    return {"status": "alive", "timestamp": datetime.utcnow().isoformat()}

from server.models.db import engine, SessionLocal, Base
Base.metadata.create_all(bind=engine)

VOSK_MODELS = {"en": "models/vosk-en"} if os.path.exists("models/vosk-en") else {}

stt_engine = VoskStreamingSTT(VOSK_MODELS)
tts_engine = CoquiStreamingTTS()

@app.on_event("startup")
async def startup_event():
    from server.campaign import start_campaign_scheduler
    start_campaign_scheduler()
    # Keep the service alive 24/7 on Render free tier
    start_keep_alive()

@app.websocket("/ws/voice")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    
    db_session = SessionLocal()

    config_msg = await websocket.receive_text()
    config = json.loads(config_msg)
    
    customer_id = config.get("customer_id")
    customer_name = (config.get("customer_name") or "").strip()
    customer_phone = (config.get("customer_phone") or "").strip()

    # Resolve customer from config payload. Fallback keeps demo compatibility.
    if not customer_id:
        customer = None
        if customer_phone:
            customer = db_session.query(Customer).filter(Customer.phone == customer_phone).first()
        if not customer and customer_name and customer_phone:
            customer = Customer(name=customer_name, phone=customer_phone)
            db_session.add(customer)
            db_session.commit()
            db_session.refresh(customer)
        customer_id = customer.id if customer else 1

    customer_id = int(customer_id)

    transcript_buffer = ""
    language = "en"
    
    barge_in = BargeInController()
    tracker = LatencyTracker()
    
    recognizer = stt_engine.create_recognizer(language)

    if customer_name:
        from server.agent.memory import update_session_data
        update_session_data(customer_id, {"customer_name": customer_name, "customer_name_snapshot": customer_name})
    
    await websocket.send_json({"type": "config_ack", "language": language})
    
    # [CAMPAIGN MODE CHECK] - Proactive Outbound Call Processing
    from server.agent.memory import get_campaign_flag, clear_campaign_flag
    campaign_prompt = get_campaign_flag(str(customer_id))
    if campaign_prompt:
        print(f"[SYSTEM] Outbound Campaign Triggered for Customer {customer_id}")
        clear_campaign_flag(str(customer_id))
        
        barge_in.reset()
        tracker.start("LLM_TOOL")
        response_text, llm_response = await process_user_input(db_session, customer_id, campaign_prompt, language)
        tracker.stop("LLM_TOOL")
        
        barge_in.set_speaking(True)
        await websocket.send_json({
            "type": "response", 
            "text": response_text,
            "state": "OUTBOUND_CALL", 
            "latency": {
                "stt_ms": tracker.metrics.get("STT"),
                "llm_ms": tracker.metrics.get("LLM_TOOL"),
                "total_ms": sum(v for k, v in tracker.metrics.items() if k != "Total")
            },
            "reasoning": llm_response
        })
        
        tracker.start("TTS")
        try:
            first_audio_chunk = True
            async for audio_chunk in tts_engine.generate_audio_stream(response_text, language=language):
                if first_audio_chunk:
                    tracker.stop("TTS")
                    first_audio_chunk = False
                await websocket.send_bytes(audio_chunk)
                await asyncio.sleep(0.001)
            if first_audio_chunk:
                tracker.stop("TTS")
        except Exception as e:
            print(f"TTS Error on Outbound {e}")
            if first_audio_chunk: tracker.stop("TTS")
        barge_in.set_speaking(False)
        await websocket.send_json({"type": "audio_end", "tts_latency_ms": tracker.metrics.get("TTS", 0)})
    
    try:
        while True:
            message = await websocket.receive()
            if "bytes" in message:
                data = message["bytes"]
                
                if barge_in._is_speaking:
                    barge_in.register_user_speech()
                
                tracker.start("STT")
                stt_result = stt_engine.process_audio_chunk(recognizer, data)
                tracker.stop("STT")
                
                if stt_result["type"] == "partial":
                    display_text = transcript_buffer + " " + stt_result["text"]
                    await websocket.send_json({"type": "partial", "text": display_text.strip()})
                    
                elif stt_result["type"] == "final":
                    text = stt_result["text"]
                    if text.strip() and text != "[Vosk model not downloaded yet]":
                        transcript_buffer += text + " "
                        await websocket.send_json({"type": "partial", "text": transcript_buffer.strip()})
                        barge_in.reset()
                    
            elif "text" in message:
                data = json.loads(message["text"])
                if data.get("type") == "clear_buffer":
                    transcript_buffer = ""
                    from server.agent.memory import clear_session_data, update_state
                    clear_session_data(customer_id)
                    update_state(customer_id, "IDLE", None)
                    await websocket.send_json({"type": "partial", "text": ""})
                    
                elif data.get("type") == "send_message":
                    frontend_text = data.get("text", "").strip()
                    final_text = frontend_text if frontend_text else transcript_buffer.strip()
                    
                    if not final_text:
                        continue
                        
                    transcript_buffer = ""
                        
                    await websocket.send_json({"type": "transcript", "text": final_text})
                    
                    barge_in.reset()
                    

                    
                    import time
                    speech_end_time = time.perf_counter()
                    
                    tracker.start("LLM_TOOL")
                    response_text, llm_response = await process_user_input(db_session, customer_id, final_text)
                    tracker.stop("LLM_TOOL")
                    
                    barge_in.set_speaking(True)
                    
                    await websocket.send_json({
                        "type": "response", 
                        "text": response_text,
                        "state": "ACTIVE", 
                        "latency": {
                            "stt_ms": tracker.metrics.get("STT"),
                            "llm_ms": tracker.metrics.get("LLM_TOOL"),
                            "total_ms": sum(v for k, v in tracker.metrics.items() if k != "Total")
                        },
                        "reasoning": llm_response
                    })
                    
                    tracker.start("TTS")
                    first_audio_chunk = True
                    async for audio_chunk in tts_engine.generate_audio_stream(response_text, language="en"):
                        if first_audio_chunk:
                            tracker.stop("TTS")
                            e2e_latency_ms = (time.perf_counter() - speech_end_time) * 1000
                            print(f"\n" + "="*60)
                            print(f"[MEASUREMENT] End-to-End Latency to First Audio: {e2e_latency_ms:.2f} ms")
                            print(f"="*60 + "\n")
                            first_audio_chunk = False

                        if barge_in.check_interrupted():
                            await websocket.send_json({"type": "barge_in"})
                            break
                        
                        await websocket.send_bytes(audio_chunk)
                        await asyncio.sleep(0.001)
                    
                    if first_audio_chunk:
                        tracker.stop("TTS")
                        
                    barge_in.set_speaking(False)
                    await websocket.send_json({"type": "audio_end", "tts_latency_ms": tracker.metrics.get("TTS", 0)})
                
    except WebSocketDisconnect:
        pass
    except Exception as e:
        print(f"[CRITICAL SOCKET ERROR] {e}")
    finally:
        db_session.close()

# Robust mount for both Local Dev and Docker/HuggingFace (MUST BE LAST)
STATIC_DIR = "server/static" if os.path.exists("server/static") else "static"
if os.path.exists(STATIC_DIR):
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
