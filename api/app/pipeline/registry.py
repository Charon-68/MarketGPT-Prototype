"""Master data: the agency's clients and their ad accounts.

This is the "account master" the pipeline trusts over whatever a raw export declares.
In a real agency it would live in a CRM/ops database; here it is a small, typed constant
so the generator, the normalizers and the DQ checks all agree on one source of truth.

Why an account master matters:
- Currency: an ad account's billing currency is fixed when the account is created (Meta and
  Google both require a new account to change it). So if a file *declares* a different
  currency than the master (DATA_SPEC mess case 7), the export is wrong, not the account.
- Timezone: platform "dates" are account-local days. We need the account timezone to detect
  and correct exports that were stamped in UTC (mess case 9).
- Conversion event: each client optimises for a different Meta action (purchase / lead /
  custom store order), so "conversions" must be read from a different `action_type`.
"""
from __future__ import annotations

from dataclasses import dataclass, field

PLATFORMS: tuple[str, ...] = ("meta", "google", "tiktok")


@dataclass(frozen=True)
class Client:
    client_id: str
    name: str
    type: str
    reporting_currency: str
    timezone: str
    goal: str  # "revenue" (ROAS), "leads" (CPA, no revenue) or "orders" (CPA + revenue)
    aov: float | None  # average order value in reporting currency; None for lead-gen
    daily_budget: float  # reporting currency
    platform_shares: dict[str, float] = field(default_factory=dict)
    demand: str = "b2c"  # drives the weekday spend pattern
    has_first_party_orders: bool = False  # do we receive store/POS orders (fct_orders)?

    @property
    def platforms(self) -> list[str]:
        return [p for p in PLATFORMS if p in self.platform_shares]

    @property
    def tracks_revenue(self) -> bool:
        return self.goal != "leads"


@dataclass(frozen=True)
class AdAccount:
    client_id: str
    platform: str
    account_id: str
    currency: str
    timezone: str
    attribution_window: str
    conversion_event: str | None = None  # Meta action_type that counts as a conversion


CLIENTS: dict[str, Client] = {
    c.client_id: c
    for c in [
        Client(
            "lumen", "Lumen Skincare", "Indian D2C e-com", "INR", "Asia/Kolkata", "revenue",
            1400.0, 120_000.0, {"meta": 0.60, "google": 0.30, "tiktok": 0.10},
            demand="b2c", has_first_party_orders=True,
        ),
        Client(
            "northwind", "Northwind SaaS", "US B2B SaaS", "USD", "America/New_York", "leads",
            None, 3_500.0, {"google": 0.70, "meta": 0.30},
            demand="b2b", has_first_party_orders=False,
        ),
        Client(
            "kora", "Kora Streetwear", "UK/US fashion e-com", "USD", "Europe/London", "revenue",
            85.0, 2_800.0, {"tiktok": 0.55, "meta": 0.35, "google": 0.10},
            demand="b2c", has_first_party_orders=True,
        ),
        Client(
            "chaipoint", "Chai Point Local", "Indian MSME cafe chain", "INR", "Asia/Kolkata",
            "orders", 350.0, 9_000.0, {"google": 0.65, "meta": 0.35},
            demand="b2c", has_first_party_orders=True,
        ),
    ]
}

META_ATTRIBUTION = "7d_click_1d_view"
GOOGLE_ATTRIBUTION = "30d_click_dda"
TIKTOK_ATTRIBUTION = "7d_click_1d_view"

ACCOUNTS: dict[tuple[str, str], AdAccount] = {
    (a.client_id, a.platform): a
    for a in [
        AdAccount("lumen", "meta", "act_1042856390117", "INR", "Asia/Kolkata", META_ATTRIBUTION,
                  "offsite_conversion.fb_pixel_purchase"),
        AdAccount("lumen", "google", "4829137560", "INR", "Asia/Kolkata", GOOGLE_ATTRIBUTION),
        # TikTok is not available in India, so Lumen's TikTok spend targets UAE/GCC audiences
        # from an account opened (and billed) in AED with a Dubai timezone. This is the
        # deliberate multi-currency case: AED native spend is converted to INR for reporting.
        AdAccount("lumen", "tiktok", "7301845529016344578", "AED", "Asia/Dubai",
                  TIKTOK_ATTRIBUTION),
        AdAccount("northwind", "google", "6150293847", "USD", "America/New_York",
                  GOOGLE_ATTRIBUTION),
        AdAccount("northwind", "meta", "act_2208419375560", "USD", "America/New_York",
                  META_ATTRIBUTION, "lead"),
        AdAccount("kora", "tiktok", "7294410082736451585", "USD", "Europe/London",
                  TIKTOK_ATTRIBUTION),
        AdAccount("kora", "meta", "act_3317702948861", "USD", "Europe/London", META_ATTRIBUTION,
                  "offsite_conversion.fb_pixel_purchase"),
        AdAccount("kora", "google", "3904718265", "USD", "Europe/London", GOOGLE_ATTRIBUTION),
        AdAccount("chaipoint", "google", "8273640195", "INR", "Asia/Kolkata", GOOGLE_ATTRIBUTION),
        AdAccount("chaipoint", "meta", "act_4459013387724", "INR", "Asia/Kolkata",
                  META_ATTRIBUTION, "offsite_conversion.fb_pixel_custom"),
    ]
}

ACCOUNTS_BY_ID: dict[str, AdAccount] = {a.account_id: a for a in ACCOUNTS.values()}


def client_platform_pairs() -> list[tuple[str, str]]:
    """All (client_id, platform) combinations that have an ad account, in a stable order."""
    return [(c, p) for c in CLIENTS for p in PLATFORMS if (c, p) in ACCOUNTS]


def find_account(client_id: str | None, platform: str, account_id: str | None) -> AdAccount | None:
    """Look up the master account by id first (most reliable), then by client × platform."""
    if account_id:
        acct = ACCOUNTS_BY_ID.get(str(account_id).strip())
        if acct is not None and acct.platform == platform:
            return acct
    if client_id:
        return ACCOUNTS.get((client_id, platform))
    return None
