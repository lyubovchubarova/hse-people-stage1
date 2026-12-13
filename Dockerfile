FROM node:24-bookworm-slim AS build
WORKDIR /build/apps/portal
COPY apps/portal/package.json apps/portal/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY apps/portal/app ./app
COPY apps/portal/web ./web
COPY apps/portal/tsconfig.json apps/portal/vite.config.ts ./
RUN npm run typecheck && npm run build

FROM python:3.12-slim-bookworm AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local/bin/node /usr/local/bin/node
RUN groupadd --gid 10001 people && useradd --uid 10001 --gid people --no-create-home people
ENV NODE_ENV=production PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PEOPLE_HOST=0.0.0.0 PEOPLE_PORT=8790 PEOPLE_DATA_DIR=/data PEOPLE_STATIC_DIR=/app/apps/portal/dist
WORKDIR /app
COPY apps/portal/server ./apps/portal/server
COPY apps/portal/runtime ./apps/portal/runtime
COPY apps/portal/drizzle ./apps/portal/drizzle
COPY apps/portal/package.json ./apps/portal/package.json
COPY --from=build /build/apps/portal/dist ./apps/portal/dist
COPY prototype ./prototype
RUN mkdir -p /data && chown people:people /data
USER people
EXPOSE 8790
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8790/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","apps/portal/runtime/main.mjs","start"]
