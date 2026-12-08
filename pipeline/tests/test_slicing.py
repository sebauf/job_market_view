from datetime import datetime, timedelta

from src.collect.slicing import Action, Slice, decide, page_ranges, root_slices

T0 = datetime(2026, 12, 1, 0, 0, 0)


class TestFiltres:
    def test_dates_au_format_de_l_api(self):
        slice_ = Slice(T0, T0 + timedelta(hours=1))
        assert slice_.filters() == {
            "minCreationDate": "2026-12-01T00:00:00Z",
            "maxCreationDate": "2026-12-01T01:00:00Z",
        }

    def test_departement_ajoute_quand_present(self):
        assert Slice(T0, T0, departement="2A").filters()["departement"] == "2A"


class TestDecoupage:
    def test_sous_le_plafond_on_lit(self):
        assert decide(Slice(T0, T0 + timedelta(days=1)), 1150, 1150, []).action is Action.FETCH

    def test_au_dessus_on_coupe_en_deux_moities_qui_se_touchent(self):
        decision = decide(Slice(T0, T0 + timedelta(days=2)), 1151, 1150, [])
        first, second = decision.children
        assert decision.action is Action.SPLIT
        assert (first.start, first.end, second.start, second.end) == (
            T0,
            T0 + timedelta(days=1),
            T0 + timedelta(days=1),
            T0 + timedelta(days=2),
        )

    def test_une_seconde_trop_pleine_se_decoupe_par_departement(self):
        decision = decide(Slice(T0, T0 + timedelta(seconds=1)), 5000, 1150, ["01", "75"])
        assert decision.action is Action.SPLIT
        assert [child.departement for child in decision.children] == ["01", "75"]

    def test_un_departement_d_une_seconde_trop_plein_est_tronque(self):
        slice_ = Slice(T0, T0 + timedelta(seconds=1), departement="75")
        assert decide(slice_, 5000, 1150, ["01", "75"]).action is Action.FETCH_TRUNCATED


class TestFenetresRacines:
    def test_couvrent_toute_la_periode_sans_trou(self):
        now = datetime(2026, 12, 9, 2, 0, 0, 123)
        roots = root_slices(now, timedelta(days=75), timedelta(days=30))
        assert roots[0].start == datetime(2026, 9, 25, 2, 0, 0)
        assert roots[-1].end == datetime(2026, 12, 9, 2, 0, 0)
        assert all(a.end == b.start for a, b in zip(roots, roots[1:]))
        assert len(roots) == 3


class TestPages:
    def test_pages_de_150_jusqu_au_total(self):
        assert page_ranges(320, 150, 1150) == [(0, 149), (150, 299), (300, 319)]

    def test_jamais_au_dela_du_plafond(self):
        assert page_ranges(5000, 150, 1150)[-1] == (1050, 1149)

    def test_aucune_page_pour_zero_offre(self):
        assert page_ranges(0, 150, 1150) == []
