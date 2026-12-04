"""Tests for /api/runtime-policy endpoint."""

from __future__ import annotations

import pytest


def test_runtime_policy_true(client, test_state):
    test_state.config.local_generations_mode = "unsupported"

    response = client.get("/api/runtime-policy")
    assert response.status_code == 200
    assert response.json() == {"force_api_generations": True, "krea2_enabled": False}


def test_runtime_policy_false(client, test_state):
    test_state.config.local_generations_mode = "full_models_loading"

    response = client.get("/api/runtime-policy")
    assert response.status_code == 200
    assert response.json() == {"force_api_generations": False, "krea2_enabled": False}


@pytest.mark.parametrize(("flag", "value"), [("dev_mode", True), ("krea2_unlocked", True)])
def test_runtime_policy_reports_krea2_enabled(client, test_state, flag, value):
    setattr(test_state.config, flag, value)

    response = client.get("/api/runtime-policy")
    assert response.json()["krea2_enabled"] is True
