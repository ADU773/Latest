from ultralytics import YOLO
import cv2

# =========================
# CONFIG
# =========================
VIDEO_PATH = r"C:\\Users\\aadva\\OneDrive\\Desktop\\Testvideo\\test1.mp4"

HUMAN_CONF = 0.4
VEHICLE_CONF = 0.4
TRASH_CONF = 0.35

FRAME_SKIP = 1

TARGET_WIDTH = 960
TARGET_HEIGHT = 540

# =========================
# LOAD MODELS
# =========================
# COCO pretrained model for humans & vehicles
coco_model = YOLO("yolo11n.pt")

# CCTV-trained trash model
trash_model = YOLO("runs/detect/trash_cctv_base2/weights/best.pt")

# =========================
# VIDEO SETUP
# =========================
cap = cv2.VideoCapture(VIDEO_PATH)
if not cap.isOpened():
    print("Could not open video")
    exit()

cv2.namedWindow("Garbage Disposal Detection", cv2.WINDOW_NORMAL)
cv2.resizeWindow("Garbage Disposal Detection", 1200, 675)

frame_count = 0

# =========================
# MAIN LOOP
# =========================
while True:
    ret, frame = cap.read()
    if not ret:
        break

    frame_count += 1
    if frame_count % FRAME_SKIP != 0:
        continue

    frame = cv2.resize(frame, (TARGET_WIDTH, TARGET_HEIGHT))

    # -------------------------
    # HUMAN + VEHICLE TRACKING
    # -------------------------
    hv_results = coco_model.track(
        frame,
        conf=HUMAN_CONF,
        classes=[0, 2],  # 0 = person, 2 = vehicle
        persist=True,
        tracker="bytetrack.yaml",
        verbose=False
    )

    # -------------------------
    # TRASH DETECTION
    # -------------------------
    trash_results = trash_model(
        frame,
        conf=TRASH_CONF,
        verbose=False
    )

    # =========================
    # SEMANTIC INTERPRETATION
    # =========================
    human_detected = False
    vehicle_detected = False
    trash_detected = False

    # -------------------------
    # DRAW HUMANS & VEHICLES
    # -------------------------
    for r in hv_results:
        if r.boxes.id is None:
            continue

        for box, cls, tid in zip(r.boxes.xyxy, r.boxes.cls, r.boxes.id):
            x1, y1, x2, y2 = map(int, box)
            cls = int(cls)
            tid = int(tid)

            if cls == 0:
                human_detected = True
                color = (255, 0, 0)
                label = f"HUMAN {tid}"
            elif cls == 2:
                vehicle_detected = True
                color = (0, 255, 255)
                label = f"VEHICLE {tid}"
            else:
                continue

            cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
            cv2.putText(
                frame,
                label,
                (x1, y1 - 6),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                color,
                2
            )

    # -------------------------
    # DRAW TRASH
    # -------------------------
    for r in trash_results:
        for box in r.boxes:
            trash_detected = True
            x1, y1, x2, y2 = map(int, box.xyxy[0])

            cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 0, 255), 2)
            cv2.putText(
                frame,
                "TRASH",
                (x1, y1 - 6),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                (0, 0, 255),
                2
            )

    # =========================
    # SEMANTIC SENTENCE GENERATION
    # =========================
    semantic_sentences = []

    if human_detected:
        semantic_sentences.append("A person is present in the scene.")

    if vehicle_detected:
        semantic_sentences.append("A vehicle is present in the area.")

    if trash_detected:
        semantic_sentences.append("Trash has been detected in the scene.")

    if human_detected and trash_detected:
        semantic_sentences.append("A person is near a trash object.")

    # Display semantic sentences
    y_offset = 30
    for sentence in semantic_sentences:
        cv2.putText(
            frame,
            sentence,
            (10, y_offset),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (255, 255, 255),
            2
        )
        y_offset += 30

    # -------------------------
    # DISPLAY
    # -------------------------
    cv2.imshow("Garbage Disposal Detection", frame)

    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

# =========================
# CLEANUP
# =========================
cap.release()
cv2.destroyAllWindows()