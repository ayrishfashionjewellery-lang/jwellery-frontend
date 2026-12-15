import { commerceApi } from '../commerce/commerceApi.js';

/** Browser location is requested only from an explicit control, never on page load. */
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject({ code: 'UNSUPPORTED', message: 'Location access is not supported by this browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      (error) => {
        const code =
          error.code === error.PERMISSION_DENIED
            ? 'PERMISSION_DENIED'
            : error.code === error.TIMEOUT
              ? 'TIMEOUT'
              : 'UNAVAILABLE';
        reject({
          code,
          message:
            code === 'PERMISSION_DENIED'
              ? 'Location access was not allowed. You can still move the map or enter the address.'
              : 'Your location could not be found. You can still move the map or enter the address.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  });
}

export function searchLocations(query, options) {
  return commerceApi.searchPlaces(query, options);
}

export function reverseGeocode(latitude, longitude, options) {
  return commerceApi.reversePlace(latitude, longitude, options);
}
