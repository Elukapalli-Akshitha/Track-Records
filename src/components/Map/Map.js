// MapSimulation.jsx
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { GoogleMap, Marker, Polyline, useJsApiLoader } from '@react-google-maps/api';
import { Box, Button, Card, Chip, LinearProgress, Typography } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import config from './config';

const mapContainer = { width: '100%', height: '600px', borderRadius: 10 };
const mapStyleDark = [
  { elementType: 'geometry', stylers: [{ color: '#0e1626' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#242f3e' }] },
  { featureType: 'water', stylers: [{ color: '#13264c' }] },
];
const mapLibraries = ['geometry'];

export default function Map({ onLogEvent }) {
  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: config.mapsKey,
    libraries: mapLibraries,
  });

  const [startPoint, setStartPoint] = useState(null);
  const [endPoint, setEndPoint] = useState(null);
  const [path, setPath] = useState([]);
  const [trace, setTrace] = useState([]);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState('Idle');

  const velocity = 200; // m/s
  const totalDist = useRef(0);
  const timer = useRef(null);
  const startTime = useRef(null);

  // Handle clicks to mark points
  const handleMapClick = (e) => {
    const loc = { lat: e.latLng.lat(), lng: e.latLng.lng() };

    if (!startPoint) {
      setStartPoint(loc);
      setPhase('Start point selected');
      onLogEvent?.('OriginSelected', loc);
      return;
    }

    if (!endPoint) {
      setEndPoint(loc);
      setPhase('Destination selected');
      onLogEvent?.('DestinationSelected', loc);
      return;
    }

    // Reset selection with a new start
    setStartPoint(loc);
    setEndPoint(null);
    setPath([]);
    setTrace([]);
    setProgress(0);
    setPhase('Start point selected');
    onLogEvent?.('OriginSelected', loc);
  };

  // Helper: build route between two points
  const generateRoute = useCallback(() => {
    if (!isLoaded || !startPoint || !endPoint) return [];

    const g = window.google.maps.geometry.spherical;
    const from = new window.google.maps.LatLng(startPoint.lat, startPoint.lng);
    const to = new window.google.maps.LatLng(endPoint.lat, endPoint.lng);
    const dist = g.computeDistanceBetween(from, to);
    totalDist.current = dist;

    const step = 20; // meters
    const steps = Math.max(5, Math.min(1200, Math.ceil(dist / step)));

    const route = Array.from({ length: steps + 1 }, (_, i) => {
      const ratio = i / steps;
      const pos = g.interpolate(from, to, ratio);
      return { lat: pos.lat(), lng: pos.lng(), covered: dist * ratio };
    });
    return route;
  }, [isLoaded, startPoint, endPoint]);

  useEffect(() => {
    if (isLoaded && startPoint && endPoint) {
      const route = generateRoute();
      setPath(route);
      setTrace([]);
      setProgress(0);
      setPhase('Ready');
    }
  }, [isLoaded, startPoint, endPoint, generateRoute]);

  const currentDistance = () => {
    if (!startTime.current) return 0;
    return ((Date.now() - startTime.current) / 1000) * velocity;
  };

  const animateStep = useCallback(() => {
    if (!path.length) return;

    const dist = currentDistance();
    const pastPoints = path.filter((p) => p.covered <= dist);
    const nextPoint = path.find((p) => p.covered > dist);

    if (!nextPoint) {
      setTrace(path);
      setProgress(100);
      setPhase('Delivered ✅');
      onLogEvent?.('Delivered', {
        endpoint: 'https://example-client/hook',
        deliveredAt: new Date().toISOString(),
      });
      clearInterval(timer.current);
      timer.current = null;
      return;
    }

    const last = pastPoints[pastPoints.length - 1] || path[0];
    const g = window.google.maps.geometry.spherical;
    const ratio = (dist - last.covered) / (nextPoint.covered - last.covered);
    const current = g.interpolate(
      new window.google.maps.LatLng(last.lat, last.lng),
      new window.google.maps.LatLng(nextPoint.lat, nextPoint.lng),
      ratio
    );

    const currentPos = {
      lat: current.lat(),
      lng: current.lng(),
      time: new Date().toISOString(),
      distance: dist,
    };

    setTrace([...pastPoints, currentPos]);
    const percent = (dist / totalDist.current) * 100;
    setProgress(Math.min(100, +percent.toFixed(1)));
    setPhase('In Transit 🚗');

    // Log at 10% intervals
    if (Math.floor(percent) % 10 === 0 && percent > 0) {
      onLogEvent?.('Progress', { percent: Math.floor(percent), at: new Date().toISOString() });
    }
  }, [path, onLogEvent]);

  const startRoute = () => {
    if (!path.length) {
      setPhase('Select both points first');
      return;
    }
    if (timer.current) clearInterval(timer.current);

    startTime.current = Date.now();
    setTrace([]);
    setProgress(0);
    setPhase('Starting...');
    onLogEvent?.('SimulationStarted', { startedAt: new Date().toISOString() });

    timer.current = setInterval(animateStep, 1000);
  };

  const resetSimulation = () => {
    clearInterval(timer.current);
    timer.current = null;
    setStartPoint(null);
    setEndPoint(null);
    setPath([]);
    setTrace([]);
    setProgress(0);
    setPhase('Idle');
    onLogEvent?.('Reset', { at: new Date().toISOString() });
  };

  const center = useMemo(
    () => startPoint || endPoint || { lat: 20.5937, lng: 78.9629 },
    [startPoint, endPoint]
  );

  if (!isLoaded) return <Typography>Loading map...</Typography>;

  return (
    <>
      <Box
        sx={{
          display: 'flex',
          gap: 2,
          mb: 2,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <Typography variant="h6" sx={{ color: '#fafafa' }}>
          Webhook Simulation Map
        </Typography>

        <Button
          variant="contained"
          color="success"
          startIcon={<PlayArrowIcon />}
          onClick={startRoute}
          disabled={!startPoint || !endPoint || phase === 'In Transit 🚗'}
        >
          Start
        </Button>

        <Button
          variant="outlined"
          color="warning"
          startIcon={<RestartAltIcon />}
          onClick={resetSimulation}
        >
          Reset
        </Button>

        <Chip
          label={`Status: ${phase}`}
          color="info"
          variant="filled"
          sx={{ ml: 'auto', fontWeight: 'bold' }}
        />

        <Typography sx={{ color: '#fff', minWidth: 120 }}>
          Progress: <strong>{progress}%</strong>
        </Typography>

        <Box sx={{ width: 200 }}>
          <LinearProgress value={progress} variant="determinate" sx={{ height: 8, borderRadius: 2 }} />
        </Box>
      </Box>

      <Card sx={{ background: '#121212', p: 2 }}>
        <GoogleMap
          onClick={handleMapClick}
          mapContainerStyle={mapContainer}
          zoom={13}
          center={center}
          options={{ disableDefaultUI: true, styles: mapStyleDark }}
        >
          {path.length > 0 && (
            <Polyline
              path={path}
              options={{ strokeColor: '#00bfff', strokeOpacity: 0.3, strokeWeight: 4 }}
            />
          )}
          {trace.length > 0 && (
            <Polyline
              path={trace}
              options={{ strokeColor: '#ffa726', strokeWeight: 5 }}
            />
          )}
          {startPoint && (
            <Marker
              position={startPoint}
              label={{ text: 'A', color: '#fff', fontWeight: 'bold' }}
              icon={{
                path: window.google.maps.SymbolPath.CIRCLE,
                scale: 8,
                fillColor: '#4caf50',
                fillOpacity: 1,
                strokeWeight: 1,
              }}
            />
          )}
          {endPoint && (
            <Marker
              position={endPoint}
              label={{ text: 'B', color: '#fff', fontWeight: 'bold' }}
              icon={{
                path: window.google.maps.SymbolPath.CIRCLE,
                scale: 8,
                fillColor: '#f44336',
                fillOpacity: 1,
                strokeWeight: 1,
              }}
            />
          )}
          {trace.length > 0 && (
            <Marker
              position={trace[trace.length - 1]}
              icon={{
                url: 'https://cdn-icons-png.flaticon.com/512/744/744465.png',
                scaledSize: new window.google.maps.Size(40, 40),
                anchor: new window.google.maps.Point(20, 20),
              }}
              title="Webhook Event"
            />
          )}
        </GoogleMap>
      </Card>

      <Box sx={{ mt: 2, color: '#bbb' }}>
        <Typography variant="body2" gutterBottom>
          Click to set <strong>Start</strong> (A) and <strong>Destination</strong> (B). Then click
          <em> Start </em> to animate delivery.
        </Typography>
        <Typography variant="caption">
          Tip: Use Reset to choose different points. Simulation logs are emitted to the connected component.
        </Typography>
      </Box>
    </>
  );
}
