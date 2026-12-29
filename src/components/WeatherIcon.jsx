import { Sun, CloudSun, Cloud, CloudFog, CloudDrizzle, CloudRain, CloudSnow, Snowflake, CloudLightning, CloudHail } from 'lucide-react'

// Open-Meteo WMO weather code to a drawn icon. One mapping for the badge on a
// task row and the forecast strip, so the two can't drift apart.
const WMO_ICON = {
  0: Sun, 1: CloudSun, 2: CloudSun, 3: Cloud,
  45: CloudFog, 48: CloudFog,
  51: CloudDrizzle, 53: CloudDrizzle, 55: CloudDrizzle,
  56: CloudHail, 57: CloudHail,
  61: CloudRain, 63: CloudRain, 65: CloudRain,
  66: CloudHail, 67: CloudHail,
  71: CloudSnow, 73: Snowflake, 75: Snowflake, 77: Snowflake,
  80: CloudDrizzle, 81: CloudDrizzle, 82: CloudLightning,
  85: CloudSnow, 86: Snowflake,
  95: CloudLightning, 96: CloudLightning, 99: CloudLightning,
}

export default function WeatherIcon({ code, size = 14 }) {
  const Icon = WMO_ICON[code]
  if (!Icon) return null
  return <Icon size={size} strokeWidth={2} aria-hidden="true" />
}
