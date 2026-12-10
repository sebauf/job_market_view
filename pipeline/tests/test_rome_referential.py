from datetime import datetime, timedelta

import pytest

from src.collect.rome_referential import (
    COLLECTION,
    DOMAINS_FIELDS,
    EXPECTED_GRAND_DOMAINS,
    IncompleteReferentialError,
    build_nodes,
    check_referential,
    refresh_referential,
)

NOW = datetime(2026, 12, 10, 2, 0, 0)


def domain(code, label="Domaine", jobs=(), grand_label="Grand domaine"):
    return {
        "code": code,
        "libelle": label,
        "grandDomaine": {"code": code[0], "libelle": f"{grand_label} {code[0]}"},
        "metiers": [{"code": job_code, "libelle": f"Métier {job_code}"} for job_code in jobs],
    }


def full_response():
    """Un domaine et un métier par grand domaine : la plus petite réponse jugée complète."""
    return [domain(f"{letter}11", jobs=[f"{letter}1101"]) for letter in sorted(EXPECTED_GRAND_DOMAINS)]


class FakeRomeApi:
    def __init__(self, body):
        self.body = body
        self.calls = []

    def get_json(self, path, params):
        self.calls.append((path, params))
        return self.body


class TestConstructionDeLArbre:
    def test_trois_niveaux_relies_par_leur_parent(self):
        nodes = build_nodes([domain("K23", "Propreté", ["K2304"], grand_label="Services")])
        assert nodes == [
            {"level": "grand_domaine", "code": "K", "label": "Services K", "parentCode": None},
            {"level": "domaine", "code": "K23", "label": "Propreté", "parentCode": "K"},
            {"level": "metier", "code": "K2304", "label": "Métier K2304", "parentCode": "K23"},
        ]

    def test_ignore_les_codes_mal_formes_ou_hors_de_leur_domaine(self):
        nodes = build_nodes([domain("K23", jobs=["K2304", "M1805", "K23", "Z9999"]), domain("XYZ")])
        assert [node["code"] for node in nodes] == ["K", "K23", "K2304"]

    def test_libelle_absent_remplace_par_le_code(self):
        nodes = build_nodes([{"code": "k23", "grandDomaine": {"code": "K", "libelle": "Services"}, "metiers": []}])
        assert nodes[1] == {"level": "domaine", "code": "K23", "label": "K23", "parentCode": "K"}


class TestVerification:
    def test_reponse_complete_acceptee(self):
        check_referential(build_nodes(full_response()))

    def test_grand_domaine_manquant_refuse(self):
        partial = [entry for entry in full_response() if entry["code"] != "N11"]
        with pytest.raises(IncompleteReferentialError, match="N"):
            check_referential(build_nodes(partial))

    def test_grand_domaine_sans_metier_refuse(self):
        response = full_response()
        response[0]["metiers"] = []
        with pytest.raises(IncompleteReferentialError, match="sans aucun métier : A"):
            check_referential(build_nodes(response))


class TestRecopie:
    def test_demande_les_trois_niveaux_en_un_appel(self, db):
        api = FakeRomeApi(full_response())
        refresh_referential(db, api, NOW)
        assert api.calls == [("/domaine-professionnel", {"champs": DOMAINS_FIELDS})]

    def test_ecrit_les_noeuds_et_retire_ceux_qui_ont_disparu(self, db):
        db[COLLECTION].insert_one({"_id": "K9999", "level": "metier", "code": "K9999", "seenAt": NOW - timedelta(days=1)})
        summary = refresh_referential(db, FakeRomeApi(full_response()), NOW)
        assert summary == {"grand_domaine": 14, "domaine": 14, "metier": 14, "removed": 1}
        assert db[COLLECTION].find_one({"_id": "A11"})["parentCode"] == "A"
        assert db[COLLECTION].find_one({"_id": "K9999"}) is None

    def test_rejouable(self, db):
        refresh_referential(db, FakeRomeApi(full_response()), NOW)
        refresh_referential(db, FakeRomeApi(full_response()), NOW + timedelta(days=1))
        assert db[COLLECTION].count_documents({}) == 42

    def test_reponse_incomplete_ne_touche_a_rien(self, db):
        db[COLLECTION].insert_one({"_id": "K", "level": "grand_domaine", "code": "K", "seenAt": NOW})
        with pytest.raises(IncompleteReferentialError):
            refresh_referential(db, FakeRomeApi([]), NOW + timedelta(days=1))
        assert db[COLLECTION].count_documents({}) == 1
