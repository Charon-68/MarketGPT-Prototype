"""Synthetic daily FX rates and currency conversion (ADR-009).

The rates are SYNTHETIC (a seeded random walk), clearly labelled as such in `dim_fx_daily`.
They are internally consistent on purpose:
- USD/INR and GBP/USD each follow an independent random walk (daily log-return sd 0.3%).
- AED is pegged to USD at 3.6725 in real life, so AED/INR is derived from USD/INR rather than
  walked independently. That gives AED/INR ≈ 22.7 and GBP/INR ≈ 106 without arbitrage gaps.

Conversion uses the rate for the row's date; if a date is outside the table (e.g. an uploaded
file from another period) we fall back to the nearest available rate and flag the row.
"""
from __future__ import annotations

import hashlib
from datetime import date

import numpy as np
import pandas as pd

AED_PER_USD = 3.6725  # the real-world peg
BASE_RATES = {("USD", "INR"): 83.5, ("GBP", "USD"): 1.27}
DAILY_VOL = 0.003
FX_SOURCE = "synthetic_random_walk_seed42"


def _rng(seed: int, key: str) -> np.random.Generator:
    digest = int(hashlib.md5(key.encode()).hexdigest()[:8], 16)
    return np.random.default_rng([seed, digest])


def generate_fx_daily(start: date, end: date, seed: int = 42) -> pd.DataFrame:
    """Return dim_fx_daily rows (date, from_ccy, to_ccy, rate, source) for every day.

    The walk is mean-reverting (Ornstein-Uhlenbeck-ish) so 90 days never drift far from the
    anchor rates in DATA_SPEC §5.
    """
    dates = pd.date_range(start, end, freq="D")
    walks: dict[tuple[str, str], np.ndarray] = {}
    for (src, dst), anchor in BASE_RATES.items():
        rng = _rng(seed, f"fx:{src}{dst}")
        log_anchor = np.log(anchor)
        x = np.empty(len(dates))
        x[0] = log_anchor
        shocks = rng.normal(0.0, DAILY_VOL, len(dates))
        for i in range(1, len(dates)):
            x[i] = x[i - 1] + 0.05 * (log_anchor - x[i - 1]) + shocks[i]
        walks[(src, dst)] = np.exp(x)

    usd_inr = walks[("USD", "INR")]
    gbp_usd = walks[("GBP", "USD")]
    series = {
        ("USD", "INR"): usd_inr,
        ("GBP", "USD"): gbp_usd,
        ("AED", "INR"): usd_inr / AED_PER_USD,
        ("GBP", "INR"): gbp_usd * usd_inr,
    }
    frames = [
        pd.DataFrame({"date": dates, "from_ccy": s, "to_ccy": d, "rate": np.round(r, 6)})
        for (s, d), r in series.items()
    ]
    out = pd.concat(frames, ignore_index=True)
    out["source"] = FX_SOURCE
    return out.sort_values(["date", "from_ccy", "to_ccy"], ignore_index=True)


class FxTable:
    """Vectorised lookup of native → reporting rates from a dim_fx_daily frame."""

    def __init__(self, fx_daily: pd.DataFrame):
        fx = fx_daily[["date", "from_ccy", "to_ccy", "rate"]].copy()
        fx["date"] = pd.to_datetime(fx["date"]).astype("datetime64[us]")
        inverse = fx.rename(columns={"from_ccy": "to_ccy", "to_ccy": "from_ccy"})
        inverse = inverse.assign(rate=1.0 / inverse["rate"])
        self._fx = pd.concat([fx, inverse], ignore_index=True).sort_values("date")
        self.min_date = self._fx["date"].min()
        self.max_date = self._fx["date"].max()

    def pairs(self) -> set[tuple[str, str]]:
        return set(zip(self._fx["from_ccy"], self._fx["to_ccy"], strict=True))

    def rates(self, dates: pd.Series, from_ccy: str, to_ccy: str) -> tuple[pd.Series, pd.Series]:
        """Return (rate, used_fallback) aligned to `dates`.

        `used_fallback` is True where the exact date was missing and the nearest rate was used.
        Raises KeyError for a currency pair we have no rates for at all.
        """
        idx = dates.index
        if from_ccy == to_ccy:
            return pd.Series(1.0, index=idx), pd.Series(False, index=idx)
        table = self._fx[(self._fx["from_ccy"] == from_ccy) & (self._fx["to_ccy"] == to_ccy)]
        if table.empty:
            raise KeyError(f"no FX rates for {from_ccy}->{to_ccy}")
        left = pd.DataFrame({"date": pd.to_datetime(dates).astype("datetime64[us]").values,
                             "_pos": np.arange(len(dates))})
        merged = pd.merge_asof(
            left.sort_values("date"), table[["date", "rate"]], on="date", direction="nearest"
        ).sort_values("_pos")
        exact = left.sort_values("date").merge(table[["date"]], on="date", how="left",
                                                indicator=True).sort_values("_pos")
        rate = pd.Series(merged["rate"].to_numpy(), index=idx)
        fallback = pd.Series((exact["_merge"] != "both").to_numpy(), index=idx)
        return rate, fallback


_DEFAULT: FxTable | None = None


def default_fx_table() -> FxTable:
    """The FX table the warehouse is built with (deterministic, so safe to recompute)."""
    global _DEFAULT
    if _DEFAULT is None:
        from app.pipeline.generate import END, SEED, START

        _DEFAULT = FxTable(generate_fx_daily(START, END, SEED))
    return _DEFAULT
