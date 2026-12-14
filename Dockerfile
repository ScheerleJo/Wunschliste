# syntax=docker/dockerfile:1.10
# Ein Container für API + Web-App (die API liefert die gebaute Web-App aus).
FROM node:22-alpine AS base
# pnpm einmal beim Bauen holen (an einem für alle lesbaren Ort), damit auch der Benutzer "node" und
# `docker compose exec app pnpm …` es ohne Download beim Start nutzen können
ENV COREPACK_HOME=/usr/local/share/corepack
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate && chmod -R a+rX "$COREPACK_HOME"
WORKDIR /app
# Leer, damit pnpm die .npmrc ohne Warnung liest; beim Installieren setzt das Build-Secret den echten Token
ENV FONTAWESOME_PACKAGE_TOKEN=""

FROM base AS build
COPY . .
# Font Awesome Pro: Token nur als Build-Secret, landet weder im Image noch in dessen Verlauf
RUN --mount=type=secret,id=fontawesome_token,env=FONTAWESOME_PACKAGE_TOKEN pnpm install --frozen-lockfile
RUN pnpm build

# Laufzeit: nur die API mit ihren Produktions-Abhängigkeiten und die fertig gebaute Web-App
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    UPLOAD_DIR=/data/uploads
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --prod --frozen-lockfile --filter "@wunschliste/api..."
COPY apps/api apps/api
COPY packages/shared packages/shared
COPY --from=build /app/apps/web/dist apps/web/dist
COPY docker/start.mjs docker/start.mjs
RUN mkdir -p /data/uploads && chown node:node /data/uploads
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
# Startet als root, übergibt den Upload-Ordner an "node" und läuft dann als "node" weiter (siehe docker/start.mjs)
CMD ["node", "docker/start.mjs", "apps/api/src/index.ts"]
