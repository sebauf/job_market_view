from datetime import timedelta

from src.maintenance.purge_raw import RAW_RETENTION_DAYS, purge_raw


def test_supprime_seulement_les_versions_trop_anciennes(db, now):
    db.offers_raw.insert_many([
        {"_id": "old", "fetchedAt": now - timedelta(days=RAW_RETENTION_DAYS + 1)},
        {"_id": "recent", "fetchedAt": now - timedelta(days=RAW_RETENTION_DAYS - 1)},
    ])
    db.offers.insert_one({"_id": "A", "fetchedAt": now - timedelta(days=400)})
    assert purge_raw(db, now) == 1
    assert [doc["_id"] for doc in db.offers_raw.find()] == ["recent"]
    assert db.offers.count_documents({}) == 1
