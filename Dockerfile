# syntax=docker/dockerfile:1
# 서버 하나가 게임 서버(Socket.IO) + 웹 화면(client/dist)을 함께 서빙한다.

# ---------- 1. 빌드 ----------
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci

COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY client client

# 웹을 다른 도메인에서 서빙하거나 초대 링크 주소를 고정하고 싶을 때만 지정
ARG VITE_SERVER_URL=
ARG VITE_PUBLIC_URL=
RUN npm run typecheck && npm run build

# ---------- 2. 실행 ----------
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    TRUST_PROXY=1 \
    DB_PATH=/data/brain.db

# DB 파일 위치. 호스팅에서 여기에 영구 디스크(볼륨)를 붙여야 재배포해도 계정/전적이 남는다
RUN mkdir -p /data && chown node:node /data

COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev && npm cache clean --force

COPY shared/src shared/src
COPY server/src server/src
COPY --from=build /app/client/dist client/dist

USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" > /dev/null || exit 1

# tsx 로 TypeScript 를 바로 실행 (빌드 단계 없이 단순하게)
CMD ["node", "--import", "tsx", "server/src/index.ts"]
