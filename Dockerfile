
FROM node:24-bookworm

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --include=dev

COPY . .

ENV NEXDESK_LOCAL_WEB_OUTPUT=/app/.docker-web

RUN npm run build

RUN mkdir -p /app/.runtime \
    && chown node:node /app/.runtime

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

USER node

CMD ["node", "scripts/start-docker.mjs"]
