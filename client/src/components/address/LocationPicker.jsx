import { LocateFixed, Minus, Plus, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import {
  getCurrentPosition,
  reverseGeocode,
  searchLocations,
} from '../../services/map/mapService.js';
import { mountLocationMap } from '../../services/map/locationMap.js';
import Button from '../ui/Button.jsx';
import Icon from '../ui/Icon.jsx';

import styles from './address.module.css';

const INDIA = { latitude: 22.5, longitude: 79 };
const defaultServices = { getCurrentPosition, reverseGeocode, searchLocations };

/**
 * Map pin stays in the centre. Moving the map, searching, or using the current-location
 * control updates the suggestion. Nothing is written into the address form until the customer
 * chooses "Use this location". Geolocation is never requested on load.
 */
export default function LocationPicker({
  initial,
  onUseLocation,
  services = defaultServices,
  mapMount = mountLocationMap,
  confirmLabel = 'Use this location',
}) {
  const mapRef = useRef(null);
  const mapApi = useRef(null);
  const searchId = useId();
  const listId = useId();
  const [mapStatus, setMapStatus] = useState('loading');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const [suggestion, setSuggestion] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [locating, setLocating] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState('');
  const [accuracyNotice, setAccuracyNotice] = useState('');
  const hasSavedPin =
    Number.isFinite(Number(initial?.latitude)) && Number.isFinite(Number(initial?.longitude));
  const start = hasSavedPin
    ? { latitude: Number(initial.latitude), longitude: Number(initial.longitude), zoom: 16 }
    : { ...INDIA, zoom: 5 };

  useEffect(() => {
    const node = mapRef.current;
    if (!node) return undefined;
    let active = true;
    let api;
    mapMount(node, {
      latitude: start.latitude,
      longitude: start.longitude,
      zoom: start.zoom,
      onMoveEnd: (latitude, longitude) => {
        if (active) lookup(latitude, longitude);
      },
    }).then(
      (mounted) => {
        if (!active) {
          mounted.destroy();
          return;
        }
        api = mounted;
        mapApi.current = mounted;
        setMapStatus('ready');
      },
      () => active && setMapStatus('unavailable'),
    );
    return () => {
      active = false;
      api?.destroy();
      mapApi.current = null;
    };
    // The map is created once per editor. A new initial pin remounts the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMount]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return undefined;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError('');
      try {
        const found = await services.searchLocations(trimmed);
        setResults(Array.isArray(found) ? found.slice(0, 6) : []);
      } catch {
        setResults([]);
        setSearchError('Search is unavailable. Move the map or enter the address below.');
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, services]);

  async function lookup(latitude, longitude) {
    setGeocoding(true);
    setLookupError('');
    try {
      const result = await services.reverseGeocode(latitude, longitude);
      setSuggestion(
        result ?? {
          formattedAddress: '',
          latitude,
          longitude,
        },
      );
      if (!result) setLookupError('No address was found for this pin. Enter the address below.');
    } catch {
      setSuggestion({ formattedAddress: '', latitude, longitude });
      setLookupError('The address lookup failed. Enter the address below.');
    } finally {
      setGeocoding(false);
    }
  }

  function choose(result) {
    if (!Number.isFinite(result?.latitude) || !Number.isFinite(result?.longitude)) return;
    setQuery(result.formattedAddress || result.city || '');
    setResults([]);
    mapApi.current?.setView(result.latitude, result.longitude, 16);
    setSuggestion(result);
    setLookupError('');
  }

  async function useCurrentLocation() {
    setLocating(true);
    setPermissionNotice('');
    setAccuracyNotice('');
    try {
      const position = await services.getCurrentPosition();
      if (position.accuracy > 100) {
        setAccuracyNotice('Please confirm the pin before using this location.');
      }
      mapApi.current?.setView(position.latitude, position.longitude, 17);
      await lookup(position.latitude, position.longitude);
    } catch (error) {
      setPermissionNotice(error?.message || 'Location access was not allowed.');
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className={styles.picker} data-testid="location-picker">
      <div className={styles.searchRow}>
        <label className={styles.searchLabel} htmlFor={searchId}>
          Search for a city, area, street or landmark
        </label>
        <div className={styles.searchControl}>
          <Icon icon={Search} size={16} />
          <input
            id={searchId}
            className={styles.searchInput}
            value={query}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder="Search"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              if (results[0]) choose(results[0]);
            }}
          />
        </div>
        {searching && (
          <p className={styles.fine} role="status">
            Searching…
          </p>
        )}
        {searchError && (
          <p className={styles.warning} role="alert" data-testid="search-error">
            {searchError}
          </p>
        )}
        {results.length > 0 && (
          <ul id={listId} className={styles.results} role="listbox">
            {results.map((result) => (
              <li key={`${result.latitude}-${result.longitude}-${result.formattedAddress}`}>
                <button type="button" role="option" onClick={() => choose(result)}>
                  {result.formattedAddress || result.city || 'Selected place'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {query.trim().length >= 2 && !searching && results.length === 0 && !searchError && (
          <p className={styles.fine}>No matching places. Enter the address below.</p>
        )}
      </div>

      {mapStatus === 'unavailable' ? (
        <p className={styles.warning} role="alert" data-testid="map-unavailable">
          The map is unavailable. Enter the delivery address below.
        </p>
      ) : (
        <div className={styles.mapFrame}>
          <div
            ref={mapRef}
            className={styles.map}
            data-testid="delivery-map"
            role="region"
            aria-label="Delivery location map"
          />
          <div className={styles.pin} aria-hidden="true" data-testid="map-pin" />
          <div className={styles.zoom}>
            <button type="button" aria-label="Zoom in" onClick={() => mapApi.current?.zoomIn()}>
              <Icon icon={Plus} size={16} />
            </button>
            <button type="button" aria-label="Zoom out" onClick={() => mapApi.current?.zoomOut()}>
              <Icon icon={Minus} size={16} />
            </button>
          </div>
          {mapStatus === 'loading' && (
            <p className={styles.mapStatus} role="status">
              Loading map…
            </p>
          )}
        </div>
      )}

      <div className={styles.mapActions}>
        <Button
          variant="secondary"
          iconStart={LocateFixed}
          loading={locating}
          loadingLabel="Finding your location"
          onClick={useCurrentLocation}
        >
          Use my current location
        </Button>
        <Button
          variant="secondary"
          disabled={!suggestion || geocoding}
          onClick={() => suggestion && onUseLocation?.(suggestion)}
        >
          {confirmLabel}
        </Button>
      </div>
      {permissionNotice && (
        <p className={styles.warning} role="alert" data-testid="location-permission">
          {permissionNotice}
        </p>
      )}
      {accuracyNotice && !permissionNotice && (
        <p className={styles.fine} role="status">
          {accuracyNotice}
        </p>
      )}
      <p className={styles.preview} data-testid="location-preview" role="status">
        {geocoding
          ? 'Finding an address for this pin…'
          : suggestion?.formattedAddress ||
            'Move the map, search, or enter the address yourself. The pin is not a complete delivery address.'}
      </p>
      {lookupError && (
        <p className={styles.warning} role="alert" data-testid="reverse-error">
          {lookupError}
        </p>
      )}
      <p className={styles.attribution}>
        Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors
      </p>
    </div>
  );
}
