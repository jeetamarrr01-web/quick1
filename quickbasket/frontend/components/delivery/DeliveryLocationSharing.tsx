'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DELIVERY_LOCATION_MIN_DISTANCE_METERS,
  DELIVERY_LOCATION_UPDATE_INTERVAL_MS
} from '@/constants/deliveryTracking';
import { stopDeliveryLocation, updateDeliveryLocation } from '@/services/delivery';

const ACTIVE_DELIVERY_STATUSES = ['picked_up', 'out_for_delivery', 'in_transit'];

type LastPosition = {
  latitude: number;
  longitude: number;
  timestamp: number;
};

function distanceInMeters(first: LastPosition, second: LastPosition) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDifference = radians(second.latitude - first.latitude);
  const longitudeDifference = radians(second.longitude - first.longitude);
  const latitude1 = radians(first.latitude);
  const latitude2 = radians(second.latitude);
  const haversine = Math.min(1, Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDifference / 2) ** 2);
  return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function removeLocationAfterPendingUpdate(
  pending: Promise<{ updated: boolean; recordedAt?: string; retryAfterMs?: number }> | null,
  orderId: string
) {
  return Promise.allSettled(pending ? [pending] : [])
    .then(() => stopDeliveryLocation(orderId));
}

export function DeliveryLocationSharing({ orderId, status }: { orderId: string; status: string }) {
  const watchId = useRef<number | null>(null);
  const lastAttempt = useRef<LastPosition | null>(null);
  const pendingUpdate = useRef<Promise<{ updated: boolean; recordedAt?: string; retryAfterMs?: number }> | null>(null);
  const requestInFlight = useRef(false);
  const mounted = useRef(true);
  const sharingRef = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const canShare = ACTIVE_DELIVERY_STATUSES.includes(status);

  const stopWatching = useCallback(() => {
    sharingRef.current = false;
    if (watchId.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
    }
    watchId.current = null;
    lastAttempt.current = null;
    setSharing(false);
  }, []);

  useEffect(() => {
    if (canShare || watchId.current === null) return;
    stopWatching();
    void removeLocationAfterPendingUpdate(pendingUpdate.current, orderId).catch((stopError) => {
      console.error('Unable to remove the stopped delivery location:', stopError);
    });
  }, [canShare, orderId, stopWatching]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (watchId.current === null) return;
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
      void removeLocationAfterPendingUpdate(pendingUpdate.current, orderId)
        .catch((stopError) => {
          console.error('Unable to remove the delivery location after leaving the order:', stopError);
        });
    };
  }, [orderId]);

  function startSharing() {
    setError('');
    setMessage('');
    if (!canShare) {
      setError('Location sharing is available only after this order is dispatched.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('This browser does not support location sharing.');
      return;
    }
    if (!window.isSecureContext) {
      setError('Location sharing requires a secure HTTPS connection (localhost is supported).');
      return;
    }
    if (watchId.current !== null) return;

    try {
      sharingRef.current = true;
      watchId.current = navigator.geolocation.watchPosition(async (position) => {
        if (!sharingRef.current) return;
        const current: LastPosition = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          timestamp: Math.trunc(position.timestamp)
        };
        const previous = lastAttempt.current;
        if (requestInFlight.current || (previous
          && (current.timestamp - previous.timestamp < DELIVERY_LOCATION_UPDATE_INTERVAL_MS
            || distanceInMeters(previous, current) < DELIVERY_LOCATION_MIN_DISTANCE_METERS))) return;

        requestInFlight.current = true;
        lastAttempt.current = current;
        const updateRequest = updateDeliveryLocation({
          orderId,
          latitude: current.latitude,
          longitude: current.longitude,
          timestamp: current.timestamp
        });
        pendingUpdate.current = updateRequest;
        try {
          const result = await updateRequest;
          if (result.updated) {
            if (mounted.current) {
              setError('');
              setMessage(`Location shared at ${new Date(result.recordedAt || Date.now()).toLocaleTimeString()}.`);
            }
          }
        } catch (requestError) {
          if (mounted.current) {
            setError(requestError instanceof Error ? requestError.message : 'Unable to share your location.');
          }
        } finally {
          requestInFlight.current = false;
          if (pendingUpdate.current === updateRequest) pendingUpdate.current = null;
        }
      }, (locationError) => {
        if (!sharingRef.current) return;
        if (locationError.code === locationError.PERMISSION_DENIED) {
          setError('Location permission was denied. Allow location access in your browser to share your route.');
          stopWatching();
          void removeLocationAfterPendingUpdate(pendingUpdate.current, orderId)
            .catch((stopError) => {
              console.error('Unable to remove the location after permission was denied:', stopError);
            });
          return;
        }
        setError(locationError.code === locationError.TIMEOUT
          ? 'Getting your location timed out. Keep sharing enabled and try again.'
          : 'Your current location is unavailable. Check your device location settings.');
      }, {
        enableHighAccuracy: false,
        maximumAge: DELIVERY_LOCATION_UPDATE_INTERVAL_MS,
        timeout: 20000
      });
      setSharing(true);
      setMessage('Location sharing is on for this active delivery. Stop sharing at any time.');
    } catch (startError) {
      sharingRef.current = false;
      watchId.current = null;
      setError(startError instanceof Error ? startError.message : 'Unable to start location sharing.');
    }
  }

  async function stopSharing() {
    setStopping(true);
    stopWatching();
    setError('');
    setMessage('');
    try {
      await removeLocationAfterPendingUpdate(pendingUpdate.current, orderId);
      setMessage('Location sharing has stopped.');
    } catch (stopError) {
      setError(stopError instanceof Error
        ? `Sharing stopped on this device, but server cleanup failed: ${stopError.message}`
        : 'Sharing stopped on this device; the saved location will expire automatically.');
    } finally {
      setStopping(false);
    }
  }

  return (
    <section className="delivery-panel delivery-location-sharing" aria-labelledby="delivery-location-title">
      <div>
        <h2 id="delivery-location-title">Live location</h2>
        <p>Share your location with this order's customer only while you are actively delivering. Your browser will ask for permission.</p>
      </div>
      {!canShare && <p className="delivery-location-status">Location sharing becomes available after dispatch.</p>}
      {canShare && (sharing ? (
        <button type="button" className="delivery-secondary-button" disabled={stopping} onClick={() => void stopSharing()}>{stopping ? 'Stopping…' : 'Stop sharing'}</button>
      ) : (
        <button type="button" className="delivery-primary-button" disabled={stopping} onClick={startSharing}>Share my location</button>
      ))}
      {error && <p className="delivery-alert error" role="alert">{error}</p>}
      {message && <p className="delivery-location-status" role="status">{message}</p>}
    </section>
  );
}
