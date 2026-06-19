import {
  Authenticator,
  Ditto,
  DittoConfig,
  StoreObserver,
  SyncSubscription,
  init,
} from '@dittolive/ditto';
import DittoInfo from './components/DittoInfo';
import ErrorMessage from './components/ErrorMessage';
import { useCallback, useEffect, useRef, useState } from 'react';

export type Marker = {
  _id: string;
  callsign: string;
  lat: number;
  lng: number;
  status: string;
  deleted: boolean;
};

const App = () => {
  const [error, setError] = useState<Error | null>(null);
  const ditto = useRef<Ditto | null>(null);
  const tasksSubscription = useRef<SyncSubscription | null>(null);
  const tasksObserver = useRef<StoreObserver | null>(null);
  const isInitializing = useRef<boolean>(false); // Persist across renders

  const [syncActive, setSyncActive] = useState<boolean>(true);
  const [isInitialized, setIsInitialized] = useState<boolean>(false);

  const [markers, setMarkers] = useState<Marker[] | null>(null);
  useEffect(() => {
    let isMounted = true; // Prevent state updates after unmount

    const initializeDitto = async () => {
      // Skip if Ditto already exists (handles StrictMode double-mount)
      if (ditto.current) {
        console.log('Skipping init - Ditto already exists');
        return;
      }
      // Prevent concurrent initializations
      if (isInitializing.current) {
        console.log('Skipping init - initialization in progress');
        return;
      }
      isInitializing.current = true;
      console.log('Starting Ditto initialization...');
      try {
        // Step 1: Initialize WASM (MUST be first)
        await init();

        // Step 2: Create config (AFTER init)
        const config = new DittoConfig(import.meta.env.DITTO_APP_ID, {
          mode: 'server',
          url: import.meta.env.DITTO_AUTH_URL,
        });

        // Step 3: Open Ditto instance
        ditto.current = await Ditto.open(config);

        // Step 4: Set up authentication expiration handler (required for server connections)
        await ditto.current.auth.setExpirationHandler(async (dittoInstance) => {
          // Authenticate when token is expiring. Any errors will be logged in the Ditto logger.
          const loginResult = await dittoInstance.auth.login(
            import.meta.env.DITTO_PLAYGROUND_TOKEN,
            Authenticator.DEVELOPMENT_PROVIDER,
          );
          if (loginResult.error) {
            console.error('❌ Re-authentication failed:', loginResult.error);
          } else {
            console.log(
              '✅ Successfully re-authenticated with info:',
              loginResult,
            );
          }
        });

        // Step 5: Configure transport
        ditto.current.updateTransportConfig((config) => {
          config.connect.websocketURLs = [import.meta.env.DITTO_WEBSOCKET_URL];
        });

        // Step 6: Start sync
        ditto.current.sync.start();

        // Step 7: Register subscription
        // https://docs.ditto.live/sdk/latest/sync/syncing-data#creating-subscriptions
        tasksSubscription.current = ditto.current.sync.registerSubscription(
          'SELECT * FROM markers',
        );
        // Step 8: Register observer
        // https://docs.ditto.live/sdk/latest/crud/observing-data-changes#setting-up-store-observers
        tasksObserver.current = ditto.current.store.registerObserver<Marker>(
          'SELECT * FROM markers WHERE deleted=false ORDER BY callsign ASC',
          (results) => {
            if (isMounted) {
              const markers = results.items.map((item) => item.value);
              setMarkers(markers);
            }
          },
        );
        // Step 9: Mark as initialized
        if (isMounted) {
          setIsInitialized(true);
        }
        isInitializing.current = false;
        console.log('✅ Ditto initialized successfully');
      } catch (e) {
        console.error('❌ Ditto initialization failed:', e);
        isInitializing.current = false;
        if (isMounted) {
          setError(e as Error);
          setIsInitialized(false);
        }
      }
    };

    initializeDitto();

    // Cleanup function (returned from useEffect, not inside IIFE)
    return () => {
      // In development with StrictMode, skip ALL cleanup to avoid lock file issues
      // and keep observers active. This handles StrictMode's intentional unmount/remount.
      if (import.meta.env.DEV) {
        console.log('Dev mode - skipping ALL cleanup to handle StrictMode');
        return;
      }

      // In production, properly clean up everything
      console.log('Production cleanup - closing Ditto');
      isMounted = false;
      tasksObserver.current?.cancel();
      tasksSubscription.current?.cancel();

      if (ditto.current) {
        try {
          ditto.current.close();
        } catch (e) {
          console.error('Error closing Ditto:', e);
        }
        ditto.current = null;
      }
    };
  }, []); // Empty deps - run once on mount

  const toggleSync = useCallback(() => {
    setSyncActive((prev) => {
      if (prev) {
        ditto.current?.sync.stop();
      } else {
        ditto.current?.sync.start();
      }
      return !prev;
    });
  }, []);

  // https://docs.ditto.live/sdk/latest/crud/create
  const createTask = useCallback(async (title: string) => {
    try {
      await ditto.current?.store.execute(
        'INSERT INTO tasks DOCUMENTS (:task)',
        {
          task: {
            title,
            done: false,
            deleted: false,
          },
        },
      );
    } catch (error) {
      console.error('Failed to create task:', error);
    }
  }, []);

  // https://docs.ditto.live/sdk/latest/crud/update
  const editTask = useCallback(async (id: string, title: string) => {
    try {
      await ditto.current?.store.execute(
        'UPDATE tasks SET title=:title WHERE _id=:id',
        {
          id,
          title,
        },
      );
    } catch (error) {
      console.error('Failed to edit task:', error);
    }
  }, []);

  const toggleTask = useCallback(async (task: Task) => {
    try {
      await ditto.current?.store.execute(
        'UPDATE tasks SET done=:done WHERE _id=:id',
        {
          id: task._id,
          done: !task.done,
        },
      );
    } catch (error) {
      console.error('Failed to toggle task:', error);
    }
  }, []);

  // https://docs.ditto.live/sdk/latest/crud/delete#soft-delete-pattern
  const deleteTask = useCallback(async (task: Task) => {
    try {
      await ditto.current?.store.execute(
        'UPDATE tasks SET deleted=true WHERE _id=:id',
        {
          id: task._id,
        },
      );
    } catch (error) {
      console.error('Failed to delete task:', error);
    }
  }, []);

const markerList = markers ?? [];

  // Map the marker lat/lng range onto the screen box.
  const lats = markerList.map((m) => m.lat);
  const lngs = markerList.map((m) => m.lng);
  const minLat = Math.min(...lats, 38.62);
  const maxLat = Math.max(...lats, 38.74);
  const minLng = Math.min(...lngs, -90.2);
  const maxLng = Math.max(...lngs, -90.08);
  const pad = 0.02;

  const toX = (lng: number) =>
    ((lng - (minLng - pad)) / (maxLng - minLng + pad * 2)) * 100;
  const toY = (lat: number) =>
    (1 - (lat - (minLat - pad)) / (maxLat - minLat + pad * 2)) * 100;

  return (
    <div className="h-screen w-full bg-slate-900 text-slate-100 flex flex-col">
      <div className="p-4 border-b border-slate-700 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-wide">
            TACTICAL EDGE — LIVE MESH
          </h1>
          <p className="text-xs text-slate-400">
            Peer-to-peer situational awareness · no central server
          </p>
        </div>
        <div className="text-right text-sm">
          <div className={syncActive ? 'text-green-400' : 'text-red-400'}>
            {syncActive ? '● SYNC ACTIVE' : '○ SYNC OFF'}
          </div>
          <div className="text-slate-400">{markerList.length} units</div>
          <button
            onClick={toggleSync}
            className="mt-1 px-3 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs"
          >
            Toggle Sync
          </button>
        </div>
      </div>

      {error && <ErrorMessage error={error} />}
      {!syncActive && (
        <div className="bg-red-600 text-white text-center py-2 font-bold tracking-widest animate-pulse">
          ● PARTITIONED — THIS NODE IS ISOLATED FROM THE MESH
        </div>
      )}
      <div className="flex-1 relative m-4 rounded-lg border border-slate-700 bg-slate-800 overflow-hidden">
        {/* grid lines */}
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(#475569 1px, transparent 1px), linear-gradient(90deg, #475569 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        {markerList.map((m) => (
          <div
            key={m._id}
            className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-500"
            style={{ left: `${toX(m.lng)}%`, top: `${toY(m.lat)}%` }}
          >
            <div className="flex flex-col items-center">
	      <div
                className={`w-4 h-4 rounded-full ring-4 ${
                  syncActive
                    ? 'bg-green-400 ring-green-400/30'
                    : 'bg-red-500 ring-red-500/30'
                }`}
              />
              <div className="mt-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-xs whitespace-nowrap">
                {m.callsign}
              </div>
              <div className="text-[10px] text-slate-400 whitespace-nowrap">
                {m.lat.toFixed(4)}, {m.lng.toFixed(4)}
              </div>
            </div>
          </div>
        ))}
        {markerList.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-slate-500">
            No units online. Start a C++ unit to see it appear here.
          </div>
        )}
      </div>
    </div>
  );
};
export default App;
