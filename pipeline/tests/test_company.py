import pytest

from src.refine.company import company_key, company_status, is_intermediary, normalize_company


class TestStatut:
    """E1 : sans nom, rien n'est deviné ; le statut dit pourquoi il manque."""

    def test_entreprise_nommee(self):
        company = normalize_company({"entreprise": {"nom": " SYNERGIE "}, "origineOffre": {"origine": "1"}}, False)
        assert company == {"name": "SYNERGIE", "key": "synergie", "status": "named", "via": None, "intermediary": False}

    def test_offre_france_travail_sans_nom_anonyme(self):
        company = normalize_company({"entreprise": {}, "origineOffre": {"origine": "1"}}, False)
        assert (company["name"], company["key"], company["status"], company["via"]) == (None, None, "anonymous", None)

    def test_offre_de_partenaire_sans_nom(self):
        payload = {
            "origineOffre": {
                "origine": "2",
                "partenaires": [{"nom": "DIRECTEMPLOI", "url": "https://partenaire.example"}, {"nom": "INDEED"}],
            }
        }
        company = normalize_company(payload, False)
        assert (company["status"], company["via"]) == ("partner_unnamed", "DIRECTEMPLOI")

    def test_nom_vide_traite_comme_absent(self):
        assert normalize_company({"entreprise": {"nom": "  "}, "origineOffre": {"origine": "1"}}, False)["status"] == "anonymous"

    @pytest.mark.parametrize(
        ("origin", "via", "expected"),
        [("2", None, "partner_unnamed"), (None, "INDEED", "partner_unnamed"), (None, None, "anonymous"), ("1", "INDEED", "anonymous")],
    )
    def test_origine_manquante(self, origin, via, expected):
        assert company_status(None, origin, via) == expected

    def test_offre_reduite_a_son_identifiant_ne_leve_pas(self):
        assert normalize_company({"id": "X", "origineOffre": {"partenaires": "?"}}, False)["status"] == "anonymous"


class TestCle:
    """E2 : les variantes d'écriture d'un même nom partagent une clé ; pas de table d'alias."""

    @pytest.mark.parametrize(
        ("variants", "key"),
        [
            (["Synergie", "SYNERGIE"], "synergie"),
            (["Appel Médical", "Appel Medical", "APPEL MÉDICAL"], "appel medical"),
            (["Manpower", "MANPOWER", "MANPOWER FRANCE"], "manpower"),
            (["Adecco", "ADECCO FRANCE"], "adecco"),
            (["Tri Nord SAS", "TRI NORD S.A.S.", "Tri-Nord SARL", "tri nord, sasu"], "tri nord"),
            (["Boulangerie Martin EURL", "BOULANGERIE MARTIN"], "boulangerie martin"),
        ],
    )
    def test_variantes_repliees(self, variants, key):
        assert {company_key(name) for name in variants} == {key}

    def test_noms_differents_d_un_meme_groupe_restent_distincts(self):
        assert company_key("Adecco Medical") != company_key("Adecco")

    def test_france_garde_apres_une_preposition(self):
        assert company_key("Électricité de France") == "electricite de france"

    def test_forme_juridique_seule_jamais_vide(self):
        assert company_key("SAS") == "sas"
        assert company_key("France") == "france"


class TestIntermediaire:
    """E3 : NAF 78 (intérim, placement), ou 85 pour une offre en alternance."""

    @pytest.mark.parametrize(
        ("naf", "work_study", "expected"),
        [
            ("78.20Z", False, True),
            ("78.10Z", True, True),
            ("85.59A", True, True),
            ("85.59A", False, False),
            ("86.10Z", False, False),  # « Adecco Medical » publié sous le NAF du client : non repéré
            (None, True, False),  # NAF absent : pas de preuve
            ("", False, False),
        ],
    )
    def test_code_naf(self, naf, work_study, expected):
        assert is_intermediary(naf, work_study) is expected

    def test_repris_dans_la_normalisation(self):
        assert normalize_company({"codeNAF": "78.20Z"}, False)["intermediary"] is True
