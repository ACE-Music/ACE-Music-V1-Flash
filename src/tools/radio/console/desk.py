"""Where a place on the desk is seen: the numbers of console.cu and of radio-console.js."""
import math
import numpy as np
LEAN = math.radians(31); C, S, TOP, BACK = math.cos(LEAN), math.sin(LEAN), -34.0, -6.0
WIDE = dict(eye=(36, -20, 660), pitch=36, slot=-3.5); TALL = dict(eye=(0, -20, 660), pitch=23, slot=-1.8)
def seen(eye, x, s, h):
    """From the desk (across, down the slope, out of it) to millimetres of the picture."""
    y, z = TOP + C * s - S * h, BACK + S * s + C * h; near = eye[2] / (eye[2] - z); return eye[0] + (x - eye[0]) * near, eye[1] + (y - eye[1]) * near
def deck(eye, X, Y, up):
    """From the picture to the plane that lies `up` above the desk."""
    h0 = -S * (eye[1] - TOP) + C * (eye[2] - BACK); dh = -S * (Y - eye[1]) - C * eye[2]; t = (up - h0) / dh
    y, z = eye[1] + (Y - eye[1]) * t, eye[2] * (1 - t); return eye[0] + (X - eye[0]) * t, (y - TOP) * C + (z - BACK) * S
