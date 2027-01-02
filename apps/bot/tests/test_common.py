import asyncio
import os
import sys
from datetime import date, datetime, timezone

import httpx

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from api_client import UserAPIClient  # noqa: E402
from handlers.common import get_base_currency, user_today  # noqa: E402


def _user_client(handler):
    http = httpx.AsyncClient(base_url="http://api:8080", transport=httpx.MockTransport(handler))
    return UserAPIClient(http, "jwt")


def test_base_currency_comes_from_profile():
    def handler(request):
        assert request.url.path == "/api/v1/profile"
        return httpx.Response(200, json={"user": {"base_currency": "USD"}})

    async def run():
        return await get_base_currency(_user_client(handler))

    assert asyncio.run(run()) == "USD"


def test_base_currency_falls_back_to_myr_when_profile_fails():
    async def run():
        return await get_base_currency(_user_client(lambda r: httpx.Response(500)))

    assert asyncio.run(run()) == "MYR"


def test_user_today_is_the_day_the_api_sent():
    assert user_today({"today": "2027-01-01"}) == date(2027, 1, 1)


def test_user_today_falls_back_to_the_utc_day():
    for user_data in ({}, {"today": None}, {"today": "soon"}):
        before = datetime.now(timezone.utc).date()
        assert before <= user_today(user_data) <= datetime.now(timezone.utc).date()
