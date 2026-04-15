# Stage 1: Build the React Frontend
FROM node:18-alpine AS frontend-builder
WORKDIR /web

# Cache dependencies
COPY web/package.json web/package-lock.json* ./
RUN npm install

# Copy source code and build
COPY web/ ./
RUN npm run build

# Stage 2: Build the Python Backend
FROM python:3.10-slim

# Install system dependencies required by Vosk's native libvosk.so
RUN apt-get update && apt-get install -y \
    libatomic1 \
    && rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /app

# Copy requirements and install Python deps
COPY server/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the rest of the project
COPY . .

# Copy the compiled React bundle into the Python static server directory
RUN rm -rf server/static
COPY --from=frontend-builder /web/dist /app/server/static

# Expose port
EXPOSE ${PORT:-7860}

# Start only the FastAPI app (Redis is a separate compose service)
CMD uvicorn server.main:app --host 0.0.0.0 --port ${PORT:-7860}

