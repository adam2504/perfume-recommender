"""Contract and behaviour tests for the engine. Run from the repo root: python -m pytest engine/tests -q"""
import re

import pytest

from engine import perfume_engine as pe

CHIP_KEYS = {"id", "type", "label", "value", "score", "source", "span", "word"}
REC_KEYS = {"id", "name", "brand", "family", "price", "priceTier", "budgetFit", "score", "breakdown", "matched", "explanation"}
BREAKDOWN = {"description", "family", "emotion", "occasion", "season", "intensity"}


@pytest.fixture(scope="module", autouse=True)
def engine():
    return pe.get_engine()


def test_interpret_shape_and_spans():
    text = "something woody with ideally vanilla for the evening, around $150"
    r = pe.interpret(text)
    assert set(r) == {"reading", "openQuestion", "chips", "blanks"}
    for c in r["chips"]:
        assert CHIP_KEYS <= set(c)
        if c["span"]:
            assert text[c["span"][0]:c["span"][1]] == c["word"]
    ids = {c["id"]: c for c in r["chips"]}
    assert ids["accord:woody"]["importance"] == "must"
    assert ids["accord:vanilla"]["importance"] == "nice"
    assert ids["budget"]["value"] == 150 and ids["budget"]["tolerance"] == 0.25
    assert "occasion:evening" in ids


def test_budget_levels():
    assert pe.find_budget("under $80")["level"] == "strict"
    assert pe.find_budget("around 150 dollars")["level"] == "around"
    assert pe.find_budget("flexible around $200")["level"] == "flexible"
    assert pe.find_budget("no budget limit")["max"] is None
    assert pe.find_budget("a woody perfume") is None


def test_negation_is_an_avoid_reading():
    for text, value in [("not too sweet", "sweet"), ("no oud please", "oud"), ("something that isn't heavy on oud", "oud")]:
        chips = pe.interpret(text)["chips"]
        assert any(c["type"] == "avoid" and c["value"] == value for c in chips), text
        assert not any(c["type"] == "accord" and c["value"] == value for c in chips), text


def test_embedding_readings():
    chips = pe.interpret("a honeyed, chocolatey scent")["chips"]   # neither word is in a list
    assert {c["value"] for c in chips if c["source"] == "embedding"} >= {"honey", "chocolate"}
    season = [c for c in pe.interpret("snow outside, by the fire")["chips"] if c["type"] == "season"]
    assert season and season[0]["value"] == "winter" and season[0]["span"] is None


def test_recommend_shape_and_order():
    r = pe.recommend({"description": "a fresh citrus scent for summer"})
    assert set(r) == {"profileSummary", "results", "blanks", "catalogueSize", "relaxations"}
    assert r["catalogueSize"] == 255 and len(r["results"]) == 3
    scores = [x["score"] for x in r["results"]]
    assert scores == sorted(scores, reverse=True)
    for x in r["results"]:
        assert REC_KEYS <= set(x) and set(x["breakdown"]) == BREAKDOWN
        assert all(v is None or 0 <= v <= 1 for v in x["breakdown"].values()) and 0 <= x["score"] <= 1
        assert re.fullmatch(r"\d+", x["id"])
    # Asked: description, family (citrus), season (summer). Not asked: emotion, occasion, intensity.
    b = r["results"][0]["breakdown"]
    assert b["season"] is not None and b["family"] is not None
    assert b["emotion"] is None and b["occasion"] is None and b["intensity"] is None


def test_strict_budget_and_avoid_are_filters():
    r = pe.recommend({"description": "a woody perfume under $80, no vanilla"})
    eng = pe.get_engine()
    for x in r["results"]:
        row = eng.df[eng.df.id == x["id"]].iloc[0]
        price = row["price_per_100ml_usd"] if row["price_per_100ml_usd"] == row["price_per_100ml_usd"] else pe.TIER_PRICE[row["price_tier"]]
        assert price <= 80
        assert row["accord_vanilla"] < pe.AVOID_STRENGTH and "vanilla" not in row["notes"]


def test_season_left_out_when_not_asked():
    table, _ = pe.score_all({"description": "I want a woody perfume"}, pe.interpret("I want a woody perfume")["chips"])
    assert "s_season" not in table.columns


def test_relaxations_only_when_short_and_they_help():
    assert pe.recommend({"description": "a fresh citrus scent for summer"})["relaxations"] == []
    r = pe.recommend({"description": "a woody perfume under $20"})
    assert len(r["results"]) < 3 and r["relaxations"]
    for x in r["relaxations"]:
        assert set(x) == {"field", "value", "label", "found"} and x["field"] == "budgetMax"
        assert x["found"] > len(r["results"])
    assert r["relaxations"][-1]["value"] is None   # "Remove the budget limit" is always last
