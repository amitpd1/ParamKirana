# syntax=docker/dockerfile:1.7
FROM node:22-bookworm-slim AS base

ENV PNPM_HOME="/pnpm"
ENV COREPACK_HOME="/pnpm/corepack"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV PATH="$PNPM_HOME:$PATH"

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl curl \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p "$COREPACK_HOME" \
  && corepack enable \
  && corepack prepare pnpm@9.15.4 --activate \
  && chmod -R a+rX /pnpm

WORKDIR /app

FROM base AS builder

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/db/package.json packages/db/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

RUN pnpm install --frozen-lockfile

COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/api apps/api

RUN pnpm --filter @paramkirana/shared build \
  && pnpm --filter @paramkirana/db build \
  && pnpm --filter @paramkirana/api build

# Dedicated migrator target (runs prisma migrate deploy + db:bootstrap on deploy)
FROM builder AS migrator

ENV NODE_ENV=production
ENV CHECKPOINT_DISABLE=1
USER node
CMD ["sh", "-c", "pnpm --filter @paramkirana/db db:migrate && pnpm --filter @paramkirana/db db:bootstrap"]

# Prune dev dependencies while preserving the generated Prisma client in pnpm's store
FROM builder AS pruned
RUN set -eu; \
  PRISMA_GEN_SRC="$(find /app/node_modules/.pnpm -maxdepth 3 -type d -name '.prisma' | head -n 1)"; \
  test -n "$PRISMA_GEN_SRC"; \
  cp -a "$PRISMA_GEN_SRC" /tmp/generated-prisma; \
  pnpm prune --prod; \
  PRISMA_CLIENT_DIR="$(find /app/node_modules/.pnpm -maxdepth 3 -type d -path '*/@prisma+client*/node_modules' | head -n 1)"; \
  test -n "$PRISMA_CLIENT_DIR"; \
  rm -rf "$PRISMA_CLIENT_DIR/.prisma"; \
  cp -a /tmp/generated-prisma "$PRISMA_CLIENT_DIR/.prisma"; \
  rm -rf /tmp/generated-prisma

# Lean production/staging runtime image
FROM base AS runner

ENV NODE_ENV=production
ENV PORT=4000
ENV STORAGE_DIR=/srv/uploads

COPY --from=pruned --chown=node:node /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=pruned --chown=node:node /app/node_modules ./node_modules
COPY --from=pruned --chown=node:node /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=pruned --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=pruned --chown=node:node /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=pruned --chown=node:node /app/packages/db/package.json ./packages/db/package.json
COPY --from=pruned --chown=node:node /app/packages/db/dist ./packages/db/dist
COPY --from=pruned --chown=node:node /app/packages/db/prisma ./packages/db/prisma
COPY --from=pruned --chown=node:node /app/packages/db/node_modules ./packages/db/node_modules
COPY --from=pruned --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=pruned --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=pruned --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules

RUN mkdir -p /srv/uploads && chown -R node:node /srv/uploads

USER node

# Build-time sanity check that CJS runtime modules, zod, and generated PrismaClient all initialize
RUN cd /app/apps/api \
  && node -e "const db = require('@paramkirana/db'); const shared = require('@paramkirana/shared'); new db.PrismaClient({ datasources: { db: { url: 'postgresql://u:p@localhost:5432/d' } } }); if (typeof shared.maskPhone !== 'function') throw new Error('shared failed'); console.log('Runtime modules verified');"

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:4000/health | grep -q '"status":"ok"' || exit 1

CMD ["node", "apps/api/dist/main.js"]
