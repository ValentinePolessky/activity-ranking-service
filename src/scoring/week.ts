import { scoreIndoor, scoreOutdoor, scoreSkiing, scoreSurfing } from './days.ts';
import { BEST_DAYS_PER_WEEK } from './thresholds.ts';
import type { Activity, DayScore, UnavailableReason, WeatherDay } from './types.ts';

/** Weather from one source, or why there is none. */
export type SourceWeather = { days: WeatherDay[] } | { unavailable: UnavailableReason };

export interface WeekWeather {
  /** The days to rank, in order. The other sources are matched to these dates. */
  town: WeatherDay[];
  skiGround: SourceWeather;
  sea: SourceWeather;
}

export interface ActivityScore {
  activity: Activity;
  score: number | null;
  unavailableReason: UnavailableReason | null;
  days: DayScore[];
}

/** Ranks all four activities, best first, with those that have no score last. */
export function rankWeek({ town, skiGround, sea }: WeekWeather): ActivityScore[] {
  const outdoor = town.map(scoreOutdoor);
  const indoor = town.map((day, index) => scoreIndoor(day, outdoor[index]!));

  // Sorting is stable, so this order also settles ties.
  const activities: ActivityScore[] = [
    summarise('OUTDOOR_SIGHTSEEING', outdoor),
    summarise('INDOOR_SIGHTSEEING', indoor),
    fromSource('SKIING', skiGround, town, (day) => scoreSkiing(day)),
    fromSource('SURFING', sea, town, scoreSurfing),
  ];
  return activities.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

function fromSource(
  activity: Activity,
  source: SourceWeather,
  town: WeatherDay[],
  score: (day: WeatherDay, townDay: WeatherDay) => DayScore,
): ActivityScore {
  if ('unavailable' in source) {
    return { activity, score: null, unavailableReason: source.unavailable, days: [] };
  }
  const byDate = new Map(source.days.map((day) => [day.date, day]));
  const days = town.map((townDay): DayScore => {
    const day = byDate.get(townDay.date);
    return day
      ? score(day, townDay)
      : { date: townDay.date, score: null, reasons: [], conditions: {} };
  });
  return summarise(activity, days);
}

function summarise(activity: Activity, days: DayScore[]): ActivityScore {
  const score = weeklyScore(days.map((day) => day.score));
  return { activity, score, unavailableReason: score === null ? 'DATA_UNAVAILABLE' : null, days };
}

/** The average of the best days: people pick the good days of a week, not all seven. */
export function weeklyScore(scores: (number | null)[]): number | null {
  const best = scores
    .filter((score) => score !== null)
    .sort((a, b) => b - a)
    .slice(0, BEST_DAYS_PER_WEEK);
  if (best.length < BEST_DAYS_PER_WEEK) return null;
  return Math.round(best.reduce((sum, score) => sum + score, 0) / best.length);
}
