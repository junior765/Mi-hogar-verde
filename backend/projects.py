"""Optional account and project storage for Energy Home 3D."""

import json
import os
import re
from contextlib import contextmanager
from datetime import timezone
from functools import wraps
from threading import Lock
from uuid import UUID, uuid4

import psycopg
from flask import Blueprint, g, jsonify, request, session
from psycopg.rows import dict_row
from werkzeug.security import check_password_hash, generate_password_hash


MAX_PROJECT_BYTES = 1024 * 1024
MAX_REVISION = (1 << 53) - 1
PASSWORD_HASH_METHOD = "scrypt:32768:8:1"
MISSING_ACCOUNT_HASH = f"{PASSWORD_HASH_METHOD}$missing-account$" + "0" * 128
EMAIL_LOCAL = re.compile(r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*")
EMAIL_DOMAIN = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
JSON_NULL_CHARACTER = re.compile(r"(?<!\\)(?:\\\\)*\\u0000")


class ProjectError(Exception):
    def __init__(self, code, status=400):
        super().__init__(code)
        self.status = status


def _credentials(payload):
    email = payload.get("email")
    if not isinstance(email, str) or len(email) > 254 or not email.isascii():
        raise ProjectError("invalid_email")
    email = email.strip().lower()
    local, _, domain = email.partition("@")
    labels = domain.split(".")
    if (
        len(local) > 64
        or not EMAIL_LOCAL.fullmatch(local)
        or len(labels) < 2
        or not all(EMAIL_DOMAIN.fullmatch(label) for label in labels)
    ):
        raise ProjectError("invalid_email")

    password = payload.get("password")
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        raise ProjectError("invalid_password")
    try:
        password.encode("utf-8")
    except UnicodeEncodeError:
        raise ProjectError("invalid_password") from None
    return email, password


def _project_fields(payload):
    name = payload.get("name")
    if not isinstance(name, str):
        raise ProjectError("invalid_name")
    name = name.strip()
    if not 1 <= len(name) <= 120 or any(ord(char) < 32 for char in name):
        raise ProjectError("invalid_name")
    try:
        name.encode("utf-8")
    except UnicodeEncodeError:
        raise ProjectError("invalid_name") from None

    data = payload.get("project")
    if not isinstance(data, dict):
        raise ProjectError("invalid_project")
    try:
        encoded = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        size = len(encoded.encode("utf-8"))
    except (ValueError, RecursionError):
        raise ProjectError("invalid_project") from None
    if size > MAX_PROJECT_BYTES:
        raise ProjectError("project_too_large", 413)
    if JSON_NULL_CHARACTER.search(encoded):
        raise ProjectError("invalid_project")
    return name, encoded


def _project_record(row):
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "revision": row["revision"],
        "updatedAt": row["updated_at"].astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
    }


def _uuid(value):
    if isinstance(value, str):
        try:
            return UUID(value)
        except ValueError:
            pass
    return None


def _project_id(value):
    project_id = _uuid(value)
    if project_id is None:
        raise ProjectError("project_not_found", 404)
    return project_id


def _start_session(account_id):
    session.clear()
    session["account_id"] = str(account_id)


def _requires_account(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        account_id = _uuid(session.get("account_id"))
        if account_id is None:
            raise ProjectError("authentication_required", 401)
        return view(account_id, *args, **kwargs)
    return wrapped


def _initialize_schema(conn):
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(1162366797, 1)")
        conn.execute("""
            CREATE TABLE IF NOT EXISTS energy_home_accounts (
                id uuid PRIMARY KEY,
                email text NOT NULL UNIQUE,
                password_hash text NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS energy_home_projects (
                id uuid PRIMARY KEY,
                account_id uuid NOT NULL REFERENCES energy_home_accounts(id) ON DELETE CASCADE,
                name text NOT NULL,
                revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
                updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
                data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object')
            )
        """)
        conn.execute("""
            CREATE INDEX IF NOT EXISTS energy_home_projects_by_account
            ON energy_home_projects (account_id, updated_at DESC, id)
        """)


def configure_projects(app):
    database_url = app.config.get("DATABASE_URL") or os.environ.get("DATABASE_URL")
    secret_key = app.config.get("SECRET_KEY") or os.environ.get("SECRET_KEY")
    enabled = bool(database_url and secret_key)
    if enabled:
        app.config.update(
            SECRET_KEY=secret_key,
            SESSION_COOKIE_HTTPONLY=True,
            SESSION_COOKIE_SAMESITE="Lax",
            SESSION_COOKIE_SECURE=app.config["SESSION_COOKIE_SECURE"] or bool(os.environ.get("RENDER")),
        )

    api = Blueprint("cloud_projects", __name__, url_prefix="/api")
    schema_lock = Lock()
    schema_ready = False

    @contextmanager
    def database():
        nonlocal schema_ready
        with psycopg.connect(database_url, connect_timeout=5, row_factory=dict_row) as conn:
            if not schema_ready:
                with schema_lock:
                    if not schema_ready:
                        _initialize_schema(conn)
                        schema_ready = True
            yield conn

    @api.before_request
    def check_request():
        if not enabled and request.endpoint != "cloud_projects.account":
            raise ProjectError("cloud_disabled", 503)
        if request.method in {"POST", "PUT"}:
            try:
                payload = request.get_json(silent=True)
            except RecursionError:
                raise ProjectError("invalid_json") from None
            if not isinstance(payload, dict):
                raise ProjectError("invalid_json")
            g.project_payload = payload

    @api.after_request
    def prevent_caching(response):
        response.headers["Cache-Control"] = "no-store"
        return response

    @api.errorhandler(ProjectError)
    def project_error(error):
        return jsonify(error=str(error)), error.status

    @api.errorhandler(psycopg.Error)
    def database_error(_error):
        app.logger.warning("PostgreSQL account or project request failed.")
        return jsonify(error="database_unavailable"), 503

    @api.errorhandler(psycopg.DataError)
    def invalid_data(_error):
        return jsonify(error="invalid_project"), 400

    @api.get("/cuenta")
    def account():
        if not enabled:
            return jsonify(enabled=False, user=None)
        account_id = _uuid(session.get("account_id"))
        if account_id is None:
            return jsonify(enabled=True, user=None)
        with database() as conn:
            user = conn.execute(
                "SELECT email FROM energy_home_accounts WHERE id = %s", (account_id,)
            ).fetchone()
        if user is None:
            session.clear()
        return jsonify(enabled=True, user=user)

    @api.post("/registro")
    def register():
        email, password = _credentials(g.project_payload)
        password_hash = generate_password_hash(password, method=PASSWORD_HASH_METHOD)
        with database() as conn:
            user = conn.execute("""
                INSERT INTO energy_home_accounts (id, email, password_hash)
                VALUES (%s, %s, %s) ON CONFLICT (email) DO NOTHING
                RETURNING id
            """, (uuid4(), email, password_hash)).fetchone()
        if user is None:
            raise ProjectError("email_in_use", 409)
        _start_session(user["id"])
        return jsonify(user={"email": email}), 201

    @api.post("/sesion")
    def login():
        email, password = _credentials(g.project_payload)
        with database() as conn:
            user = conn.execute(
                "SELECT id, password_hash FROM energy_home_accounts WHERE email = %s", (email,)
            ).fetchone()
        password_hash = user["password_hash"] if user is not None else MISSING_ACCOUNT_HASH
        if not check_password_hash(password_hash, password) or user is None:
            raise ProjectError("invalid_credentials", 401)
        _start_session(user["id"])
        return jsonify(user={"email": email})

    @api.post("/salir")
    def logout():
        session.clear()
        return jsonify(user=None)

    @api.get("/proyectos")
    @_requires_account
    def list_projects(account_id):
        with database() as conn:
            rows = conn.execute("""
                SELECT id, name, revision, updated_at
                FROM energy_home_projects WHERE account_id = %s
                ORDER BY updated_at DESC, id
            """, (account_id,)).fetchall()
        return jsonify(projects=[_project_record(row) for row in rows])

    @api.post("/proyectos")
    @_requires_account
    def create_project(account_id):
        name, data = _project_fields(g.project_payload)
        with database() as conn:
            saved = conn.execute("""
                INSERT INTO energy_home_projects (id, account_id, name, data)
                VALUES (%s, %s, %s, %s::jsonb)
                RETURNING id, name, revision, updated_at
            """, (uuid4(), account_id, name, data)).fetchone()
        return jsonify(project=_project_record(saved)), 201

    @api.get("/proyectos/<project_id>")
    @_requires_account
    def read_project(account_id, project_id):
        project_id = _project_id(project_id)
        with database() as conn:
            row = conn.execute("""
                SELECT id, name, revision, updated_at, data
                FROM energy_home_projects WHERE id = %s AND account_id = %s
            """, (project_id, account_id)).fetchone()
        if row is None:
            raise ProjectError("project_not_found", 404)
        if not isinstance(row["data"], dict):
            raise ProjectError("invalid_project")
        return jsonify(project={**_project_record(row), "data": row["data"]})

    @api.put("/proyectos/<project_id>")
    @_requires_account
    def update_project(account_id, project_id):
        project_id = _project_id(project_id)
        name, data = _project_fields(g.project_payload)
        revision = g.project_payload.get("revision")
        if type(revision) is not int or not 1 <= revision < MAX_REVISION:
            raise ProjectError("invalid_revision")
        with database() as conn:
            saved = conn.execute("""
                UPDATE energy_home_projects
                SET name = %s, data = %s::jsonb, revision = revision + 1, updated_at = clock_timestamp()
                WHERE id = %s AND account_id = %s AND revision = %s
                RETURNING id, name, revision, updated_at
            """, (name, data, project_id, account_id, revision)).fetchone()
            if saved is None:
                found = conn.execute(
                    "SELECT 1 FROM energy_home_projects WHERE id = %s AND account_id = %s",
                    (project_id, account_id),
                ).fetchone()
                if found is None:
                    raise ProjectError("project_not_found", 404)
                raise ProjectError("revision_conflict", 409)
        return jsonify(project=_project_record(saved))

    app.register_blueprint(api)
