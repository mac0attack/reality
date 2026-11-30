import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "refresh_catalog", Path(__file__).resolve().parents[1] / "scripts" / "refresh_catalog.py"
)
catalog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalog)


class CatalogTests(unittest.TestCase):
    def test_franchises_and_translated_editions(self):
        for name in (
            "The Real Housewives of Dubai", "90 Day: Hunt for Love", "The Family Chantel",
            "The Celebrity Traitors", "De Verraders", "Les Traîtres", "Petolliset",
            "Summer House: Martha's Vineyard", "Winter House", "Love Is Blind: Japan",
            "Casamento às Cegas", "Love Island Games", "Married at First Sight UK",
            "Gift vid första ögonkastet", "In the City", "The Valley",
            "Ślub od pierwszego wejrzenia", "Forræder", "Gift ved første blikk",
            "Ensitreffit alttarilla", "Az Árulók – Gyilkosság a kastélyban",
            "Southern Hospitality", "Southern Charm", "Vanderpump Rules",
        ):
            with self.subTest(name=name):
                self.assertIsNotNone(catalog.franchise(dict(name=name, type="Reality")))
        self.assertEqual(catalog.franchise(dict(name="90 Day Bares All", type="Talk Show")), "90 Day")
        self.assertIsNone(catalog.franchise(dict(name="Traitors", type="Scripted")))
        self.assertIsNone(catalog.franchise(dict(name="Caroline in the City", type="Scripted")))
        self.assertIsNone(catalog.franchise(dict(name="Below Deck", type="Reality")))
        self.assertIsNone(catalog.franchise(dict(name="90 Days in Hollywood", type="Reality")))

    def test_streaming_rules_do_not_map_foreign_broadcasts_to_us(self):
        def show(country, name, web=None):
            return dict(url="https://www.tvmaze.com", network=dict(name=name, country=dict(code=country)),
                        webChannel=web)
        self.assertEqual(catalog.streaming_rule(show("US", "Bravo"))["delayDays"], 1)
        self.assertEqual(catalog.streaming_rule(show("AU", "Nine Network"))["provider"], "9Now")
        self.assertEqual(catalog.streaming_rule(show("AU", "Nine Network"))["delayDays"], 0)
        self.assertIsNone(catalog.streaming_rule(show("GB", "BBC One"))["provider"])
        self.assertEqual(catalog.streaming_rule(show("US", "TLC", dict(name="discovery+")))["market"], "US")
        self.assertIsNone(catalog.streaming_rule(show("US", "Unrecognized network"))["provider"])

    def test_overseas_batch_streaming_is_not_original_broadcast_plus_one(self):
        entry = dict(id=64591, name="The Traitors", country="AU",
                     episodes=[dict(id=1, season=3, airdate="2026-07-01")])
        catalog.apply_override(entry)
        self.assertEqual(entry["streaming"]["market"], "US")
        self.assertIsNone(entry["streaming"]["delayDays"])
        self.assertEqual(entry["episodes"][0]["streamingDate"], "2026-11-20")

    def test_confirmed_season_release_survives_missing_tvmaze_episode_list(self):
        entry = dict(id=79108, name="The Celebrity Traitors", country="GB", episodes=[])
        catalog.apply_override(entry)
        self.assertEqual(entry["episodes"][0]["streamingDate"], "2026-11-20")
        self.assertEqual(entry["episodes"][0]["season"], 2)


if __name__ == "__main__":
    unittest.main()
