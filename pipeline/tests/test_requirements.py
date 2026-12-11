from src.refine.requirements import (
    KIND_EXPERIENCE,
    KIND_LANGUAGE,
    KIND_LICENCE,
    KIND_QUALITY,
    KIND_SCHEDULE,
    KIND_SKILL,
    KINDS,
    experience_items,
    offer_requirements,
    schedule_items,
)


def test_offre_vide_rend_des_listes_vides_sans_lever():
    assert offer_requirements({}) == {kind: [] for kind in KINDS}
    assert offer_requirements({"competences": "n'importe quoi", "permis": [None, 3]})[KIND_SKILL] == []


def test_competence_cle_par_code_exigence_lue():
    payload = {
        "competences": [
            {"code": "121375", "libelle": "Développer une application", "exigence": "E"},
            {"code": "121375", "libelle": "Développer une application", "exigence": "S"},
            {"libelle": "  Tester   un logiciel ", "exigence": "S"},
            {"code": "1", "libelle": ""},
        ]
    }
    assert offer_requirements(payload)[KIND_SKILL] == [
        {"key": "121375", "label": "Développer une application", "required": True},
        {"key": "tester un logiciel", "label": "Tester un logiciel", "required": False},
    ]


def test_qualites_permis_langues_cle_par_libelle_plie():
    payload = {
        "qualitesProfessionnelles": [{"libelle": "Autonomie", "description": "…"}, {"libelle": "AUTONOMIE"}],
        "permis": [{"libelle": "B - Véhicule léger", "exigence": "E"}],
        "langues": [{"libelle": "Anglais", "exigence": "S"}],
    }
    result = offer_requirements(payload)
    assert result[KIND_QUALITY] == [{"key": "autonomie", "label": "Autonomie", "required": False}]
    assert result[KIND_LICENCE] == [{"key": "b vehicule leger", "label": "B - Véhicule léger", "required": True}]
    assert result[KIND_LANGUAGE] == [{"key": "anglais", "label": "Anglais", "required": False}]


def test_horaires_lignes_apres_la_duree_sans_points_de_suspension():
    assert schedule_items("35H/semaine\nTravail posté (2x8, 3x8, 5x8, etc.)...") == [
        {"key": "travail poste 2x8 3x8 5x8 etc", "label": "Travail posté (2x8, 3x8, 5x8, etc.)", "required": False}
    ]
    assert schedule_items("35H/semaine\\nTravail en journée")[0]["label"] == "Travail en journée"
    assert schedule_items("35H/semaine") == []
    assert schedule_items(None) == []


def test_experience_selon_le_code():
    assert experience_items("D") == [{"key": "beginner", "label": "Débutant accepté", "required": False}]
    assert experience_items("E")[0] == {"key": "required", "label": "Expérience exigée", "required": True}
    assert experience_items("X") == []
    assert offer_requirements({"experienceExige": "S"})[KIND_EXPERIENCE][0]["key"] == "wanted"
