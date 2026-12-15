CREATE TABLE place (
  id                     integer PRIMARY KEY, -- Open-Meteo geocoder ID
  name                   text NOT NULL,
  region                 text,
  country                text,
  latitude               double precision NOT NULL,
  longitude              double precision NOT NULL,
  timezone               text NOT NULL,
  -- Both null until the terrain lookup succeeds.
  ski_ground_elevation_m double precision,
  lowest_elevation_m     double precision,
  CHECK ((ski_ground_elevation_m IS NULL) = (lowest_elevation_m IS NULL))
);

CREATE TABLE forecast_fetch (
  place_id   integer NOT NULL REFERENCES place (id) ON DELETE CASCADE,
  source     text NOT NULL CHECK (source IN ('TOWN', 'SKI_GROUND', 'SEA')),
  fetched_at timestamptz NOT NULL,
  PRIMARY KEY (place_id, source)
);

CREATE TABLE daily_weather (
  place_id                   integer NOT NULL,
  source                     text NOT NULL,
  date                       date NOT NULL, -- local date at the place
  weather_code               integer,
  temperature_max_c          double precision,
  apparent_temperature_max_c double precision,
  precipitation_mm           double precision,
  snowfall_cm                double precision,
  snow_depth_m               double precision,
  wind_gust_max_kmh          double precision,
  sunshine_seconds           double precision,
  daylight_seconds           double precision,
  wave_height_max_m          double precision,
  wave_period_max_s          double precision,
  PRIMARY KEY (place_id, source, date),
  FOREIGN KEY (place_id, source) REFERENCES forecast_fetch ON DELETE CASCADE
);
