from fastapi import FastAPI

app = FastAPI(title="Perfume recommender")

@app.get("/health")
def health():
    return {"status": "ok"}