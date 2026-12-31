# syntax=docker/dockerfile:1
# The portal's server. Build from admin-portal/:
#   docker build -f apps/media-api/Dockerfile -t qms-media-api .
# Config is read at start from environment variables (see the README, "media-api").

FROM node:24-alpine AS build
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contract/package.json packages/contract/
COPY apps/media-api/package.json apps/media-api/
RUN pnpm install --frozen-lockfile --filter @qms/media-api...
COPY packages/contract packages/contract
COPY apps/media-api apps/media-api
RUN pnpm --filter @qms/media-api build
# Production dependencies only; the contract is bundled into dist/main.mjs.
RUN pnpm --filter @qms/media-api --prod deploy --legacy /out

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /workspace/apps/media-api/dist ./dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT:-8080}/healthz || exit 1
CMD ["node", "dist/main.mjs"]
