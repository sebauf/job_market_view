from datetime import datetime, timedelta

from conftest import FakeOfferApi, make_offer, offers_spread

from src.collect.scan import scan_slices
from src.collect.slicing import Slice

T0 = datetime(2026, 11, 1)
T1 = datetime(2026, 12, 1)


def collect(api, roots, departements=None):
    seen = []
    progress = scan_slices(api, roots, departements or api.departements(), seen.extend)
    return {offer["id"] for offer in seen}, progress


def test_lit_tout_un_stock_superieur_au_plafond_d_une_recherche():
    offers = offers_spread(4000, T0, timedelta(minutes=10))
    ids, progress = collect(FakeOfferApi(offers), [Slice(T0, T1)])
    assert ids == {offer["id"] for offer in offers}
    assert not progress.failed_slices and not progress.truncated_slices


def test_seconde_saturee_repartie_par_departement():
    same_second = T0 + timedelta(days=3)
    offers = [make_offer(f"P{i}", same_second, "75") for i in range(900)]
    offers += [make_offer(f"M{i}", same_second, "13") for i in range(900)]
    ids, progress = collect(FakeOfferApi(offers, departements=["75", "13"]), [Slice(T0, T1)])
    assert len(ids) == 1800
    assert not progress.truncated_slices


def test_departement_sature_dans_une_seconde_est_signale_tronque():
    same_second = T0 + timedelta(days=3)
    offers = [make_offer(f"P{i}", same_second, "75") for i in range(1500)]
    ids, progress = collect(FakeOfferApi(offers, departements=["75"]), [Slice(T0, T1)])
    assert len(ids) == 1150
    # La seconde saturée touche deux tranches d'une seconde (bornes partagées) :
    # chacune est signalée.
    assert progress.truncated_slices
    assert {entry["total"] for entry in progress.truncated_slices} == {1500}


def test_tranche_en_echec_notee_et_balayage_poursuivi():
    offers = offers_spread(10, T0, timedelta(days=1)) + offers_spread(10, T1, timedelta(hours=1), "13", prefix="S")
    failing = {Slice(T0, T1).filters()["minCreationDate"]}
    second_root = Slice(T1, T1 + timedelta(days=1))
    ids, progress = collect(FakeOfferApi(offers, failing=failing), [Slice(T0, T1), second_root])
    assert len(progress.failed_slices) == 1
    assert progress.failed_slices[0]["filters"]["minCreationDate"] == "2026-11-01T00:00:00Z"
    assert len(ids) == 10
