FROM node:24-bookworm-slim

WORKDIR /app/backend

RUN apt-get update && \
    apt-get install -y clamav clamav-freshclam && \
    rm -rf /var/lib/apt/lists/*

COPY backend/package.json backend/package-lock.json ./

RUN npm ci --omit=dev

COPY backend/ /app/backend/
COPY public/ /app/public/

EXPOSE 5000

ENV NODE_ENV=production

CMD ["npm", "start"]
