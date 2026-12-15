import { LocateFixed, Minus, Plus, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { isIncomplete, mergeSuggestions, previewOf } from '../../services/map/addressSuggestion.js';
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
 * Map pin stays in the centre. Dragging is reverse-geocoded after movement stops.
 * Searching, dragging, or the current-location control updates the suggestion only.
 * Nothing is written into the address form until the customer confirms. Geolocation
 * is never requested on load. An older lookup cannot replace a newer pin.
 */
export default function LocationPicker({
  initial,
  onUseLocation,
  services = defaultServices,
  mapMount = mountLocationMap,
  confirmLabel = 'Use this location',
  moveDebounceMs = 400,
}) {
  const mapRef = useRef(null);
  const mapApi = useRef(null);
  const searchId = useId();
  const listId = useId();
  const generation = useRef(0);
  const searchTicket = useRef(0);
  const chosenQuery = useRef('');
  const abortRef = useRef(null);
  const inflight = useRef(null);
  const moveTimer = useRef(null);
  const pendingMove = useRef(null);
  const suggestionRef = useRef(null);
  const onUseLocationRef = useRef(onUseLocation);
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
  useEffect(() => {
    onUseLocationRef.current = onUseLocation;
  }, [onUseLocation]);
  const hasSavedPin =
    Number.isFinite(Number(initial?.latitude)) && Number.isFinite(Number(initial?.longitude));
  const start = hasSavedPin
    ? { latitude: Number(initial.latitude), longitude: Number(initial.longitude), zoom: 16 }
    : { ...INDIA, zoom: 5 };

  function remember(next) {
    suggestionRef.current = next;
    setSuggestion(next);
  }

  async function lookup(latitude, longitude, { mergeWith } = {}) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const ticket = ++generation.current;
    setGeocoding(true);
    setLookupError('');
    const task = (async () => {
      try {
        const result = await services.reverseGeocode(latitude, longitude, {
          signal: controller.signal,
        });
        if (ticket !== generation.current) return null;
        let next;
        if (result) {
          const resolved = { ...result, resolved: true, latitude, longitude };
          next = mergeWith ? mergeSuggestions(mergeWith, resolved) : resolved;
        } else if (mergeWith) {
          next = { ...mergeWith, latitude, longitude, resolved: true };
          setLookupError('No address was found for this pin. Enter the address below.');
        } else {
          next = { formattedAddress: '', latitude, longitude, resolved: false };
          setLookupError('No address was found for this pin. Enter the address below.');
        }
        remember(next);
        return next;
      } catch (error) {
        if (ticket !== generation.current || error?.name === 'AbortError') return null;
        const next = mergeWith
          ? { ...mergeWith, latitude, longitude, resolved: true }
          : { formattedAddress: '', latitude, longitude, resolved: false };
        remember(next);
        setLookupError('The address lookup failed. Enter the address below.');
        return next;
      } finally {
        if (ticket === generation.current) setGeocoding(false);
      }
    })();
    inflight.current = task;
    try {
      return await task;
    } finally {
      if (inflight.current === task) inflight.current = null;
    }
  }

  function scheduleLookup(latitude, longitude) {
    pendingMove.current = { latitude, longitude };
    setGeocoding(true);
    setLookupError('');
    clearTimeout(moveTimer.current);
    moveTimer.current = setTimeout(() => {
      moveTimer.current = null;
      const move = pendingMove.current;
      pendingMove.current = null;
      if (move) void lookup(move.latitude, move.longitude);
    }, moveDebounceMs);
  }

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
        if (active) scheduleLookup(latitude, longitude);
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
      clearTimeout(moveTimer.current);
      abortRef.current?.abort();
      generation.current += 1;
      api?.destroy();
      mapApi.current = null;
    };
    // The map is created once per editor. A new initial pin remounts the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMount]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed === chosenQuery.current) return undefined;
    const ticket = ++searchTicket.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError('');
      try {
        const found = await services.searchLocations(trimmed);
        if (ticket !== searchTicket.current) return;
        setResults(Array.isArray(found) ? found.slice(0, 6) : []);
      } catch {
        if (ticket !== searchTicket.current) return;
        setResults([]);
        setSearchError('Search is unavailable. Move the map or enter the address below.');
      } finally {
        if (ticket === searchTicket.current) setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, services]);

  function choose(result) {
    if (!Number.isFinite(result?.latitude) || !Number.isFinite(result?.longitude)) return;
    abortRef.current?.abort();
    generation.current += 1;
    clearTimeout(moveTimer.current);
    pendingMove.current = null;
    const selected = {
      ...result,
      resolved: true,
      latitude: result.latitude,
      longitude: result.longitude,
    };
    chosenQuery.current = result.formattedAddress || result.city || '';
    setQuery(chosenQuery.current);
    setResults([]);
    setLookupError('');
    setAccuracyNotice('');
    mapApi.current?.setView(result.latitude, result.longitude, 16);
    remember(selected);
    if (isIncomplete(selected)) void lookup(result.latitude, result.longitude, { mergeWith: selected });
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
      const found = await lookup(position.latitude, position.longitude);
      if (found && position.accuracy > 100) {
        remember({ ...found, accuracy: position.accuracy });
      }
    } catch (error) {
      setPermissionNotice(error?.message || 'Location access was not allowed.');
    } finally {
      setLocating(false);
    }
  }

  async function confirm() {
    if (moveTimer.current) {
      clearTimeout(moveTimer.current);
      moveTimer.current = null;
      const move = pendingMove.current;
      pendingMove.current = null;
      if (move) await lookup(move.latitude, move.longitude);
    }
    while (inflight.current) {
      const current = inflight.current;
      await current;
      if (inflight.current === current || !inflight.current) break;
    }
    const latest = suggestionRef.current;
    if (latest) onUseLocationRef.current?.(latest);
  }

  const preview = previewOf(suggestion);
  const canConfirm = Boolean(suggestion) || geocoding;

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
            <p className={styles.mapStatus} role="status" data-testid="map-skeleton">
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
        <Button variant="secondary" disabled={!canConfirm} onClick={confirm}>
          {confirmLabel}
        </Button>
      </div>
      {permissionNotice && (
        <p className={styles.warning} role="alert" data-testid="location-permission">
          {permissionNotice}
        </p>
      )}
      {accuracyNotice && !permissionNotice && (
        <p className={styles.fine} role="status" data-testid="location-accuracy">
          {accuracyNotice}
        </p>
      )}
      <div className={styles.previewCard} data-testid="location-preview" role="status">
        <p className={styles.previewLabel}>Selected location</p>
        {geocoding && (
          <div className={styles.skeleton} data-testid="location-skeleton" aria-hidden="true">
            <span />
            <span />
          </div>
        )}
        {geocoding ? (
          <p className={styles.preview}>Finding an address for this pin…</p>
        ) : preview?.line1 || preview?.line2 || preview?.pinCode ? (
          <div className={styles.previewLines}>
            {preview.line1 && <p className={styles.previewMain}>{preview.line1}</p>}
            {preview.line2 && <p className={styles.preview}>{preview.line2}</p>}
            {preview.pinCode && <p className={styles.preview}>PIN {preview.pinCode}</p>}
            {preview.district && <p className={styles.preview}>District: {preview.district}</p>}
          </div>
        ) : (
          <p className={styles.preview}>
            Move the map, search, or enter the address yourself. The pin suggests a location. It
            does not confirm that this address can be delivered.
          </p>
        )}
      </div>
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
