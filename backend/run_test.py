import sys
import uvicorn

if __name__ == "__main__":
    print("Starting uvicorn...", flush=True)
    try:
        from main import app
        print("App imported successfully", flush=True)
        uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")
    except Exception as e:
        print(f"Exception during startup: {type(e).__name__}: {e}", flush=True)
        import traceback
        traceback.print_exc()

