# Perfume recommender API: FastAPI + the engine, in one image that runs the same everywhere
# (your laptop, Cloud Run, Render, Hugging Face Spaces).
#
# Build:  docker build -t perfume-api .
# Run:    docker run -p 8000:8000 perfume-api      then open http://localhost:8000/docs

# 1. Start from a small official Python image (the same Python version as the .venv).
FROM python:3.12-slim

# 2. Settings for the whole image.
#    - no .pyc files, and logs printed straight away (not kept in a buffer)
#    - the model is stored inside the image, in /app/.hf
#    - PyTorch uses one thread: on a small server CPU (Render free: "less than 1 CPU"),
#      many threads compete for it and every request gets slower
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/app/.hf \
    OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1

WORKDIR /app

# 3. Install the libraries. requirements.txt is copied alone first: Docker reuses this
#    (slow) step as long as requirements.txt does not change, even when the code does.
#    PyTorch comes from its CPU-only index: the default one adds about 3 GB of GPU
#    libraries that a server without a GPU never uses.
COPY requirements.txt .
RUN pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu \
 && pip install -r requirements.txt

# 4. Copy the code and the data the engine needs (the rest is excluded by .dockerignore).
COPY engine/ engine/
COPY api/ api/
COPY data/processed/ data/processed/

# 5. Download the model and embed the 1,775 description sentences now, at build time.
#    The container then starts without internet access and without recomputing them.
RUN python -c "from engine import get_engine; get_engine()"

# 6. Run as a normal user, not as root (safer, and required by Hugging Face Spaces).
RUN useradd --create-home --uid 1000 app && mkdir -p logs && chown -R app /app
USER app

# 7. Start the server. Hosts give the port in $PORT (8000 by default here).
#    --host 0.0.0.0: accept requests from outside the container, not only from inside.
#    HF_HUB_OFFLINE=1: use the model saved in the image, never download it again.
ENV HF_HUB_OFFLINE=1
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
