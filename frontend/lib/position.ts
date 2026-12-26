/** Request a fresh fix only in response to explicit location sharing. */
export function locate() {
  return new Promise<GeolocationCoordinates>((resolve, reject) => {
    if (!window.isSecureContext || !navigator.geolocation) {
      reject(new Error("Open the HTTPS link in your browser to use location."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords, timestamp }) => {
        if (timestamp < Date.now() - 30000)
          reject(new Error("Location is out of date. Please try again."));
        else resolve(coords);
      },
      (error) =>
        reject(
          new Error(
            error.code === 1
              ? "Location is blocked. Open this page in its own tab and allow location access."
              : "No GPS fix. Check your device location settings and try again.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  });
}
