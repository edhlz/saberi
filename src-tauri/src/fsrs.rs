//! Spaced repetition with FSRS-5 (Free Spaced Repetition Scheduler).
//!
//! Each proposition in the knowledge graph has a memory state: stability (days
//! until recall probability falls to 90%) and difficulty (1 to 10). A review
//! rates recall from 1 (forgot) to 4 (easy); the state is updated and the next
//! review lands when predicted recall reaches the desired retention.
//! Day granularity: same-day repeats don't change the schedule much, which
//! suits propositions learned in a tutoring session.

use serde::Serialize;

/// FSRS-5 default parameters, fitted by the FSRS project on a large review dataset.
const W: [f64; 19] = [
    0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605,
    2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY: f64 = -0.5;
const FACTOR: f64 = 19.0 / 81.0;
pub const DAY_MS: i64 = 86_400_000;
const MAX_INTERVAL_DAYS: f64 = 36_500.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Memory {
    pub stability: f64,
    pub difficulty: f64,
}

/// Probability of recall after `days` with the given stability.
pub fn retrievability(days: f64, stability: f64) -> f64 {
    (1.0 + FACTOR * days.max(0.0) / stability).powf(DECAY)
}

/// Days until recall probability drops to `retention`.
pub fn interval_days(stability: f64, retention: f64) -> f64 {
    let i = stability / FACTOR * (retention.powf(1.0 / DECAY) - 1.0);
    i.round().clamp(1.0, MAX_INTERVAL_DAYS)
}

fn init_difficulty(rating: u8) -> f64 {
    W[4] - (W[5] * (rating as f64 - 1.0)).exp() + 1.0
}

/// State after the first time a proposition is seen.
pub fn first(rating: u8) -> Memory {
    let r = rating.clamp(1, 4);
    Memory { stability: W[r as usize - 1], difficulty: init_difficulty(r).clamp(1.0, 10.0) }
}

/// State after a review `days` after the previous one.
pub fn next(m: Memory, days: f64, rating: u8) -> Memory {
    let g = rating.clamp(1, 4) as f64;
    let r = retrievability(days, m.stability);

    // Difficulty moves toward the rating, damped near the extremes, with a pull back to the default.
    let delta = -W[6] * (g - 3.0);
    let d = m.difficulty + delta * (10.0 - m.difficulty) / 9.0;
    let difficulty = (W[7] * init_difficulty(4) + (1.0 - W[7]) * d).clamp(1.0, 10.0);

    let stability = if g == 1.0 {
        let s = W[11] * m.difficulty.powf(-W[12]) * ((m.stability + 1.0).powf(W[13]) - 1.0) * (W[14] * (1.0 - r)).exp();
        s.min(m.stability)
    } else {
        let hard = if g == 2.0 { W[15] } else { 1.0 };
        let easy = if g == 4.0 { W[16] } else { 1.0 };
        m.stability
            * (W[8].exp() * (11.0 - m.difficulty) * m.stability.powf(-W[9]) * ((W[10] * (1.0 - r)).exp() - 1.0) * hard * easy
                + 1.0)
    };
    Memory { stability: stability.max(0.1), difficulty }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interval_matches_stability_at_ninety_percent() {
        assert_eq!(interval_days(10.0, 0.9), 10.0);
        assert!((retrievability(10.0, 10.0) - 0.9).abs() < 1e-9);
        assert!(interval_days(10.0, 0.95) < 10.0);
    }

    #[test]
    fn ratings_order_the_next_interval() {
        let m = first(3);
        let days = interval_days(m.stability, 0.9);
        let ivl = |g| interval_days(next(m, days, g).stability, 0.9);
        assert!(ivl(1) < ivl(2) && ivl(2) < ivl(3) && ivl(3) < ivl(4), "{} {} {} {}", ivl(1), ivl(2), ivl(3), ivl(4));
        // Forgetting never raises stability; succeeding on time always does.
        assert!(next(m, days, 1).stability <= m.stability);
        assert!(next(m, days, 3).stability > m.stability);
        // Easy lowers difficulty, forgetting raises it.
        assert!(next(m, days, 4).difficulty < m.difficulty && next(m, days, 1).difficulty > m.difficulty);
    }

    #[test]
    fn repeated_success_spreads_reviews_out() {
        let mut m = first(3);
        let mut last = 0.0;
        for _ in 0..5 {
            let d = interval_days(m.stability, 0.9);
            assert!(d > last);
            last = d;
            m = next(m, d, 3);
        }
        assert!(last > 30.0, "after five good reviews the gap should be over a month, got {last}");
    }
}
