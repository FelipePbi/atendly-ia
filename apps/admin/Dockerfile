# Contexto de build: raiz do repositório (precisa de packages/ e do visual do app).
#   docker build -f apps/admin/Dockerfile .
FROM node:24.13.0-bookworm-slim AS build

WORKDIR /repo
COPY packages ./packages
COPY apps/admin/package.json apps/admin/package-lock.json apps/admin/.npmrc ./apps/admin/

WORKDIR /repo/apps/admin
RUN npm ci --no-audit --no-fund

COPY apps/admin ./
# Marca, fontes, ícones e folha de estilo são os do app, sem cópia.
COPY apps/frontend/public ../frontend/public
COPY apps/frontend/src/shared/styles ../frontend/src/shared/styles

ARG NEXT_PUBLIC_BFF_URL
ARG BFF_BASE_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN test -n "$NEXT_PUBLIC_BFF_URL" || (echo "NEXT_PUBLIC_BFF_URL build arg is required" && exit 1)
RUN npm run build

FROM node:24.13.0-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3004

COPY --from=build /repo/apps/admin/package.json ./package.json
COPY --from=build /repo/apps/admin/node_modules ./node_modules
COPY --from=build /repo/apps/admin/.next ./.next
COPY --from=build /repo/apps/admin/public ./public
COPY --from=build /repo/apps/admin/next.config.ts ./next.config.ts

USER node
EXPOSE 3004

CMD ["npm", "start"]
