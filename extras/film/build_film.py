#!/usr/bin/env python3
"""Build the Reeisawake film from real screens, story stills, and the slogan."""
import os
import subprocess
import wave
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FILM = os.path.join(ROOT, "docs", "film")
WORK = "/tmp/ree-film"
W, H, FPS = 1280, 720, 24
FONT = "/usr/share/fonts/truetype/croscore/Arimo-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/croscore/Arimo-Regular.ttf"
if not os.path.exists(FONT):
    FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

SLOGAN = "Your laptop stays awake, so you don't have to."


def font(size, bold=True):
    return ImageFont.truetype(FONT if bold else FONT_REG, size)


def cover(path, size=(W, H)):
    im = Image.open(path).convert("RGB")
    scale = max(size[0] / im.width, size[1] / im.height)
    im = im.resize((int(im.width * scale) + 1, int(im.height * scale) + 1), Image.Resampling.LANCZOS)
    left = (im.width - size[0]) // 2
    top = (im.height - size[1]) // 2
    return im.crop((left, top, left + size[0], top + size[1]))


def caption_bar(im, text):
    overlay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    draw.rectangle((0, H - 118, W, H), fill=(18, 11, 28, 188))
    f = font(28)
    # wrap
    words = text.split()
    lines, cur = [], ""
    for word in words:
        trial = (cur + " " + word).strip()
        if draw.textlength(trial, font=f) < W - 80:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    y = H - 96
    for line in lines[:2]:
        draw.text((40, y), line, font=f, fill=(255, 250, 240, 255))
        y += 36
    return Image.alpha_composite(im.convert("RGBA"), overlay).convert("RGB")


def title_card(kicker, title, sub=None):
    im = Image.new("RGB", (W, H), (12, 8, 18))
    draw = ImageDraw.Draw(im)
    draw.text((W // 2, 230), kicker, font=font(22), fill=(255, 214, 228), anchor="mm")
    title_font = font(46 if len(title) > 28 else 64)
    draw.text((W // 2, 330), title, font=title_font, fill=(255, 255, 255), anchor="mm")
    if sub:
        draw.text((W // 2, 430), sub, font=font(26, bold=False), fill=(255, 241, 184), anchor="mm")
    return im


def product_card(shot, label):
    bg = Image.new("RGB", (W, H), (255, 241, 184))
    draw = ImageDraw.Draw(bg)
    draw.rectangle((0, 0, W, H), fill=(255, 250, 240))
    draw.ellipse((-80, -40, 420, 360), fill=(255, 220, 232))
    draw.ellipse((860, 380, 1400, 820), fill=(217, 236, 255))
    shot_im = Image.open(shot).convert("RGB")
    target_h = 520
    scale = target_h / shot_im.height
    shot_im = shot_im.resize((int(shot_im.width * scale), target_h), Image.Resampling.LANCZOS)
    x = (W - shot_im.width) // 2
    y = 36
    shadow = Image.new("RGBA", (shot_im.width + 28, shot_im.height + 28), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle((8, 10, shot_im.width + 18, shot_im.height + 20), 28, fill=(43, 33, 56, 50))
    shadow = shadow.filter(ImageFilter.GaussianBlur(8))
    bg.paste(shadow, (x - 14, y - 8), shadow)
    bg.paste(shot_im, (x, y))
    return caption_bar(bg, label)


def speak(text, path):
    subprocess.check_call(["espeak-ng", "-v", "en-gb", "-s", "142", "-p", "42", "-w", path, text])


def wav_duration(path):
    with wave.open(path, "rb") as w:
        return w.getnframes() / float(w.getframerate())


def main():
    os.makedirs(WORK, exist_ok=True)
    scenes = [
        ("title", None, "Reeisawake", SLOGAN, 4.2),
        ("photo", os.path.join(FILM, "scene-2am.jpg"), None, "Two in the morning. Someone needs a file. The laptop is asleep in the other room.", 7.4),
        ("photo", os.path.join(FILM, "scene-bus.jpg"), None, "A student on a night bus. The final file is on the laptop at home.", 5.6),
        ("photo", os.path.join(FILM, "scene-grc.jpg"), None, "A GRC analyst, mid-meeting. The auditor wants the evidence file now.", 5.6),
        ("photo", os.path.join(FILM, "scene-professor.jpg"), None, "A professor abroad. The exam paper is still on the office laptop.", 5.4),
        ("photo", os.path.join(FILM, "scene-laptop.jpg"), None, "Close the lid, and the laptop falls asleep. The phone cannot reach it.", 6.0),
        ("product", os.path.join(FILM, "mac-awake.jpg"), None, "Reeisawake keeps the real Mac awake, even with the lid closed.", 6.2),
        ("product", os.path.join(FILM, "mac-paused.jpg"), None, "Pause it, and normal sleep comes back. The screen is the real app.", 5.2),
        ("photo", os.path.join(FILM, "setup-poster.jpg"), None, "Setup takes about two minutes. Pair the phone, then close the lid.", 5.4),
        ("photo", os.path.join(FILM, "scene-cafe.jpg"), None, "A laptop that stays awake still needs a guard. Risky commands wait for you.", 6.2),
        ("portrait", os.path.join(FILM, "reema.jpg"), None, "Made by Reema A A Awad. Free, and open source.", 5.0),
        ("end", None, "Reeisawake", SLOGAN, 5.6),
    ]

    clips = []
    audio_parts = []
    t = 0.0
    vtt = ["WEBVTT", ""]
    for i, (kind, src, title, line, seconds) in enumerate(scenes):
        frame = os.path.join(WORK, f"scene{i:02d}.png")
        if kind == "title":
            im = title_card("A short film", title, line)
        elif kind == "end":
            im = title_card("Reeisawake", "Your laptop stays awake,", "so you don't have to.")
        elif kind == "product":
            im = product_card(src, line)
        elif kind == "portrait":
            bg = cover(os.path.join(FILM, "scene-laptop.jpg"))
            bg = ImageEnhance.Brightness(bg).enhance(0.45)
            face = Image.open(src).convert("RGB")
            face = face.resize((280, 280), Image.Resampling.LANCZOS)
            mask = Image.new("L", face.size, 0)
            ImageDraw.Draw(mask).ellipse((0, 0, 279, 279), fill=255)
            bg.paste(face, ((W - 280) // 2, 150), mask)
            im = caption_bar(bg, line)
        else:
            im = caption_bar(cover(src), line)
        im.save(frame, quality=95)

        voice = os.path.join(WORK, f"voice{i:02d}.wav")
        speak(line if kind not in ("title", "end") else SLOGAN, voice)
        spoken = wav_duration(voice)
        dur = max(seconds, spoken + 0.55)
        clip = os.path.join(WORK, f"clip{i:02d}.mp4")
        # gentle push-in on photographs only, so title cards stay fully readable
        vf = (
            f"[0:v]scale=1408:792,zoompan=z='min(zoom+0.00045,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={int(dur*FPS)}:s={W}x{H}:fps={FPS},format=yuv420p[v];"
            if kind in ("photo", "product", "portrait")
            else f"[0:v]scale={W}:{H},fps={FPS},format=yuv420p[v];"
        )
        subprocess.check_call([
            "ffmpeg", "-y", "-loop", "1", "-i", frame, "-i", voice,
            "-filter_complex",
            vf + f"[1:a]adelay=180|180,apad=whole_dur={dur:.2f}[a]",
            "-map", "[v]", "-map", "[a]", "-t", f"{dur:.2f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "160k",
            clip,
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        clips.append(clip)
        start, end = t, t + dur
        vtt.append(str(len(vtt) // 3 + 1))
        vtt.append(f"{fmt(start)} --> {fmt(end)}")
        vtt.append(line)
        vtt.append("")
        t = end

    concat = os.path.join(WORK, "concat.txt")
    with open(concat, "w") as f:
        for clip in clips:
            f.write(f"file '{clip}'\n")
    joined = os.path.join(WORK, "joined.mp4")
    subprocess.check_call(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat, "-c", "copy", joined],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    # original soft bed, no borrowed track
    music = os.path.join(WORK, "bed.wav")
    subprocess.check_call([
        "ffmpeg", "-y", "-f", "lavfi", "-i", f"sine=frequency=196:duration={t:.2f}",
        "-f", "lavfi", "-i", f"sine=frequency=247:duration={t:.2f}",
        "-f", "lavfi", "-i", f"sine=frequency=294:duration={t:.2f}",
        "-filter_complex", "[0][1][2]amix=inputs=3,volume=0.045,afade=t=in:d=1.2,afade=t=out:st={:.2f}:d=1.6".format(max(0, t - 1.6)),
        music,
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    out = os.path.join(FILM, "stays-awake.mp4")
    subprocess.check_call([
        "ffmpeg", "-y", "-i", joined, "-i", music,
        "-filter_complex", "[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=2[a]",
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
        "-movflags", "+faststart", out,
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    poster = title_card("A short film", "Reeisawake", SLOGAN)
    poster.save(os.path.join(FILM, "poster.jpg"), quality=90)
    with open(os.path.join(FILM, "stays-awake.vtt"), "w", encoding="utf-8") as f:
        f.write("\n".join(vtt))
    print(f"wrote {out} ({t:.1f}s)")


def fmt(seconds):
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


if __name__ == "__main__":
    main()
