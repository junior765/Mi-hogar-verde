import unittest

from app import app
from energy import simulate


class EnergyModelTests(unittest.TestCase):
    def test_demand_crosses_midnight_with_fractional_usage(self):
        result = simulate({"appliances": [
            {"watts": 1200, "count": 2, "hours": 2.25, "start": 23}
        ]})
        self.assertAlmostEqual(result["demand"], 5.4)
        self.assertAlmostEqual(result["rows"][23]["demand"], 2.4)
        self.assertAlmostEqual(result["rows"][0]["demand"], 2.4)
        self.assertAlmostEqual(result["rows"][1]["demand"], 0.6)
        self.assertAlmostEqual(result["peak"], 2.4)

    def test_automatic_generation_profiles(self):
        result = simulate({
            "environment": {"sun": 5, "wind": 12},
            "generators": [
                {"kind": "solar", "watts": 400, "count": 2, "performance": 80},
                {"kind": "wind", "watts": 1000, "count": 1},
                {"kind": "gas", "volume": 2, "methane": 60, "efficiency": 30, "count": 1},
            ],
        })
        self.assertAlmostEqual(result["solar"], 3.2)
        self.assertAlmostEqual(result["turbine"], 24)
        self.assertAlmostEqual(result["biogas"], 2 * 0.6 * 9.97 * 0.3)
        self.assertEqual(result["rows"][20]["solar"], 0)
        self.assertGreater(result["rows"][12]["solar"], result["rows"][7]["solar"])
        self.assertAlmostEqual(result["rows"][3]["biogas"], result["biogas"] / 24)

    def test_wind_thresholds(self):
        generators = [{"kind": "wind", "watts": 1000, "count": 1}]
        for wind in (2, 3, 25, 30):
            with self.subTest(wind=wind):
                result = simulate({"generators": generators, "environment": {"wind": wind}})
                self.assertEqual(result["turbine"], 0)

    def test_manual_generation_uses_every_unit(self):
        equivalent_to_two_kwh = {
            "Wh": 2000,
            "kWh": 2,
            "MWh": 0.002,
            "MJ": 7.2,
            "BTU": 6824.283266,
        }
        for unit, value in equivalent_to_two_kwh.items():
            with self.subTest(unit=unit):
                result = simulate({
                    "generators": [{"kind": "gas", "count": 2, "manual": {"value": value, "unit": unit}}]
                })
                self.assertAlmostEqual(result["biogas"], 4, places=6)

    def test_tariff_uses_hourly_grid_import_even_with_daily_surplus(self):
        result = simulate({
            "appliances": [{"watts": 1000, "count": 1, "hours": 1, "start": 21}],
            "generators": [{"kind": "solar", "count": 1, "manual": {"value": 5, "unit": "kWh"}}],
            "tariff": {"rate": 0.8, "currency": "PEN"},
        })
        self.assertAlmostEqual(result["balance"], 4)
        self.assertAlmostEqual(result["grid"], 1)
        self.assertAlmostEqual(result["excess"], 5)
        self.assertAlmostEqual(result["independence"], 0)
        self.assertAlmostEqual(result["costDaily"], 0.8)
        self.assertAlmostEqual(result["costMonthly"], 24)
        for row in result["rows"]:
            self.assertAlmostEqual(row["generation"] + row["grid"], row["demand"] + row["excess"])

    def test_empty_and_invalid_fields(self):
        result = simulate({
            "appliances": [{"watts": -10, "count": 1, "hours": 24}, None],
            "generators": [{"kind": [], "watts": 200}, {"kind": "solar", "watts": "inf"}],
            "environment": None,
        })
        self.assertEqual(len(result["rows"]), 24)
        self.assertEqual(result["demand"], 0)
        self.assertEqual(result["generation"], 0)
        self.assertIsNone(result["independence"])


class APITests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_health(self):
        self.assertEqual(self.client.get("/api/health").get_json(), {"status": "ok"})

    def test_simulate(self):
        response = self.client.post("/api/simulate", json={})
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.get_json()["independence"])

    def test_invalid_project(self):
        response = self.client.post("/api/simulate", json=[])
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json(), {"error": "invalid_project"})

    def test_project_size_limit(self):
        response = self.client.post(
            "/api/simulate", data=b" " * (1024 * 1024 + 1), content_type="application/json"
        )
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.get_json(), {"error": "project_too_large"})


if __name__ == "__main__":
    unittest.main()
