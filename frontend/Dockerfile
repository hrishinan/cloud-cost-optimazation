FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# NEXT_PUBLIC_* values are inlined into the browser bundle by `next build`, so the API URL must be
# available here at build time (docker-compose passes it as a build arg). The default is only a
# fallback for a plain `docker build`; it matches the default backend host port.
ARG NEXT_PUBLIC_API_URL=http://localhost:8417
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN npm run build

# The container always listens on 3000; the host port is chosen in docker-compose.yml.
# `npm start` is not used because the package.json start script pins the non-Docker dev port.
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]
