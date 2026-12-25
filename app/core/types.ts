export type PassengerCategory = 'regular' | 'student' | 'senior' | 'pwd';

export type ThemeMode = 'auto' | 'light' | 'dark';

export type LangCode = 'en' | 'fil';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface GpsFix extends GeoPoint {
  accuracy: number;
  speedKph: number;
  heading: number | null;
  timestamp: number;
}

export interface RouteRecord {
  id: string;
  name: string;
  description?: string | null;
  color_code?: string | null;
  operating_hours?: string | null;
  coordinates: GeoPoint[];
  route1_variant?: string | null;
  route1_activated_at?: string | null;
  geometry_source_url?: string | null;
  geometry_verified_at?: string | null;
  is_archived?: boolean;
  is_coming_soon?: boolean;
}

export interface StopRecord extends GeoPoint {
  id: string;
  route_id: string;
  name: string;
  sequence_order: number;
  geofence_radius_meters: number;
  passenger_use?: 'board' | 'alight' | 'both' | null;
  landmark_desc?: string | null;
  boarding_side?: string | null;
  travel_direction?: string | null;
  entrance_instructions?: string | null;
  is_well_lit?: boolean;
  cctv_monitored?: boolean;
  is_active?: boolean;
  location_source_url?: string | null;
  location_verified_at?: string | null;
}

export interface FareBracket {
  up_to_km: number;
  regular: number;
  discounted: number;
  old_regular?: number;
  old_discounted?: number;
  oldRegular?: number;
  oldDiscounted?: number;
}

export interface FareMatrixRecord {
  id: string;
  route_id: string;
  effective_from: string;
  effective_to?: string | null;
  currency: string;
  source_url: string;
  verified_at: string;
  brackets: FareBracket[];
}

export interface LiveVehicle extends GeoPoint {
  id: string;
  route_id: string;
  body_number: string;
  plate_number: string;
  passenger_count: number;
  max_capacity: number;
  speed: number;
  speed_kph?: number;
  heading: number | null;
  accuracy: number | null;
  recorded_at: string;
  driver_id?: string | null;
  driver_name?: string | null;
  shift_started_at?: string | null;
}

export interface StaleActiveShift {
  id: string;
  route_id: string;
  body_number: string;
  plate_number: string;
  driver_id: string | null;
  driver_name: string | null;
  shift_started_at: string | null;
}

export type SpeedState = 'stopped' | 'cruising' | 'caution' | 'overspeed';

export type SignalFreshness = 'live' | 'weak' | 'stale';

export interface TrailPoint extends GeoPoint {
  speedKph: number;
  heading: number | null;
  accuracy: number | null;
  timestamp: number;
}

export interface TrackedVehicleTelemetry extends LiveVehicle {
  speedState: SpeedState;
  speedGaugePct: number;
  peakSpeedKph: number;
  headingDeg: number | null;
  compassLabel: string | null;
  nearestStop: StopRecord | null;
  nearestStopMeters: number | null;
  corridorPlaceLabel: string;
  streetSegment: string | null;
  signalFreshness: SignalFreshness;
  ageSeconds: number;
  trail: TrailPoint[];
}

export interface FareQuoteResult {
  payable: number;
  regular: number;
  discountSaved: number;
  distanceKm: number;
  bracketKm: number;
  category: PassengerCategory;
  effectiveFrom: string;
  sourceUrl: string;
}

export interface WalkSaveTip {
  kind: 'walk_origin' | 'walk_dest';
  alternateStop: StopRecord;
  walkMeters: number;
  newDistanceKm: number;
  newPayable: number;
  pesoSaved: number;
}

export interface GeofenceAlert {
  inUnauthorizedCorridor: boolean;
  distanceToCorridorMeters: number;
  nearestLegalStop: StopRecord | null;
  walkToLegalStopMeters: number;
}

export interface ActiveRideLink {
  vehicleId: string | null;
  bodyNumber: string;
  plateNumber: string;
  autoDetected: boolean;
  linkedAt: number | string;
}

export interface TrustedContact {
  id?: string;
  user_id?: string;
  contact_name: string;
  phone_number: string;
  preset_message?: string | null;
}

export interface UserProfile {
  id: string;
  email?: string | null;
  role: string;
  status: string;
  is_admin: boolean;
  is_approved?: boolean;
  full_name: string | null;
  created_at?: string;
}

export interface IncidentRecord {
  id: string;
  incident_type: string;
  status: string;
  created_at: string;
  captured_at?: string | null;
  status_updated_at?: string | null;
  latitude: number;
  longitude: number;
  gps_accuracy_meters?: number | null;
  vehicle_id?: string | null;
  vehicle_body_number?: string | null;
  vehicle_plate?: string | null;
  notes?: string | null;
}

export interface SpeedEventRecord {
  id: string;
  vehicle_id?: string | null;
  driver_id?: string | null;
  route_id?: string | null;
  body_number?: string | null;
  plate_number?: string | null;
  policy_type?: string | null;
  zone_label?: string | null;
  speed_kph: number;
  limit_kph: number;
  score_deduction: number;
  latitude?: number | null;
  longitude?: number | null;
  created_at: string;
}

export interface TripViolationRecord {
  id: string;
  vehicle_id?: string | null;
  driver_id?: string | null;
  route_id?: string | null;
  body_number?: string | null;
  plate_number?: string | null;
  reason: string;
  missed_stops: string[];
  last_latitude?: number | null;
  last_longitude?: number | null;
  status: string;
  auto_confirmed?: boolean;
  reviewed_at?: string | null;
  created_at: string;
}

export interface DriverScorecard {
  driverId: string;
  driverName: string;
  email?: string | null;
  status: string;
  score: number;
  speedEventCount: number;
  speedDeductions: number;
  confirmedTripCuts: number;
  pendingTripCuts: number;
  tripCutDeductions: number;
  totalDeductions: number;
}
