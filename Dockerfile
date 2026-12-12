FROM node:24-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY catalog.js orders.js frontend.js ./

USER node

EXPOSE 8000 8001 8002

CMD ["node", "catalog.js"]
