#!/usr/bin/env python3
"""Draw the Home Log icons with the standard library only."""

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SAGE = (35, 79, 67, 255)
PAPER = (243, 239, 230, 255)
DOOR = (231, 176, 137, 255)


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png(path, size, pixels):
    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)
        raw.extend(pixels[y * stride:(y + 1) * stride])
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


def point_in_tri(px, py, ax, ay, bx, by, cx, cy):
    def sign(x1, y1, x2, y2, x3, y3):
        return (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3)
    d1 = sign(px, py, ax, ay, bx, by)
    d2 = sign(px, py, bx, by, cx, cy)
    d3 = sign(px, py, cx, cy, ax, ay)
    has_neg = d1 < 0 or d2 < 0 or d3 < 0
    has_pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (has_neg and has_pos)


def color_at(x, y, geom):
    left, width, roof_top, roof_base, wall_bottom, wall_left, wall_right, door_left, door_right, door_top = geom
    color = SAGE
    if point_in_tri(x, y, left + width * 0.10, roof_base, left + width * 0.50, roof_top, left + width * 0.90, roof_base):
        color = PAPER
    if wall_left <= x <= wall_right and roof_base <= y <= wall_bottom:
        color = PAPER
    if door_left <= x <= door_right and door_top <= y <= wall_bottom:
        color = DOOR
    return color


def draw(size, inset):
    left = size * inset
    top = size * inset
    width = size * (1 - 2 * inset)
    height = width
    geom = (
        left,
        width,
        top + height * 0.08,
        top + height * 0.46,
        top + height * 0.90,
        left + width * 0.18,
        left + width * 0.82,
        left + width * 0.42,
        left + width * 0.58,
        top + height * 0.62,
    )
    pixels = bytearray()
    offsets = (0.25, 0.75)
    for y in range(size):
        for x in range(size):
            acc = [0, 0, 0, 0]
            for oy in offsets:
                for ox in offsets:
                    color = color_at(x + ox, y + oy, geom)
                    for i in range(4):
                        acc[i] += color[i]
            pixels.extend(int(channel / 4) for channel in acc)
    return pixels


def main():
    out = ROOT / "icons"
    out.mkdir(exist_ok=True)
    icons = {
        "icon-192.png": (192, 0.08),
        "icon-512.png": (512, 0.08),
        "icon-maskable-512.png": (512, 0.18),
        "apple-touch-icon.png": (180, 0.08),
    }
    for name, (size, inset) in icons.items():
        write_png(out / name, size, draw(size, inset))
        print(name, size)


if __name__ == "__main__":
    main()
