"""Build the public franchise catalog from TVMaze without browser API fan-out."""
import argparse
import concurrent.futures
import datetime as dt
import json
import re
import threading
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCK = threading.Lock()
NEXT_REQUEST = 0.0
OVERRIDES = json.loads((ROOT / "streaming-overrides.json").read_text(encoding="utf-8"))


def fetch(path):
    global NEXT_REQUEST
    for attempt in range(5):
        with LOCK:
            delay = max(0, NEXT_REQUEST - time.monotonic())
            NEXT_REQUEST = max(NEXT_REQUEST, time.monotonic()) + 0.55
        time.sleep(delay)
        try:
            request = urllib.request.Request(
                "https://api.tvmaze.com" + path,
                headers={"User-Agent": "RealitySchedule/2 (public TVMaze catalog)"},
            )
            with urllib.request.urlopen(request, timeout=45) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            if error.code != 429 and error.code < 500:
                raise
        except (TimeoutError, OSError):
            if attempt == 4:
                raise
        time.sleep(2 ** attempt)
    raise RuntimeError("TVMaze request failed: " + path)


def normalize(name):
    name = name.lower().translate(str.maketrans({"ł": "l", "ø": "o", "æ": "ae", "œ": "oe", "đ": "d"}))
    name = "".join(char for char in unicodedata.normalize("NFKD", name) if not unicodedata.combining(char))
    return re.sub(r"[^\w]+", " ", name, flags=re.UNICODE).strip()


def franchise(show):
    if show.get("type") not in ("Reality", "Game Show", "Talk Show", "Documentary"):
        return None
    name = normalize(show["name"])
    patterns = {
        "Housewives": r"(real housewives|housewives of|vrais housewives|vraies housewives|dames van|damerna|donas de casa|esposas reales|felesegek luxuskivitelben)",
        "90 Day": r"(\b90 day\b|after the 90 days|90 dias|90 dagar|the family chantel|darcey (and )?stacey|spice it up with david|ask mama chantel)",
        "The Traitors": r"(traitors|traitres|verraders|forradarna|forraeder|forraederne|forraedere|verrater|zradci|arulok|traditori|traidores|zdrajcy|petolliset|izdajice|zradcovia|traitor|предатели)",
        "Summer House": r"^(summer house|winter house)( |$)",
        "Love Is Blind": r"(love is blind|casamento as cegas|askin kor|zakochani w ciemno|el amor es ciego)",
        "Love Island": r"(love island|kavkav shel ahava|ada masali)",
        "Married at First Sight": r"(married at first sight|maries au premier regard|gift ved forste blik|gift vid forsta ogonkastet|gift ved forste blikk|hochzeit auf den ersten blick|casados a primera vista|casados a primeira vista|matrimonio a prima vista|slub od pierwszego wejrzenia|haat tuntemattomana|ensitreffit alttarilla|hazassag elso latasra|blind getrouwd|casatoriti pe nevazute|mafs|одруження наосліп|свадьба вслепую|חתונה ממבט ראשון)",
    }
    spinoffs = {
        "the valley": "Housewives",
        "vanderpump rules": "Housewives",
        "vanderpump villa": "Housewives",
        "southern hospitality": "Housewives",
        "southern charm": "Housewives",
        "southern charm new orleans": "Housewives",
        "southern charm savannah": "Housewives",
        "in the city": "Summer House",
        "the real housewives ultimate girls trip": "Housewives",
        "luann sonja welcome to crappie lake": "Housewives",
        "bethenny ever after": "Housewives",
        "bethenny getting married": "Housewives",
        "kim zolciak don t be tardy": "Housewives",
        "don t be tardy": "Housewives",
        "kandi s wedding": "Housewives",
        "kandi s ski trip": "Housewives",
        "kandi the gang": "Housewives",
        "porsha s family matters": "Housewives",
        "the valley persian style": "Housewives",
    }
    if name in spinoffs:
        return spinoffs[name]
    return next((key for key, pattern in patterns.items() if re.search(pattern, name)), None)


def streaming_rule(show):
    network = show.get("network") or {}
    web = show.get("webChannel") or {}
    country = (network.get("country") or web.get("country") or {}).get("code")
    name = (web.get("name") or network.get("name") or "").lower()
    # Never assign a US release date to an overseas broadcast or library acquisition.
    if "netflix" in name:
        return dict(provider="Netflix", market="Global", delayDays=0, source="https://www.netflix.com/")
    if "peacock" in name:
        return dict(provider="Peacock", market="US", delayDays=0, source="https://www.peacocktv.com/")
    if country == "US" and name in ("bravo", "nbc", "usa network"):
        return dict(provider="Peacock", market="US", delayDays=1,
                    source="https://www.peacocktv.com/blog/stream-bravo-shows-on-peacock")
    if country == "US" and network.get("name", "").lower() == "tlc":
        return dict(provider="HBO Max / discovery+", market="US", delayDays=1,
                    estimated=True, source="https://www.hbomax.com/shows/90-day-fiance")
    if country == "AU" and name in ("nine network", "channel 9", "9now"):
        return dict(provider="9Now", market="AU", delayDays=0,
                    source="https://www.9now.com.au/married-at-first-sight")
    if web and not network:
        return dict(provider=web["name"], market=country or "International", delayDays=0, source=show["url"])
    # Foreign network broadcasts are not proof of streaming availability.
    return dict(provider=None, market=country or "Unknown", delayDays=None, source=show["url"])


def build_entry(show):
    episodes = fetch(f'/shows/{show["id"]}/episodes?specials=1')
    if episodes is None:
        raise RuntimeError(f'No episode response for {show["name"]}')
    rule = streaming_rule(show)
    entry = {
        "id": show["id"], "name": show["name"], "franchise": franchise(show),
        "country": ((show.get("network") or show.get("webChannel") or {}).get("country") or {}).get("code"),
        "language": show.get("language"), "status": show.get("status"), "url": show["url"],
        "streaming": rule,
        "episodes": [
            {"id": ep["id"], "season": ep["season"], "number": ep.get("number"),
             "name": ep["name"], "airdate": ep.get("airdate"), "airstamp": ep.get("airstamp")}
            for ep in episodes if ep.get("airdate")
        ],
    }
    apply_override(entry)
    return entry


def apply_override(entry):
    override = next((item for item in OVERRIDES["shows"]
                     if item["name"] == entry["name"] and item["country"] == entry["country"]), None)
    if not override:
        return
    entry["streaming"] = dict(provider=override["provider"], market=override["market"],
                             delayDays=None, source=override.get("source", OVERRIDES["source"]))
    for season, date in override["seasonReleases"].items():
        episodes = [ep for ep in entry["episodes"] if str(ep["season"]) == season]
        for episode in episodes:
            episode["streamingDate"] = date
        if not episodes:
            entry["episodes"].append({
                "id": f'{entry["id"]}-season-{season}-streaming', "season": int(season),
                "number": None, "name": "Full-season streaming release", "streamingDate": date,
            })


def discover(cache):
    cache.mkdir(parents=True, exist_ok=True)
    matches = []
    page = 0
    while True:
        pages = list(range(page, page + 6))

        def get_page(number):
            path = cache / f"page-{number}.json"
            if path.exists() and time.time() - path.stat().st_mtime < 86400:
                return json.loads(path.read_text(encoding="utf-8"))
            result = fetch(f"/shows?page={number}")
            if result is not None:
                path.write_text(json.dumps(result), encoding="utf-8")
            return result

        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(get_page, pages))
        for result in results:
            if result is None:
                break
            matches.extend(show for show in result if franchise(show))
        if any(result is None for result in results):
            break
        page += 6
        if page % 60 == 0:
            print(f"Scanned {page} index pages; {len(matches)} franchise shows", flush=True)
    return matches


def refresh(cache, discover_new=False, reuse_recent=False):
    target = ROOT / "catalog.json"
    existing = {}
    if reuse_recent and target.exists():
        snapshot = json.loads(target.read_text(encoding="utf-8"))
        age = dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(snapshot["updatedAt"])
        if age < dt.timedelta(hours=1):
            existing = {entry["id"]: entry for entry in snapshot["shows"]}
    if discover_new or not target.exists():
        matches = discover(cache)
    else:
        previous = json.loads(target.read_text(encoding="utf-8"))
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            matches = list(pool.map(lambda entry: fetch(f'/shows/{entry["id"]}'), previous["shows"]))
        if any(show is None for show in matches):
            raise RuntimeError("A catalog show could not be refreshed; preserving the previous snapshot")
    def build(show):
        entry = existing.get(show["id"])
        if entry is None:
            return build_entry(show)
        entry["franchise"] = franchise(show)
        entry["streaming"] = streaming_rule(show)
        apply_override(entry)
        return entry

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        entries = list(pool.map(build, matches))
    if not entries:
        raise RuntimeError("Refusing to replace the catalog with an empty result")
    payload = {
        "updatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "discoveredAt": dt.datetime.now(dt.timezone.utc).isoformat() if discover_new or not target.exists()
        else previous.get("discoveredAt", previous["updatedAt"]),
        "source": "https://www.tvmaze.com", "shows": sorted(entries, key=lambda s: (s["name"], s["id"])),
    }
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(target)
    print(f"Saved {len(entries)} franchise shows to {target}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--discover", action="store_true", help="Discover new franchise editions from the full show index")
    parser.add_argument("--reuse-recent", action="store_true", help="Reuse episode snapshots less than one hour old")
    args = parser.parse_args()
    refresh(args.cache, args.discover, args.reuse_recent)
