"""Draws app/chess.ico: a blue tile with a white knight (the app's pieces/wN mark). Run once: py app/make_icon.py"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
BLUE, WHITE = (37, 99, 235, 255), (255, 255, 255, 255)


def tile(size):
    big = size * 4   # draw large, shrink down: smooth edges
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, big - 1, big - 1), radius=int(big * 0.22), fill=BLUE)
    font = ImageFont.truetype("C:/Windows/Fonts/seguisym.ttf", int(big * 0.78))
    knight = "\u265E"   # black knight glyph, filled white
    box = d.textbbox((0, 0), knight, font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((big - w) / 2 - box[0], (big - h) / 2 - box[1]), knight, font=font, fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    tile(256).save(HERE / "chess.ico", sizes=[(s, s) for s in sizes])
    tile(256).save(HERE / "chess.png")
    print("wrote", HERE / "chess.ico")
