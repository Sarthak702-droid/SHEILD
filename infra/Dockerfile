FROM node:24-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS web
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build
FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
WORKDIR /app
COPY backend/requirements.lock backend/requirements.lock
RUN pip install --no-cache-dir -r backend/requirements.lock
COPY backend/ backend/
COPY scripts/ scripts/
COPY migrations/ migrations/
COPY --from=web /build/dist frontend/dist/
RUN python scripts/build_sw.py && useradd -m -u 1000 shield && mkdir -p /var/lib/shield/media /app/.runtime && chown -R shield:shield /var/lib/shield /app/.runtime
USER shield
ENV MEDIA_ROOT=/var/lib/shield/media
EXPOSE 4180
CMD ["uvicorn","backend.app.main:app","--host","0.0.0.0","--port","4180","--no-access-log","--no-proxy-headers"]
