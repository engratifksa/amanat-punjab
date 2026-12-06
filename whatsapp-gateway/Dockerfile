FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY index.mjs ./
EXPOSE 3100
ENV PORT=3100
ENV AUTH_DIR=/app/auth_info
CMD ["node", "index.mjs"]
