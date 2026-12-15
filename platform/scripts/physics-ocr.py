"""Optional, local-only OCR worker. A single normalized image arrives on stdin."""
import re
import sys

import cv2
import numpy as np
from rapidocr_onnxruntime import RapidOCR


def friction_fraction(reader, image, box, text, missing_gravity):
    """Read above/below the fraction bar when the OCR split a stacked coefficient."""
    marker = re.search(r"摩擦(?:因数|系数)(?:为)?[μu]\s*=", text)
    if not marker or "/" in text[marker.end():].split("，")[0]:
        return text
    left, top, width, height = cv2.boundingRect(np.asarray(box, dtype=np.int32))
    mid = top + height // 2
    near = left + round(width * marker.end() / len(text))
    x0 = max(0, near - 3 * height)
    y0 = max(0, mid - height)
    band = image[y0:mid + height, x0:near + 5 * height]
    grey = cv2.cvtColor(band, cv2.COLOR_BGR2GRAY)
    _, _, components, _ = cv2.connectedComponentsWithStats((grey < 165).astype(np.uint8))
    bars = [(x+x0, y+y0, w, h) for x, y, w, h, _ in components[1:]
            if .7 * height < w < 3 * height and h < .22 * height
            and abs(y+y0+h/2-mid) < .28 * height]
    if len(bars) != 1:
        return text
    x, y, w, h = bars[0]
    extent = round(.95 * height)

    def read(crop):
        result, _ = reader(crop, use_det=False, use_cls=False)
        return result[0][0].strip() if result and result[0][1] >= .85 else ""

    above = read(image[max(0, y-extent):y, x:x+w])
    below = read(image[y+h:y+h+extent, x:x+w])
    if not re.fullmatch(r"√?\d{1,3}", above) or not re.fullmatch(r"[1-9]\d{0,2}", below):
        return text
    rest = re.sub(r"^[√\d.]*", "", text[marker.end():])
    # A tall fraction can prevent detection of the remainder of the line.
    # Recover a printed gravity value only if no other line contains it.
    if missing_gravity and x + w + 3 * height < image.shape[1]:
        right = image[top:top+height, x+w+1:]
        columns = np.where(np.any(right[:, :, 0] < 165, axis=0))[0]
        if len(columns) > height:
            suffix = read(right[:, :columns[-1]+3])
            if re.search(r"g\s*[取=]\s*\d", suffix):
                rest = suffix
    return text[:marker.end()] + above + "/" + below + "，" + rest.lstrip("，,")


def belt_ends(image, rows, text):
    """Match a diagram label to a pair of equal rollers and both belt runs."""
    if not re.search(r"传送带|皮带", text) or not re.search(r"[从自][AB]端", text):
        return ""
    labels = [(np.mean(box, axis=0), label.strip()) for box, label in rows
              if label.strip() in ("A", "B")]
    if not labels:
        return ""
    ink = cv2.inRange(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), 0, 175)
    outlines, _ = cv2.findContours(ink, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    circles = []
    for c in outlines:
        x, y, w, h = cv2.boundingRect(c)
        if w < 12 or abs(w-h) > w*.15:
            continue
        length, area = cv2.arcLength(c, True), cv2.contourArea(c)
        if area > .63*w*h and 4*np.pi*area > .75*length**2:
            circles.append((np.array([x+w/2, y+h/2]), (w+h)/4))
    if len(circles) > 64:
        return ""
    bold = cv2.dilate(ink, np.ones((5, 5), np.uint8))
    observations = set()
    for left, r in circles:
        for right, radius in circles:
            dx, dy = right-left
            span = np.hypot(dx, dy)
            if dx < 5*r or abs(radius-r) > .15*r or span < 80:
                continue
            normal = np.array([-dy, dx])*r/span
            mid = np.linspace(left, right, 60)[6:-6]
            def run(offset):
                pts = np.rint(mid+offset).astype(int)
                if np.any(pts < 0) or np.any(pts >= bold.shape[::-1]):
                    return False
                return np.mean(bold[pts[:, 1], pts[:, 0]] > 0) > .75
            if not (run(normal) and run(-normal)):
                continue
            for point, label in labels:
                distances = [np.linalg.norm(point-v) for v in (left, right)]
                if min(distances) > 3.3*r:
                    continue
                order = "AB" if (distances[0] < distances[1]) == (label == "A") else "BA"
                tilt = "水平" if abs(dy) < r else "右高" if dy < 0 else "左高"
                observations.add(f"图示带轮从左到右为{order}，{tilt}。")
    return observations.pop() if len(observations) == 1 else ""


def restitution_fraction(reader, image, box, text):
    """Recover a missing single-digit numerator and denominator independently."""
    match = re.search(r"coefficient\s*of\s*restitution\s*is\s*(?=[,，])", text, re.I)
    if not match:
        return text
    x, y, w, h = cv2.boundingRect(np.asarray(box, np.int32))
    line = image[y:y+h, x:x+w]
    ink = cv2.inRange(cv2.cvtColor(line, cv2.COLOR_BGR2GRAY), 0, 175)
    _, _, cc, _ = cv2.connectedComponentsWithStats(ink)
    target = w*match.end()/len(text)
    bars = [(a,b,c,d) for a,b,c,d,_ in cc[1:]
            if .2*h < c < h and d < h*.13 and abs(a-target) < 3*h and .25*h < b < .75*h]
    if len(bars) != 1:
        return text
    a,b,c,d = bars[0]
    def digit(above):
        chars = [(u,v,i,j) for u,v,i,j,_ in cc[1:]
                 if a <= u+i/2 <= a+c and .16*h < j < .48*h
                 and (v+j <= b if above else v >= b+d)]
        if len(chars) != 1:
            return None
        u,v,i,j = chars[0]
        crop = cv2.copyMakeBorder(line[v:v+j, u:u+i], 2, 2, 2, 2,
                                  cv2.BORDER_CONSTANT, value=(255,255,255))
        result, _ = reader(crop, use_det=False, use_cls=False)
        if result and result[0][1] > .95 and re.fullmatch("[0-9]", result[0][0]):
            return int(result[0][0])
    top, bottom = digit(True), digit(False)
    if top is None or not bottom or top > bottom:
        return text
    return text[:match.end()] + f"{top}/{bottom}" + text[match.end():]


def main():
    data = sys.stdin.buffer.read(8_000_001)
    if not data or len(data) > 8_000_000:
        return
    cv2.setNumThreads(1)
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    reader = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
    lines, _ = reader(image, use_cls=False)
    rows = [(box, line) for box, line, confidence in lines or [] if confidence >= .8]
    missing_gravity = not any(re.search(r"g\s*[取=]\s*\d", line) for _, line in rows)
    rows = [(box, restitution_fraction(reader, image, box, line)) for box, line in rows]
    text = "\n".join(friction_fraction(reader, image, box, line, missing_gravity)
                     for box, line in rows)
    direction = belt_ends(image, rows, text)
    if direction:
        text = direction+"\n"+text
    sys.stdout.buffer.write(text[:10000].encode("utf-8"))


if __name__ == "__main__":
    main()
