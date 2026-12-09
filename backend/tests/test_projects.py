import os
import unittest
from unittest.mock import patch
from uuid import uuid4

from flask import Flask
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

from projects import configure_projects


def make_app(database_url="", secret_key=""):
    app = Flask(__name__)
    app.config["TESTING"] = True
    with patch.dict(os.environ, {
        "DATABASE_URL": database_url, "SECRET_KEY": secret_key, "RENDER": "",
    }):
        configure_projects(app)
    return app


class DisabledProjectsTests(unittest.TestCase):
    def test_cloud_is_disabled_without_both_settings(self):
        for database_url, secret_key in (("", ""), ("postgresql://localhost/test", "")):
            with self.subTest(database_url=bool(database_url)):
                client = make_app(database_url, secret_key).test_client()
                account = client.get("/api/cuenta")
                self.assertEqual(account.get_json(), {"enabled": False, "user": None})
                self.assertEqual(client.get("/api/proyectos").status_code, 503)


@unittest.skipUnless(os.environ.get("TEST_DATABASE_URL"), "Requires TEST_DATABASE_URL")
class PostgreSQLProjectsTests(unittest.TestCase):
    def setUp(self):
        database_url = os.environ["TEST_DATABASE_URL"]
        schema = "test_projects_" + uuid4().hex
        connection = self.enterContext(psycopg.connect(database_url, autocommit=True))
        connection.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        self.addCleanup(
            connection.execute, sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema))
        )
        # Keep each test's accounts and projects isolated from other database users.
        self.database_url = make_conninfo(database_url, options=f"-csearch_path={schema}")
        self.app = make_app(self.database_url, "flask-test-secret-key")
        self.project = {
            "rooms": [{"id": "room1", "kind": "living"}],
            "generators": [],
            "appliances": [],
            "batteries": [{"id": "battery1", "kind": "battery", "capacity": 5}],
            "environment": {"sun": 4.8, "wind": 4.5},
        }

    def register(self, client, email):
        response = client.post("/api/registro", json={
            "email": email, "password": "a-test-password",
        })
        self.assertEqual(response.status_code, 201, response.get_json())
        return response

    def test_project_persists_across_sessions_and_app_instances(self):
        owner = self.app.test_client()
        self.assertEqual(owner.get("/api/proyectos").status_code, 401)
        self.register(owner, "owner@example.test")
        saved = owner.post("/api/proyectos", json={
            "name": "Mi vivienda", "project": self.project,
        })
        self.assertEqual(saved.status_code, 201, saved.get_json())
        summary = saved.get_json()["project"]
        self.assertEqual(owner.post("/api/salir", json={}).status_code, 200)
        self.assertEqual(owner.get("/api/proyectos").status_code, 401)

        second_session = make_app(self.database_url, "flask-test-secret-key").test_client()
        self.assertEqual(second_session.post("/api/sesion", json={
            "email": "OWNER@example.test", "password": "a-test-password",
        }).status_code, 200)
        self.assertEqual(second_session.get("/api/proyectos").get_json()["projects"], [summary])
        fetched = second_session.get(f"/api/proyectos/{summary['id']}")
        self.assertEqual(fetched.get_json()["project"]["data"], self.project)

    def test_update_requires_ownership_and_current_revision(self):
        owner, other = self.app.test_client(), self.app.test_client()
        self.register(owner, "owner@example.test")
        self.register(other, "other@example.test")
        saved = owner.post("/api/proyectos", json={
            "name": "Primera versión", "project": self.project,
        }).get_json()["project"]
        url = f"/api/proyectos/{saved['id']}"
        self.assertEqual(other.get("/api/proyectos").get_json()["projects"], [])
        self.assertEqual(other.get(url).status_code, 404)

        update = {
            "name": "Segunda versión",
            "project": {**self.project, "width": 12},
            "revision": saved["revision"],
        }
        self.assertEqual(other.put(url, json=update).status_code, 404)
        changed = owner.put(url, json=update)
        self.assertEqual(changed.status_code, 200, changed.get_json())
        self.assertEqual(changed.get_json()["project"]["revision"], saved["revision"] + 1)
        stale = owner.put(url, json={**update, "name": "Versión anterior"})
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(stale.get_json()["error"], "revision_conflict")
        self.assertEqual(owner.get(url).get_json()["project"]["name"], "Segunda versión")

    def test_account_and_project_requests_validate_input(self):
        client = self.app.test_client()
        self.assertEqual(client.post("/api/registro", data="not json").status_code, 400)
        self.register(client, "user@example.test")
        self.assertEqual(client.post("/api/registro", json={
            "email": "USER@example.test", "password": "a-test-password",
        }).status_code, 409)
        self.assertEqual(client.post("/api/proyectos", json={
            "name": "Diseño", "project": "invalid",
        }).status_code, 400)
        self.assertEqual(client.post("/api/proyectos", json={
            "name": "Diseño", "project": {"name": "invalid\x00value"},
        }).get_json(), {"error": "invalid_project"})
        self.assertEqual(client.post("/api/salir", data="not json").status_code, 400)
