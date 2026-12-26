FROM node:24-bookworm-slim
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-fund --no-audit
COPY --chown=node:node . .
ARG API_ORIGIN
ENV API_ORIGIN=$API_ORIGIN
RUN npm run build && chown -R node:node .next
USER node
EXPOSE 3000
CMD ["npm","run","start","--","--hostname","0.0.0.0","--port","3000"]
