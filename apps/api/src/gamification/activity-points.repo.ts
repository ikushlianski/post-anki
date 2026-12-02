import { sql } from "drizzle-orm";
import { getDb, type DbExecutor } from "../db/client.js";

interface LocalDay {
  day: string;
  timeZone: string;
}

export async function readActivityPoints(
  db: DbExecutor = getDb(),
  localDay?: LocalDay,
): Promise<{ total: number; today: number }> {
  const earnedToday = localDay
    ? sql`coalesce(sum(points) filter (where awarded_day = ${localDay.day}), 0)::int`
    : sql`0::int`;
  const localDate = localDay
    ? sql`to_char(awarded_at at time zone ${localDay.timeZone}, 'YYYY-MM-DD')`
    : sql`null::text`;
  const result = await db.execute<{ total: number; today: number }>(sql`
    with activity as (
      select min(created_at) as awarded_at
      from knowledge_bit_feedback
      where verdict in ('approved', 'rejected')
      group by knowledge_bit_id

      union all

      select session.completed_at
      from socratic_sessions session
      where session.status = 'completed' and session.completed_at is not null
        and exists (
          select 1 from socratic_turns turn
          where turn.session_id = session.id and turn.answered_at is not null
        )

      union all

      select completed_at
      from probe_sessions
      where status = 'completed' and completed_at is not null and answered > 0
        and (mode <> 'exam' or answered >= total)
    ),
    scores as (
      select 1 as points, ${localDate} as awarded_day from activity
      union all
      select points, awarded_day from review_point_events where voided_at is null
    )
    select coalesce(sum(points), 0)::int as total, ${earnedToday} as today
    from scores
  `);

  return result.rows[0] ?? { total: 0, today: 0 };
}
