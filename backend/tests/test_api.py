import io
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

import app as app_module

ROOT = Path(__file__).resolve().parents[2]
RESISC_CLASSES = [f"scene_{i}" for i in range(45)]


class StubModel:
    """Returns fixed probabilities and records the input it received."""

    def __init__(self, size=128, n=45, top=7):
        self.input_shape = (None, size, size, 3)
        self.output_shape = (None, n)
        self.layers = []
        self.n, self.top = n, top
        self.last_input = None

    def predict(self, x, verbose=0):
        self.last_input = x
        p = np.full((x.shape[0], self.n), 0.18 / (self.n - 1), dtype=np.float32)
        p[:, self.top] = 0.82
        return p


def make_client(stub, meta):
    app_module.configure(stub, meta)
    client = TestClient(app_module.app)
    client.__enter__()
    client.stub = stub
    return client


@pytest.fixture
def client():
    c = make_client(StubModel(), {"classes": RESISC_CLASSES, "dataset": "NWPU-RESISC45"})
    yield c
    c.__exit__(None, None, None)
    app_module.state["model"] = None


def png_bytes(size=(128, 128), mode="RGB", color=(10, 120, 200)):
    buf = io.BytesIO()
    Image.new(mode, size, color if mode == "RGB" else 128).save(buf, format="PNG")
    return buf.getvalue()


def test_health(client):
    body = client.get("/health").json()
    assert body["model_loaded"] is True
    assert body["input_size"] == 128
    assert len(body["classes"]) == 45


def test_predict_exact_size(client):
    r = client.post("/predict", files={"file": ("tile.png", png_bytes(), "image/png")})
    assert r.status_code == 200
    body = r.json()
    assert body["label"] == "scene_7"
    assert body["confidence"] == pytest.approx(0.82, abs=1e-5)
    assert len(body["scores"]) == 45 and body["scores"][0]["label"] == "scene_7"
    assert body["resized"] is False and body["cropped"] is False
    x = client.stub.last_input
    assert x.shape == (1, 128, 128, 3) and x.dtype == np.float32
    assert x[0, 0, 0].tolist() == [10.0, 120.0, 200.0]  # stays 0-255


def test_screenshot_is_centre_cropped(client):
    # 300x200: left 50 px red, centre 200 px green, right 50 px blue
    img = Image.new("RGB", (300, 200), (0, 255, 0))
    img.paste((255, 0, 0), (0, 0, 50, 200))
    img.paste((0, 0, 255), (250, 0, 300, 200))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    r = client.post("/predict", files={"file": ("shot.png", buf.getvalue(), "image/png")})
    body = r.json()
    assert body["cropped"] is True and body["resized"] is True
    x = client.stub.last_input
    assert x.shape == (1, 128, 128, 3)
    assert np.all(x[0, :, :, 1] == 255) and np.all(x[0, :, :, 0] == 0)  # only the green centre


def test_grayscale_converted(client):
    r = client.post("/predict", files={"file": ("g.png", png_bytes((64, 64), "L"), "image/png")})
    assert r.status_code == 200
    assert client.stub.last_input.shape == (1, 128, 128, 3)


def test_rejects_non_image(client):
    r = client.post("/predict", files={"file": ("x.txt", b"not an image", "text/plain")})
    assert r.status_code == 400


def test_rejects_empty(client):
    r = client.post("/predict", files={"file": ("x.png", b"", "image/png")})
    assert r.status_code == 400


def test_metadata_class_count_must_match():
    with pytest.raises(ValueError):
        app_module.configure(StubModel(n=45), {"classes": ["a", "b"]})
