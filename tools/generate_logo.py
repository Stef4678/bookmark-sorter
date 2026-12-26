"""Generate logo.png (256x256) for the plugin.

A neutral bookmark-and-folder sorting mark drawn at high resolution
(8x supersampling) and downscaled with antialiasing. Transparent
background. Deliberately avoids YouTube red, a play button inside a red
rounded rectangle, and any other YouTube branding, so the artwork does
not suggest endorsement by or affiliation with YouTube/Google.

Run (from the project root):
    python tools/generate_logo.py
"""
import os

from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "logo.png")
SIZE = 256
SS = 8
NAVY = (31, 41, 55, 255)
TEAL = (13, 148, 136, 255)
SKY = (56, 189, 248, 255)
WHITE = (255, 255, 255, 255)


def bookmark(d, x, y, w, h, fill):
    notch = h * 0.22
    d.polygon(
        [(x, y), (x + w, y), (x + w, y + h), (x + w / 2, y + h - notch), (x, y + h)],
        fill=fill,
    )


def main():
    s = SIZE * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Rounded navy tile.
    margin = s * 0.04
    d.rounded_rectangle(
        [margin, margin, s - margin, s - margin],
        radius=s * 0.22,
        fill=NAVY,
    )

    # Folder behind the bookmarks.
    folder_x = s * 0.20
    folder_y = s * 0.34
    folder_w = s * 0.60
    folder_h = s * 0.42
    tab_w = s * 0.24
    tab_h = s * 0.07
    d.rounded_rectangle(
        [folder_x, folder_y + tab_h * 0.45, folder_x + folder_w, folder_y + folder_h],
        radius=s * 0.045,
        outline=(255, 255, 255, 255),
        width=max(8, int(s * 0.012)),
        fill=SKY,
    )
    d.rounded_rectangle(
        [folder_x, folder_y, folder_x + tab_w, folder_y + tab_h * 1.35],
        radius=s * 0.035,
        outline=(255, 255, 255, 255),
        width=max(8, int(s * 0.012)),
        fill=SKY,
    )

    # White folder opening, with three bookmark ribbons rising from it.
    # The ribbons are drawn after the folder so they stay visible above it.
    d.rounded_rectangle(
        [folder_x + s * 0.045, folder_y + s * 0.075, folder_x + folder_w - s * 0.045, folder_y + folder_h - s * 0.045],
        radius=s * 0.035,
        fill=WHITE,
    )
    bookmark(d, folder_x + s * 0.085, folder_y - s * 0.135, s * 0.105, s * 0.34, TEAL)
    bookmark(d, folder_x + s * 0.225, folder_y - s * 0.165, s * 0.105, s * 0.37, NAVY)
    bookmark(d, folder_x + s * 0.365, folder_y - s * 0.135, s * 0.105, s * 0.34, SKY)

    img = img.resize((SIZE, SIZE), Image.LANCZOS)
    img.save(OUT, "PNG")
    print(f"OK  {OUT}  ({SIZE}x{SIZE})")


if __name__ == "__main__":
    main()
