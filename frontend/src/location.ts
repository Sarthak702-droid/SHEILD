/** Capture is explicit; neither permissions nor a successful location are assumed. */
export function locationFailure(code?: number): string {
  if (!window.isSecureContext) return 'Location requires HTTPS. Open the secure SHIELD website and retry.';
  if (!navigator.geolocation) return 'This browser does not support location. Use a supported browser or enter a landmark.';
  if (code === 1) return 'Location permission is blocked. Allow location for SHIELD in browser settings and enable device Location Services, then retry. You can also enter a landmark.';
  if (code === 2) return 'Your device could not determine its location. Enable Location Services, check GPS or network reception, and retry outdoors when safe. You can enter a landmark instead.';
  if (code === 3) return 'Location capture timed out. Check GPS or network reception and retry. You can enter a landmark instead.';
  return 'The device returned an invalid location. Retry or enter a landmark.';
}
export const locationOptions: PositionOptions = {timeout: 15000, enableHighAccuracy: true, maximumAge: 0};
