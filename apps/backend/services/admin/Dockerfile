FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY --chown=node:node tsconfig.json server.ts ./
COPY --chown=node:node src ./src

USER node
ENV NODE_ENV=production
ENV PORT=3005

EXPOSE 3005

CMD ["npm", "start"]
