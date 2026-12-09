"""Flask server for Energy Home 3D."""

import os
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import RequestEntityTooLarge

from energy import simulate
from projects import configure_projects


WEB_ROOT = Path(__file__).resolve().parent / "web"
app = Flask(__name__, static_folder=WEB_ROOT / "assets", static_url_path="/assets")
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
configure_projects(app)


@app.get("/")
def index():
    return send_from_directory(WEB_ROOT, "index.html")


@app.get("/references/<path:filename>")
def reference_image(filename):
    return send_from_directory(WEB_ROOT / "references", filename)


@app.get("/api/health")
def health():
    return jsonify(status="ok")


@app.errorhandler(RequestEntityTooLarge)
def project_too_large(_error):
    return jsonify(error="project_too_large"), 413


@app.post("/api/simulate")
def simulate_project():
    try:
        project = request.get_json(silent=True)
    except RecursionError:
        return jsonify(error="invalid_project"), 400
    if not isinstance(project, dict):
        return jsonify(error="invalid_project"), 400
    return jsonify(simulate(project))


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5000")))
