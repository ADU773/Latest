from fastapi import FastAPI, File, UploadFile, HTTPException, Form
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO
import os
import cv2
import tempfile
import shutil
import math
import logging
import traceback
from collections import defaultdict

# --- Logging Setup ---
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
)
logger = logging.getLogger(__name__)

app = FastAPI(title="Vision Insights Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Model Paths ---
MODEL_DIR        = os.path.join(os.path.dirname(__file__), 'models')
COCO_MODEL_PATH  = os.path.join(MODEL_DIR, 'yolo11n.pt')   # person + car
TRASH_MODEL_PATH = os.path.join(MODEL_DIR, 'best.pt')      # trash

# --- Frame config ---
MAX_FRAMES = 300
FRAME_SKIP = 5

coco_model  = None   # yolo11n.pt  → person (cls 0), car (cls 2)
trash_model = None   # best.pt     → trash


@app.on_event("startup")
def load_models():
    global coco_model, trash_model

    # COCO model
    logger.info("Loading COCO model (yolo11n.pt)...")
    try:
        coco_model = YOLO(COCO_MODEL_PATH)   # auto-downloads if not present
        logger.info(f"COCO model loaded. Classes: {coco_model.names}")
    except Exception as e:
        logger.error(f"Failed to load COCO model: {e}", exc_info=True)

    # Trash model
    if not os.path.exists(TRASH_MODEL_PATH):
        logger.error(f"Trash model not found at {TRASH_MODEL_PATH}")
    else:
        try:
            trash_model = YOLO(TRASH_MODEL_PATH)
            logger.info(f"Trash model loaded. Classes: {trash_model.names}")
        except Exception as e:
            logger.error(f"Failed to load trash model: {e}", exc_info=True)


@app.get("/")
def read_root():
    return {"message": "Vision Insights Backend is running."}


@app.get("/classes")
def get_classes():
    """Shows class names for both models — handy for debugging."""
    return {
        "coco_model":  coco_model.names  if coco_model  else None,
        "trash_model": trash_model.names if trash_model else None,
    }


@app.post("/predict")
async def predict(file: UploadFile = File(...), confidence: float = Form(0.35)):
    """
    Accepts a video file and returns detections for person, car, and trash.
      - yolo11n.pt → person + car
      - best.pt    → trash
    """
    # confidence comes directly from the frontend slider (0.0 – 1.0)
    human_conf   = confidence
    vehicle_conf = confidence
    trash_conf   = max(0.1, confidence - 0.05)  # trash slightly lower for sensitivity
    logger.info(f"/predict | file={file.filename} | confidence={confidence} | trash_conf={trash_conf}")

    if coco_model is None and trash_model is None:
        raise HTTPException(status_code=503, detail="No models loaded. Check backend logs.")

    with tempfile.TemporaryDirectory() as temp_dir:
        video_path = os.path.join(temp_dir, file.filename)

        try:
            with open(video_path, "wb") as buf:
                shutil.copyfileobj(file.file, buf)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Could not save file: {e}")

        try:
            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                raise HTTPException(status_code=500, detail="Could not open video file.")

            frame_width  = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            frame_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            fps          = cap.get(cv2.CAP_PROP_FPS) or 25

            # Centroid tracker: class_name → {track_id: [cx, cy, last_seen_frame]}
            # Tracks persist across frames; evicted only after MAX_AGE missed frames.
            MAX_CENTROID_DIST = 80
            MAX_AGE = 10            # frames before a lost track is evicted
            tracker = defaultdict(dict)   # {class_name: {tid: [cx, cy, last_frame]}}
            next_id = defaultdict(lambda: 1)

            detected_objects = []
            frame_count = 0

            logger.info("Starting frame-by-frame analysis...")

            while cap.isOpened() and frame_count < MAX_FRAMES:
                ret, frame = cap.read()
                if not ret:
                    break

                if frame_count % FRAME_SKIP != 0:
                    frame_count += 1
                    continue

                timestamp_seconds = frame_count / fps
                timestamp_str = (
                    f"{math.floor(timestamp_seconds / 60):02d}:"
                    f"{math.floor(timestamp_seconds % 60):02d}"
                )

                frame_detections = []  # list of (box, class_name)

                # ── yolo11n.pt: person (0) + car (2) ─────────────────────────
                if coco_model is not None:
                    hv_results = coco_model(
                        frame,
                        conf=min(human_conf, vehicle_conf),
                        classes=[0, 2],
                        verbose=False
                    )
                    for r in hv_results:
                        for box in r.boxes:
                            cls = int(box.cls[0])
                            if box.conf[0].item() < (human_conf if cls == 0 else vehicle_conf):
                                continue
                            class_name = "person" if cls == 0 else "car"
                            frame_detections.append((box, class_name))

                # ── best.pt: trash ────────────────────────────────────────────
                if trash_model is not None:
                    trash_results = trash_model(
                        frame,
                        conf=trash_conf,
                        verbose=False
                    )
                    for r in trash_results:
                        for box in r.boxes:
                            frame_detections.append((box, "trash"))

                # ── Centroid tracking + build response ────────────────────────
                # Set of track IDs matched this frame (so we can mark the rest as "still alive")
                matched_ids = defaultdict(set)

                for box, class_name in frame_detections:
                    x1, y1, x2, y2 = [v.item() for v in box.xyxy[0]]
                    cx = (x1 + x2) / 2
                    cy = (y1 + y2) / 2

                    # Find closest existing track that hasn't been matched yet this frame
                    best_id, best_dist = None, float("inf")
                    for tid, (pcx, pcy, _last) in tracker[class_name].items():
                        if tid in matched_ids[class_name]:
                            continue   # already claimed by another detection this frame
                        dist = math.hypot(cx - pcx, cy - pcy)
                        if dist < best_dist:
                            best_dist, best_id = dist, tid

                    if best_id is not None and best_dist < MAX_CENTROID_DIST:
                        obj_id = best_id
                    else:
                        obj_id = next_id[class_name]
                        next_id[class_name] += 1

                    # Update centroid and last-seen frame
                    tracker[class_name][obj_id] = (cx, cy, frame_count)
                    matched_ids[class_name].add(obj_id)

                    detected_objects.append({
                        "id":               obj_id,
                        "timestamp":        timestamp_str,
                        "timestampSeconds": round(timestamp_seconds, 3),
                        "object":           class_name,
                        "confidence":       round(box.conf[0].item(), 4),
                        "box": [
                            x1 / frame_width,
                            y1 / frame_height,
                            x2 / frame_width,
                            y2 / frame_height,
                        ],
                    })

                # Evict stale tracks (not seen for more than MAX_AGE frames)
                for class_name in list(tracker.keys()):
                    tracker[class_name] = {
                        tid: val
                        for tid, val in tracker[class_name].items()
                        if frame_count - val[2] <= MAX_AGE
                    }
                frame_count += 1

            cap.release()
            logger.info(
                f"Done. Frames: {frame_count} | Detections: {len(detected_objects)}"
            )

        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Processing error: {e}\n{traceback.format_exc()}")
            if 'cap' in locals() and cap.isOpened():
                cap.release()
            raise HTTPException(status_code=500, detail=f"Processing error: {e}")

    return JSONResponse(content={"detectedObjects": detected_objects})


@app.get("/health")
def health_check():
    if coco_model is not None or trash_model is not None:
        return {
            "status":             "ok",
            "coco_model_loaded":  coco_model  is not None,
            "trash_model_loaded": trash_model is not None,
        }
    return JSONResponse(
        status_code=503,
        content={"status": "error", "message": "No models loaded."}
    )
