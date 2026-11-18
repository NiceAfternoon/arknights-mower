"""Read public-recruitment refresh counters from the current game frame."""

import re
from time import time

from arknights_mower.utils import rapidocr
from arknights_mower.utils.csleep import MowerExit
from arknights_mower.utils.image import cropimg
from arknights_mower.utils.log import logger

REGIONS = {
    "office": {
        "available": ((685, 935), (751, 969)),
        "remaining": ((232, 977), (380, 1018)),
        "progress": ((676, 976), (754, 1018)),
    },
    "recruit": {
        "available": ((1387, 111), (1440, 140)),
        "remaining": ((1650, 106), (1789, 146)),
    },
}


def _text(frame, region):
    result, _ = rapidocr.engine(
        cropimg(frame, region), use_det=False, use_cls=False, use_rec=True
    )
    if not result or len(result) != 1:
        return None
    text, score = result[0]
    if not isinstance(text, str) or score < 0.9:
        return None
    return re.sub(r"\s+", "", text).translate(str.maketrans("／：％", "/:%"))


def _read(solver, source):
    """Read one frame without changing its page or repeating recognition."""
    frame = solver.recog.img
    if getattr(frame, "shape", None) != (1080, 1920, 3) or rapidocr.engine is None:
        return None
    observed_at = time()
    regions = REGIONS[source]
    try:
        counter = _text(frame, regions["available"])
        if counter is None or not re.fullmatch(r"[0-3]/3", counter):
            return None
        available = int(counter[0])
        remaining, progress = None, None
        if available < 3:
            countdown = _text(frame, regions["remaining"])
            if countdown and re.fullmatch(r"\d{2}:[0-5]\d:[0-5]\d", countdown):
                hours, minutes, seconds = map(int, countdown.split(":"))
                remaining = hours * 3600 + minutes * 60 + seconds
            if "progress" in regions:
                percentage = _text(frame, regions["progress"])
                if percentage and re.fullmatch(r"(?:100|[0-9]{1,2})%", percentage):
                    progress = int(percentage[:-1])
        return {
            "source": source,
            "observed_at": observed_at,
            "available": available,
            "remaining_seconds": remaining,
            "progress_percent": progress,
        }
    except MowerExit:
        raise
    except Exception as exc:
        logger.debug("公招刷新信息本次读取失败：%s", type(exc).__name__)
        return None


def read_office_refresh(solver):
    """Read the office panel, including when its resident details are open."""
    return _read(solver, "office")


def read_recruit_refresh(solver):
    """Read the shared refresh counter at the top of the recruitment main page."""
    return _read(solver, "recruit")
