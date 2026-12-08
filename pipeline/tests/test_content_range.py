from src.france_travail.content_range import parse_total


def test_lit_le_total_apres_la_barre():
    assert parse_total("offres 0-149/48213") == 48213


def test_en_tete_absent_ou_illisible_donne_none():
    assert parse_total(None) is None
    assert parse_total("") is None
    assert parse_total("n'importe quoi") is None
