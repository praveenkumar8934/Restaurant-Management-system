/**
 * Computes the great-circle distance in meters between two WGS-84 coordinates using the Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface GeofenceCheckResult {
  allowed: boolean;
  requiresLocation?: boolean;
  outOfRange?: boolean;
  distanceMeters?: number;
  allowedRadiusMeters: number;
  reason?: string;
}

export function checkRestaurantGeofence(params: {
  restaurantName: string;
  gpsGuardEnabled: boolean;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  gpsRadiusMeters: number;
  customerLatitude?: number;
  customerLongitude?: number;
}): GeofenceCheckResult {
  const radius = Math.max(20, params.gpsRadiusMeters || 100);

  if (
    !params.gpsGuardEnabled ||
    params.gpsLatitude === null ||
    params.gpsLongitude === null ||
    !Number.isFinite(params.gpsLatitude) ||
    !Number.isFinite(params.gpsLongitude)
  ) {
    return { allowed: true, allowedRadiusMeters: radius };
  }

  if (
    typeof params.customerLatitude !== "number" ||
    typeof params.customerLongitude !== "number" ||
    !Number.isFinite(params.customerLatitude) ||
    !Number.isFinite(params.customerLongitude)
  ) {
    return {
      allowed: false,
      requiresLocation: true,
      allowedRadiusMeters: radius,
      reason: `Location access is required to verify you are inside ${params.restaurantName} before placing an order.`,
    };
  }

  const distance = Math.round(
    haversineDistanceMeters(
      params.gpsLatitude,
      params.gpsLongitude,
      params.customerLatitude,
      params.customerLongitude
    )
  );

  if (distance > radius) {
    return {
      allowed: false,
      outOfRange: true,
      distanceMeters: distance,
      allowedRadiusMeters: radius,
      reason: `You are ~${distance}m away from ${params.restaurantName}. Orders can only be placed within ${radius}m inside the restaurant.`,
    };
  }

  return {
    allowed: true,
    distanceMeters: distance,
    allowedRadiusMeters: radius,
  };
}
