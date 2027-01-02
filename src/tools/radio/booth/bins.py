"""On the computer that renders: the prints, sent as PNG, as what the renderer reads."""
import struct, numpy as np
from PIL import Image
for name, fine in (("plate", 10), ("plate-tall", 10), ("bar", 12), ("tape", 16), ("none", 1)):
    a = np.asarray(Image.open(f"prints/{name}.png"), "f4") / 255
    open(f"{name}.bin", "wb").write(struct.pack("iif", a.shape[1], a.shape[0], fine) + a.tobytes())
