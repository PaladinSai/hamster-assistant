//! 商店「已购买」勾选（存 user.sqlite，UTC 周一重置）。

use std::path::Path;

use chrono::{Datelike, Utc, Weekday};

use crate::db::{self, open_user};

use super::types::{ShopPurchasedPrefs, SETTING_SHOP_PURCHASED};

pub fn get_shop_purchased(data_dir: &Path) -> Result<ShopPurchasedPrefs, String> {
    db::init_databases(data_dir)?;
    let user = open_user(&db::user_path(data_dir))?;
    Ok(effective(read_prefs(&user)?))
}

pub fn set_shop_purchased(
    data_dir: &Path,
    prefs: ShopPurchasedPrefs,
) -> Result<ShopPurchasedPrefs, String> {
    db::init_databases(data_dir)?;
    let user = open_user(&db::user_path(data_dir))?;
    let clean = sanitize(prefs);
    write_prefs(&user, &clean)?;
    Ok(effective(clean))
}

fn utc_week_monday_key() -> String {
    let today = Utc::now().date_naive();
    let monday = today - chrono::Duration::days(today.weekday().num_days_from_monday() as i64);
    debug_assert_eq!(monday.weekday(), Weekday::Mon);
    monday.format("%Y-%m-%d").to_string()
}

/// 按当前 UTC 周折叠过期勾选（读时生效，不强制回写）。
fn effective(mut prefs: ShopPurchasedPrefs) -> ShopPurchasedPrefs {
    let week = utc_week_monday_key();
    if prefs.week_key != week {
        prefs.week_key = week;
        prefs.purchased.clear();
    } else {
        prefs
            .purchased
            .retain(|id, bought| *bought && !id.is_empty() && !id.contains("::"));
    }
    prefs
}

fn sanitize(mut prefs: ShopPurchasedPrefs) -> ShopPurchasedPrefs {
    prefs.week_key = utc_week_monday_key();
    // 只留整店 key；丢掉旧版「shopId::品名」条目与 false
    prefs
        .purchased
        .retain(|id, bought| *bought && !id.is_empty() && !id.contains("::"));
    prefs
}

fn read_prefs(user: &rusqlite::Connection) -> Result<ShopPurchasedPrefs, String> {
    let Some(json) = db::get_setting(user, SETTING_SHOP_PURCHASED)? else {
        return Ok(ShopPurchasedPrefs::default());
    };
    serde_json::from_str(&json).map_err(|e| format!("解析商店已购买勾选失败: {e}"))
}

fn write_prefs(user: &rusqlite::Connection, prefs: &ShopPurchasedPrefs) -> Result<(), String> {
    let json = serde_json::to_string(prefs).map_err(|e| e.to_string())?;
    db::set_setting(user, SETTING_SHOP_PURCHASED, &json)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_keeps_shop_drops_false_and_legacy_item_keys() {
        let mut prefs = ShopPurchasedPrefs::default();
        prefs.purchased.insert("teshin".into(), true);
        prefs.purchased.insert("bird3".into(), false);
        prefs.purchased.insert("teshin::裂罅破解器".into(), true);
        let clean = sanitize(prefs);
        assert_eq!(clean.purchased.get("teshin"), Some(&true));
        assert!(!clean.purchased.contains_key("bird3"));
        assert!(!clean.purchased.contains_key("teshin::裂罅破解器"));
        assert_eq!(clean.week_key, utc_week_monday_key());
    }

    #[test]
    fn effective_clears_stale_week() {
        let mut prefs = ShopPurchasedPrefs {
            week_key: "2000-01-01".into(),
            ..Default::default()
        };
        prefs.purchased.insert("bird3".into(), true);
        let eff = effective(prefs);
        assert!(eff.purchased.is_empty());
        assert_eq!(eff.week_key, utc_week_monday_key());
    }
}
