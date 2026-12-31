# PostgreSQL 18 with PostGIS, the same major as CI. Built on the official
# multi-arch image so it runs natively on Apple silicon: the published
# postgis/postgis:18 images are amd64-only.
FROM postgres:18
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-18-postgis-3 postgresql-18-postgis-3-scripts \
    && rm -rf /var/lib/apt/lists/*
