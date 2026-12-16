import csv
from hashlib import sha256
from io import TextIOWrapper
from itertools import groupby
import json
from pathlib import Path
import sys
from zipfile import ZipFile


def rows(archive, name):
    with archive.open(f"ml-32m/{name}.csv") as file:
        yield from csv.reader(TextIOWrapper(file, encoding="utf-8"))


path = Path(sys.argv[1])
with path.open("rb") as file:
    digest = sha256()
    for chunk in iter(lambda: file.read(1024 * 1024), b""):
        digest.update(chunk)
if digest.hexdigest() != "e4a68655d7386b8f95f2f2424b2ff975dfdd15ffd59e0d864a14dca43e99d6ee":
    sys.exit("Unexpected MovieLens 32M archive")

with Path("eval/.data/movielens.json").open() as file:
    small = json.load(file)
catalog = {movie["tmdbId"] for movie in small["movies"]}
fingerprints = {
    (int(movie), rating, timestamp)
    for ratings in small["users"].values()
    for movie, (rating, timestamp) in ratings.items()
}

with ZipFile(path) as archive:
    links = {movie: int(tmdb) for movie, _, tmdb in rows(archive, "links")
             if tmdb.isdecimal() and int(tmdb) in catalog}
    ratings = rows(archive, "ratings")
    next(ratings)
    for user, rows_for_user in groupby(ratings, key=lambda row: row[0]):
        matched = {}
        total = mapped = 0
        overlaps = False
        for _, movie, rating, timestamp in rows_for_user:
            total += 1
            tmdb = links.get(movie)
            if tmdb is None:
                continue
            mapped += 1
            value = (float(rating), int(timestamp))
            overlaps |= (tmdb, *value) in fingerprints
            if tmdb not in matched or matched[tmdb][1] < value[1]:
                matched[tmdb] = value
        if not overlaps and mapped * 2 > total and sum(rating >= 4 for rating, _ in matched.values()) >= 12:
            print(json.dumps([user, matched], separators=(",", ":")))
