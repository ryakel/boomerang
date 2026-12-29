import { memo } from 'react'
import WeatherIcon from './WeatherIcon'

// Open-Meteo WMO weather code to a human label; the icon comes from WeatherIcon.
const WMO_LABEL = {
  0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast',
  45: 'fog', 48: 'icy fog',
  51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  56: 'freezing drizzle', 57: 'freezing drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain',
  66: 'freezing rain', 67: 'freezing rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains',
  80: 'rain showers', 81: 'rain showers', 82: 'heavy showers',
  85: 'snow showers', 86: 'snow showers',
  95: 'thunderstorm', 96: 'thunderstorm', 99: 'thunderstorm',
}

export default memo(function WeatherBadge({ day }) {
  if (!day) return null
  const label = WMO_LABEL[day.weather_code] || 'weather'
  const high = day.temp_max != null ? `${Math.round(day.temp_max)}°` : null
  const title = `${label}${high ? `, ${high}` : ''}${day.precipitation_prob_max != null ? ` · ${day.precipitation_prob_max}% precip` : ''}`
  return (
    <span className="v2-weather-badge" title={title} aria-label={title}>
      <span className="v2-weather-icon"><WeatherIcon code={day.weather_code} size={13} /></span>
      {high && <span className="v2-weather-temp">{high}</span>}
    </span>
  )
})
