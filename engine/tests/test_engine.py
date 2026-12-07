"""Contract and behaviour tests for the engine. Run from the repo root: python -m pytest engine/tests -q"""
import re

import pytest

from engine import perfume_engine as pe

CHIP_KEYS = {"id", "type", "label", "value", "score", "source", "span", "word"}
REC_KEYS = {"id", "name", "brand", "family", "price", "priceTier", "budgetFit", "score", "breakdown", "matched", "explanation", "evidence", "contributions", "adjustments", "image"}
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
    assert set(r) == {"profileSummary", "results", "blanks", "catalogueSize", "relaxations", "weights", "notUnderstood"}
    assert r["catalogueSize"] == 255 and len(r["results"]) == 3
    scores = [x["score"] for x in r["results"]]
    assert scores == sorted(scores, reverse=True)
    for x in r["results"]:
        assert REC_KEYS <= set(x) and set(x["breakdown"]) == BREAKDOWN
        assert all(v is None or 0 <= v <= 1 for v in x["breakdown"].values()) and 0 <= x["score"] <= 1
        assert re.fullmatch(r"\d+", x["id"])
        assert x["image"].startswith("https://fimgs.net/")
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


# ---------- R1: the free-text answers of the questionnaire are used ----------

def _scores(answers):
    table, p = pe.score_all(answers, pe.interpret(answers["description"])["chips"])
    return table, p


def test_emotion_text_becomes_an_emotion():
    base = {"description": "a fresh scent for the office"}
    _, p = _scores({**base, "emotionText": "I want to feel sure of myself in meetings"})
    assert p["felt"] == "confident" and "confident" in p["emotions"]
    t0, _ = _scores(base)
    t1, _ = _scores({**base, "emotionText": "I want to feel sure of myself in meetings"})
    assert "s_emotion" in t1.columns and "s_emotion" not in t0.columns
    assert not (t0["score"].to_numpy() == t1["score"].to_numpy()).all()
    # A text with no feeling in it adds nothing.
    assert _scores({**base, "emotionText": "I like cats"})[1]["felt"] is None


def test_avoid_text_removes_what_it_names():
    assert pe.read_avoid_text("too sweet, and no vanilla please") >= {"sweet", "vanilla"}
    assert pe.read_avoid_text("") == set()
    r = pe.recommend({"description": "a fresh scent for the office", "avoid": "anything citrusy"})
    eng = pe.get_engine()
    assert "citrus" in r["profileSummary"]
    for x in r["results"]:
        assert eng.df[eng.df.id == x["id"]].iloc[0]["accord_citrus"] < pe.AVOID_STRENGTH


def test_reference_perfume_pulls_close_ones_up_and_is_not_recommended():
    eng = pe.get_engine()
    assert eng.find_perfume("dior sauvage") == eng.find_perfume("Sauvage") is not None
    assert eng.find_perfume("a perfume that does not exist anywhere") is None
    base = {"description": "a fresh scent for the office"}
    ref = {**base, "hasReference": True, "referencePerfume": "Boss Bottled"}
    i = eng.find_perfume("Boss Bottled")
    t0, _ = _scores(base)
    t1, p = _scores(ref)
    assert p["reference"] == i and not t1.loc[i, "keep"]
    # The perfumes closest to the reference gain score.
    close = eng.reference_score(i) >= 0.8
    assert (t1["score"][close] >= t0["score"][close] - 1e-9).mean() > 0.5
    assert "like Boss Bottled" in pe.recommend(ref)["profileSummary"]
    # "No" to "do you have a reference?" switches it off, even if a name is still typed.
    assert _scores({**ref, "hasReference": False})[1]["reference"] is None


# ---------- R5: semantic evidence on each card ----------

def test_evidence_is_a_sentence_of_the_perfume_description():
    eng = pe.get_engine()
    r = pe.recommend({"description": "a fresh citrus scent for summer"})
    for x in r["results"]:
        ev = x["evidence"]
        assert ev and -1 <= ev["cosine"] <= 1
        assert ev["sentence"] in eng.df[eng.df.id == x["id"]].iloc[0]["description"]
    # No description signal (one word only): no evidence.
    assert pe.recommend({"description": "woody"})["results"][0]["evidence"] is None


def test_contributions_add_up_to_the_score_before_penalties():
    # "for him" and a low soft budget, so some of the top 3 carry a penalty.
    r = pe.recommend({"description": "a sweet vanilla perfume for him, around $40"})
    assert r["weights"] == pe.WEIGHTS
    for x in r["results"]:
        asked = {k: v for k, v in x["contributions"].items() if v is not None}
        assert set(asked) == {k for k, v in x["breakdown"].items() if v is not None}
        total = sum(pe.WEIGHTS[k] for k in asked)
        for k, v in asked.items():   # points = share of the weight x coverage score
            assert v == pytest.approx(pe.WEIGHTS[k] / total * x["breakdown"][k], abs=0.01)
        factor = 1.0
        for adj in x["adjustments"]:
            assert adj["reason"] in {"budget", "gender", "avoid"} and 0 < adj["factor"] < 1
            factor *= adj["factor"]
        assert sum(asked.values()) * factor == pytest.approx(x["score"], abs=0.02)
    assert any(x["adjustments"] for x in r["results"])


def test_repeated_readings_get_unique_ids_and_go_together():
    chips = pe.interpret("for spring, for spring, a gift for her, a gift, not oud and no oud")["chips"]
    ids = [c["id"] for c in chips]
    assert len(ids) == len(set(ids))
    assert {"season:spring", "season:spring:2", "gift", "gift:2", "avoid:oud", "avoid:oud:2"} <= set(ids)
    # Switching off a reading switches off its repeats too, so the meaning really goes.
    r = pe.recommend({"description": "a woody scent for spring, really for spring"}, {"removed": ["season:spring"]})
    assert "spring" not in r["profileSummary"]


def test_nothing_understood_gives_no_results_unless_asked():
    # B1: nonsense used to get a confident top 3 (the best description is always rescaled to 1.00).
    r = pe.recommend({"description": "asdf qwerty"})
    assert r["notUnderstood"] == "unreadable" and r["results"] == [] and r["relaxations"] == []
    # B2: only a negation used to give 3 perfumes scored 0 in an arbitrary order.
    assert pe.recommend({"description": "I hate vanilla"})["notUnderstood"] == "onlyLimits"
    # "Show the closest anyway" still ranks.
    assert len(pe.recommend({"description": "asdf qwerty"}, anyway=True)["results"]) == 3
    # A wish from the questionnaire is enough, and a real sentence with no reading still works.
    assert pe.recommend({"description": "I hate vanilla", "seasons": ["summer"]})["notUnderstood"] is None
    assert pe.recommend({"description": "a perfume for a wedding"})["notUnderstood"] is None
    assert pe.recommend({"description": "a fresh citrus scent for summer"})["notUnderstood"] is None


def test_summary_and_cards_keep_the_users_words_for_what_to_avoid():
    # B5: "not too sweet" used to become "no sweet" in the summary and "No strong sweet." on the cards.
    r = pe.recommend({"description": "Fresh citrus for summer, not too sweet, around $120"})
    assert "not too sweet" in r["profileSummary"] and "no sweet" not in r["profileSummary"]
    assert all("“Not too sweet”" in x["explanation"] for x in r["results"])
    assert not any("No strong" in x["explanation"] for x in r["results"])
    # Words that read oddly alone ("hate vanilla") fall back to "no vanilla".
    assert "no vanilla" in pe.recommend({"description": "a woody scent, I hate vanilla"})["profileSummary"]
