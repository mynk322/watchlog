import csv
from hashlib import sha256
from io import TextIOWrapper
from itertools import groupby
import json
from pathlib import Path
import sys
from zipfile import ZipFile


GENRES = ("Horror", "Romance", "Thriller", "Science Fiction", "Comedy", "Drama")
CUTOFF = 1483228800  # 2017-01-01 UTC
SEED = "watchlog-genre-v1"
TARGET = {"tune": 150, "test": 300}
EXPECTED = "e4a68655d7386b8f95f2f2424b2ff975dfdd15ffd59e0d864a14dca43e99d6ee"


def rows(archive, name):
    with archive.open(f"ml-32m/{name}.csv") as file:
        yield from csv.DictReader(TextIOWrapper(file, encoding="utf-8"))


def bucket(user):
    return int.from_bytes(sha256(f"{SEED}:split:{user}".encode()).digest()[:4], "big") % 32


def select(ratings, movies):
    likes = sorted((timestamp, tmdb) for tmdb, (rating, timestamp) in ratings.items() if rating >= 4)
    if len(likes) < 12:
        return
    boundary = likes[-((len(likes) + 2) // 4)][0]
    if boundary < CUTOFF:
        return
    history = sorted((tmdb, rating, timestamp) for tmdb, (rating, timestamp) in ratings.items()
                     if timestamp < boundary)
    pre_likes = [tmdb for tmdb, rating, _ in history if rating >= 4]
    held_out = [tmdb for timestamp, tmdb in likes if timestamp >= boundary]
    if len(pre_likes) < 9 or len(held_out) < 3:
        return
    genres = []
    for genre in GENRES:
        count = sum(genre in movies[tmdb][2] for tmdb in pre_likes)
        if count >= 5 and count * 10 >= 3 * len(pre_likes):
            genres.append(genre)
    if genres:
        return history, held_out, genres


def prepare(path, output):
    with path.open("rb") as file:
        if sha256_file(file) != EXPECTED:
            sys.exit("Unexpected MovieLens 32M archive")
    with ZipFile(path) as archive:
        links = {r["movieId"]: int(r["tmdbId"]) for r in rows(archive, "links")
                 if r["tmdbId"].isdecimal() and int(r["tmdbId"]) > 0}
        movies = {}
        for row in rows(archive, "movies"):
            tmdb = links.get(row["movieId"])
            if tmdb is None:
                continue
            title = row["title"]
            year = title[-5:-1] if title.endswith(")") and title[-6:-5] == "(" else ""
            names = {"Sci-Fi": "Science Fiction", "Children": "Family"}
            genres = [names.get(genre, genre) for genre in row["genres"].split("|")
                      if genre != "(no genres listed)"]
            movies.setdefault(tmdb, [title[:-7] if year.isdecimal() else title,
                                     int(year) if year.isdecimal() else None, genres])
        peers = []
        stats = {}
        pools = {split: {genre: [] for genre in GENRES} for split in TARGET}
        accounts = {}
        for user, ratings in groupby(rows(archive, "ratings"), key=lambda r: r["userId"]):
            partition = bucket(user)
            matched = {}
            for row in ratings:
                tmdb = links.get(row["movieId"])
                timestamp = int(row["timestamp"])
                if tmdb not in movies or (partition == 0 and timestamp >= CUTOFF):
                    continue
                if tmdb not in matched or matched[tmdb][1] < timestamp:
                    matched[tmdb] = (float(row["rating"]), timestamp)
            if partition == 0:
                liked = []
                for tmdb, (rating, timestamp) in matched.items():
                    stat = stats.setdefault(tmdb, [0, 0, 0, 0])  # ratings, sum, likes, weekly likes
                    stat[0] += 1
                    stat[1] += rating
                    if rating >= 4:
                        liked.append(tmdb)
                        stat[2] += 1
                        stat[3] += int(timestamp >= CUTOFF - 7 * 86400)
                if liked:
                    peers.append(liked)
                continue
            selected = select(matched, movies)
            if selected is None:
                continue
            split = "tune" if partition < 16 else "test"
            history, held_out, genres = selected
            order = sha256(f"{SEED}:selection:{user}".encode()).hexdigest()
            accounts[user] = [history, held_out]
            for genre in genres:
                pools[split][genre].append((order, user))

        def write(name, value):
            target = output / f"genre-v1-{name}.json"
            staging = target.with_suffix(".part")
            with staging.open("w") as file:
                json.dump(value, file, separators=(",", ":"), sort_keys=True)
            staging.replace(target)

        tags = {}
        for row in rows(archive, "tags"):
            tmdb = links.get(row["movieId"])
            tag = row["tag"].strip().lower()
            if tmdb in stats and tag and int(row["timestamp"]) < CUTOFF and bucket(row["userId"]) == 0:
                tags.setdefault(tmdb, set()).add(tag)
        write("peers", {"movies": movies, "stats": stats, "peers": peers,
                        "keywords": {tmdb: sorted(words) for tmdb, words in tags.items()}})
        for split, groups in pools.items():
            if min(map(len, groups.values())) < TARGET[split]:
                sys.exit(f"Undersized {split} cohorts: { {genre: len(pool) for genre, pool in groups.items()} }")
            cohorts = {genre: [user for _, user in sorted(pool)[:TARGET[split]]] for genre, pool in groups.items()}
            chosen = {user for group in cohorts.values() for user in group}
            write(split, {"cohorts": cohorts, "accounts": {user: accounts[user] for user in chosen}})
            print(f"{split}: {len(chosen)} unique accounts; {TARGET[split]}/cohort; eligible "
                  f"{ {genre: len(pool) for genre, pool in groups.items()} }")


def sha256_file(file):
    digest = sha256()
    for chunk in iter(lambda: file.read(1024 * 1024), b""):
        digest.update(chunk)
    return digest.hexdigest()


if __name__ == "__main__":
    prepare(Path(sys.argv[1]), Path(sys.argv[2]))
