import { evaluateBadges, playerLevel } from "@post-anki/core";
import type { GamificationProfile, ReviewPoints } from "@post-anki/shared";
import { localDateString } from "../motivation/motivation-time.js";
import { readMotivationSettings } from "../motivation/motivation-settings.repo.js";
import { readOutcomeBadgeInputs } from "../motivation/motivation-badge-inputs.js";
import { getStreak } from "../streak/streak.service.js";
import type { Tx } from "../shared/merge-lock.js";
import { readActivityPoints } from "./activity-points.repo.js";
import {
  countMasteredCards,
  countReviews,
  countReviewsBySubject,
  type ReviewPointEventRecord,
} from "./review-point-event.repo.js";

export async function reviewPointsForEventInTx(
  tx: Tx,
  event: ReviewPointEventRecord | null,
): Promise<ReviewPoints> {
  const { total: totalPoints } = await readActivityPoints(tx);
  const level = playerLevel(totalPoints).level;

  if (!event) {
    return { awarded: 0, reason: "not_scored", totalPoints, level, leveledUp: false };
  }

  const before = playerLevel(Math.max(0, totalPoints - event.points)).level;

  return {
    awarded: event.points,
    reason: event.reason,
    totalPoints,
    level,
    leveledUp: level > before,
  };
}

export async function getGamificationProfile(now: Date = new Date()): Promise<GamificationProfile> {
  const { timeZone } = await readMotivationSettings();
  const [points, masteredCards, totalReviews, subjectReviews, streak] = await Promise.all([
    readActivityPoints(undefined, { day: localDateString(now, timeZone), timeZone }),
    countMasteredCards(),
    countReviews(),
    countReviewsBySubject(),
    getStreak(),
  ]);

  const achievements = await readOutcomeBadgeInputs();

  return {
    player: playerLevel(points.total),
    todayPoints: points.today,
    streak: { current: streak.currentStreak, longest: streak.longestStreak },
    masteredCards,
    badges: evaluateBadges({
      longestStreak: streak.longestStreak,
      masteredCards,
      totalReviews,
      subjectReviews,
      ...achievements,
    }),
  };
}
