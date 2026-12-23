"""Local file storage tests."""

import pytest

from src.adapters.storage.local_fs import LocalFileStore


def test_put_get_exists(tmp_path):
    store = LocalFileStore(tmp_path / "store")
    key = store.put("pan card.jpeg", b"image-bytes")
    assert key.endswith("pan_card.jpeg")
    assert store.exists(key)
    assert store.get(key) == b"image-bytes"
    assert not store.exists("missing.bin")


def test_put_sanitises_path_components(tmp_path):
    root = tmp_path / "store"
    store = LocalFileStore(root)
    key = store.put("..\\..\\evil.txt", b"data")
    assert ".." not in key and "/" not in key and "\\" not in key
    assert store.get(key) == b"data"
    assert (root / key).resolve().is_relative_to(root.resolve())


def test_put_generates_unique_keys(tmp_path):
    store = LocalFileStore(tmp_path / "store")
    a = store.put("same.txt", b"one")
    b = store.put("same.txt", b"two")
    assert a != b
    assert store.get(a) == b"one" and store.get(b) == b"two"


def test_get_missing_and_traversal_rejected(tmp_path):
    store = LocalFileStore(tmp_path / "store")
    store.put("ok.txt", b"x")
    with pytest.raises(FileNotFoundError):
        store.get("missing.txt")
    with pytest.raises(ValueError):
        store.get("../outside.txt")
    with pytest.raises(ValueError):
        store.get("/absolute/path.txt")


def test_check_reports_writable_store(tmp_path):
    assert LocalFileStore(tmp_path / "store").check() is True
