"""FastAPI service that classifies satellite / aerial images.

Serves the NWPU-RESISC45 Keras classifier (45 classes, 128x128) exported by
the notebooks in training/.

Class names and input size come from a JSON file saved next to the model
(same name, .json extension). The input size can also be read from the model.

Preprocessing matches training: RGB, centre crop to a square, PIL bilinear
resize to the model's input size, float32 in [0, 255]. The models normalise
pixels themselves.
"""

from __future__ import annotations

import io
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("KERAS_BACKEND", "torch")

ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = Path(os.environ.get("MODEL_PATH", ROOT / "model" / "resisc45_model.keras"))
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_ORIGINS = os.environ.get(
    "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

state: dict = {"model": None, "classes": [], "input_size": 0, "meta": {}}


def load_metadata(model_path: Path) -> dict:
    meta_path = model_path.with_suffix(".json")
    if meta_path.exists():
        return json.loads(meta_path.read_text(encoding="utf-8"))
    return {}


def strip_augmentation(model):
    """Rebuild the model without Random* augmentation layers, if it has any.

    Some exports have augmentation inside the model,
    and recent Keras 3 versions can apply it at inference, which makes
    predictions random. Models with no such layers are returned unchanged.
    """
    import keras

    if not any(type(l).__name__.startswith("Random") for l in model.layers):
        return model
    inputs = keras.Input(shape=model.input_shape[1:])
    x = inputs
    for layer in model.layers:
        if isinstance(layer, keras.layers.InputLayer) or type(layer).__name__.startswith("Random"):
            continue
        x = layer(x)
    return keras.Model(inputs, x, name=f"{model.name}_inference")


def configure(model, meta: dict) -> None:
    """Store the model plus the class list and input size the API needs."""
    n_out = int(model.output_shape[-1])
    classes = meta.get("classes")
    if not classes:
        classes = [f"class_{i}" for i in range(n_out)]
    if len(classes) != n_out:
        raise ValueError(f"Metadata lists {len(classes)} classes but the model outputs {n_out}.")
    size = model.input_shape[1] or meta.get("input_size")
    if not size:
        raise ValueError("Cannot tell the model's input size; add input_size to the .json file.")
    state.update(model=model, classes=list(classes), input_size=int(size), meta=meta)


def load_model() -> None:
    import keras

    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model not found at {MODEL_PATH}. Put the .keras file there or set MODEL_PATH."
        )
    model = strip_augmentation(keras.models.load_model(MODEL_PATH, compile=False))
    configure(model, load_metadata(MODEL_PATH))


@asynccontextmanager
async def lifespan(_: FastAPI):
    if state["model"] is None:
        load_model()
        s = state["input_size"]
        # Warm up so the first real request isn't slow.
        state["model"].predict(np.zeros((1, s, s, 3), np.float32), verbose=0)
    yield


app = FastAPI(title="Satellite Scene Classifier", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in ALLOWED_ORIGINS if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def preprocess(data: bytes, size: int) -> tuple[np.ndarray, tuple[int, int]]:
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail="File is not a readable image.") from exc
    original_size = img.size
    img = img.convert("RGB")
    w, h = img.size
    if w != h:  # centre crop so screenshots aren't squashed
        s = min(w, h)
        left, top = (w - s) // 2, (h - s) // 2
        img = img.crop((left, top, left + s, top + s))
    if img.size != (size, size):
        img = img.resize((size, size), Image.BILINEAR)
    return np.asarray(img, dtype=np.float32)[None, ...], original_size


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": state["model"] is not None,
        "dataset": state["meta"].get("dataset"),
        "input_size": state["input_size"],
        "test_accuracy": state["meta"].get("test_accuracy"),
        "val_accuracy": state["meta"].get("val_accuracy"),
        "checkpoint": (
            f'{state["meta"]["stage"]} epoch {state["meta"]["epoch"]}'
            if state["meta"].get("epoch") else None
        ),
        "classes": state["classes"],
    }


@app.post("/predict")
async def predict(file: UploadFile = File(...)):
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Empty file.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image is larger than 10 MB.")

    size = state["input_size"]
    x, original_size = preprocess(data, size)
    probs = np.asarray(state["model"].predict(x, verbose=0)[0], dtype=float)
    order = np.argsort(-probs)
    top = int(order[0])
    classes = state["classes"]
    return {
        "label": classes[top],
        "confidence": round(float(probs[top]), 6),
        "scores": [{"label": classes[i], "probability": round(float(probs[i]), 6)} for i in order],
        "original_size": {"width": original_size[0], "height": original_size[1]},
        "input_size": size,
        "resized": original_size != (size, size),
        "cropped": original_size[0] != original_size[1],
    }
