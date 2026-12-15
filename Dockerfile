# Yingcan: one-time Places API host for in-app reviews (key stays in the container env).
#   docker build -t pocket-places-api .
#   docker run -e SERPAPI_KEY=… -e PLACE_API_PUBLIC=1 -p 8080:8080 pocket-places-api
# Then set PLACE_API_BASE=https://your-host in iOS/Android release builds.
FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./
COPY web ./web
ENV HOST=0.0.0.0 PORT=8080 PLACE_API_PUBLIC=1
EXPOSE 8080
CMD ["node", "server.mjs"]
