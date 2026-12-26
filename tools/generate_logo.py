"""Generează logo.png (256x256) pentru pluginul Eagle.

Plăcuță roșie rotunjită + triunghi alb «play», desenat la rezoluție mare
(supersampling 8x) și micșorat cu antialiasing. Fundal transparent.

Rulare (din rădăcina proiectului):
    python tools/generate_logo.py
"""
import os

from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "logo.png")
SIZE = 256
SS = 8
RED = (255, 0, 51, 255)
WHITE = (255, 255, 255, 255)


def main():
    s = SIZE * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    margin = s * 0.04
    radius = s * 0.24
    d.rounded_rectangle([margin, margin, s - margin, s - margin], radius=radius, fill=RED)

    cx, cy = s / 2, s / 2
    half_h = s * 0.21
    half_w = s * 0.17
    x_left = cx - half_w * 0.75
    x_right = cx + half_w
    pts = [(x_left, cy - half_h), (x_right, cy), (x_left, cy + half_h)]
    d.polygon(pts, fill=WHITE)
    for px, py in pts:
        r = s * 0.035
        d.ellipse([px - r, py - r, px + r, py + r], fill=WHITE)

    img = img.resize((SIZE, SIZE), Image.LANCZOS)
    img.save(OUT, "PNG")
    print(f"OK  {OUT}  ({SIZE}x{SIZE})")


if __name__ == "__main__":
    main()
