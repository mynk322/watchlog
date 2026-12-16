import csv
from hashlib import sha256
from io import TextIOWrapper
import json
from pathlib import Path
import sys
from zipfile import ZipFile


def rows(archive, name):
    with archive.open(f"ml-latest-small/{name}.csv") as file:
        yield from csv.DictReader(TextIOWrapper(file, encoding="utf-8"))


archive_path = Path(sys.argv[1])
if sha256(archive_path.read_bytes()).hexdigest() != "696d65a3dfceac7c45750ad32df2c259311949efec81f0f144fdfb91ebc9e436":
    sys.exit("MovieLens archive differs from the pinned ml-latest-small snapshot")

with ZipFile(archive_path) as archive:
    links = {
        row["movieId"]: int(row["tmdbId"])
        for row in rows(archive, "links")
        if row["tmdbId"] and int(row["tmdbId"]) > 0
    }
    movies = {}
    for row in rows(archive, "movies"):
        if row["movieId"] not in links:
            continue
        tmdb_id = links[row["movieId"]]
        title = row["title"]
        year = title[-5:-1] if title.endswith(")") and title[-6:-5] == "(" else ""
        genres = {"Sci-Fi": "Science Fiction", "Children": "Family"}
        movies.setdefault(tmdb_id, {
            "tmdbId": tmdb_id,
            "title": title[:-7] if year.isdecimal() else title,
            "releaseYear": int(year) if year.isdecimal() else None,
            "genres": [genres.get(genre, genre) for genre in row["genres"].split("|")
                       if genre != "(no genres listed)"],
        })
    tags = {}
    for row in rows(archive, "tags"):
        tmdb_id = links.get(row["movieId"])
        tag = row["tag"].strip().lower()
        if tmdb_id in movies and tag:
            tags.setdefault(tmdb_id, []).append([tag, int(row["timestamp"]), row["userId"]])
    users = {}
    for row in rows(archive, "ratings"):
        if row["movieId"] not in links:
            continue
        tmdb_id = links[row["movieId"]]
        timestamp = int(row["timestamp"])
        ratings = users.setdefault(int(row["userId"]), {})
        if tmdb_id not in ratings or timestamp > ratings[tmdb_id][1]:
            ratings[tmdb_id] = [float(row["rating"]), timestamp]

json.dump({"movies": list(movies.values()), "users": users, "tags": tags}, sys.stdout, separators=(",", ":"))
