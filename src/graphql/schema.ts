export const typeDefs = /* GraphQL */ `
  type Query {
    "Finds cities and towns by name, so the caller can pick the right one. Names are often ambiguous."
    searchPlaces(name: String!): [Place!]!
    "Ranks the activities for today and the next 6 days, in the place's timezone."
    activityRanking(placeId: ID!): ActivityRanking!
  }

  type Place {
    id: ID!
    name: String!
    region: String
    country: String
    timezone: String!
  }

  type ActivityRanking {
    place: Place!
    "When the oldest forecast used here was fetched, in ISO 8601."
    fetchedAt: String!
    "True when the forecast is 6 hours old or more because Open-Meteo could not be reached."
    isStale: Boolean!
    attribution: String!
    "Always all four, best first. Activities without a score come last."
    activities: [ActivityScore!]!
  }

  type ActivityScore {
    activity: Activity!
    "0 to 100: the average of the best 3 days. Null when there is nothing to score."
    score: Int
    "Set when score is null."
    unavailableReason: UnavailableReason
    days: [DayScore!]!
  }

  type DayScore {
    "Local date at the place, as YYYY-MM-DD."
    date: String!
    "0 to 100. Null when a weather value is missing for this day."
    score: Int
    reasons: [ReasonCode!]!
    conditions: Conditions!
  }

  "The weather behind a score. Only values that matter for the activity are set. Skiing uses nearby high ground."
  type Conditions {
    "WMO weather code."
    weatherCode: Int
    temperatureMaxC: Float
    apparentTemperatureMaxC: Float
    precipitationMm: Float
    windGustMaxKmh: Float
    snowDepthM: Float
    snowfallCm: Float
    "Open-sea height, not the height of the breaking wave."
    waveHeightMaxM: Float
    wavePeriodMaxS: Float
  }

  enum Activity {
    SKIING
    SURFING
    OUTDOOR_SIGHTSEEING
    INDOOR_SIGHTSEEING
  }

  enum UnavailableReason {
    "The place is not near the sea."
    NO_MARINE_DATA
    "The land around the place is too flat for skiing."
    NOT_ENOUGH_RELIEF
    "It may be possible here, but the data is missing right now."
    DATA_UNAVAILABLE
  }

  enum ReasonCode {
    GOOD_CONDITIONS
    LITTLE_SNOW
    TOO_WARM
    TOO_COLD
    TOO_HOT
    STRONG_WIND
    WAVES_TOO_SMALL
    WAVES_TOO_BIG
    SHORT_WAVE_PERIOD
    "Waves of 2.5 m or more. Can appear on a day with a good score."
    EXPERIENCED_SURFERS_ONLY
    RAIN
    THUNDERSTORM
    OVERCAST
    POOR_OUTDOOR_WEATHER
    UNSAFE_TRAVEL
  }
`;
