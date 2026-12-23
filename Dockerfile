FROM node:24-slim
WORKDIR /app
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node public ./public
RUN mkdir -p /app/data && chown node:node /app/data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/app/data/app.sqlite
USER node
EXPOSE 3000
CMD ["node", "server.js"]
