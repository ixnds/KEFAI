/**
 * Persists workspace changes locally first, then synchronizes authenticated
 * workspaces with revision checks so simultaneous edits are never overwritten.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { AUTOSAVE_DEBOUNCE_MS } from '../lib/constants';
import {
  getWorkspaceDocument,
  saveWorkspaceDocument,
} from '../lib/api';
import { createEmptyDocument } from '../lib/document';
import {
  loadDocument,
  loadSyncMetadata,
  normalizeDocument,
  saveDocument,
  saveSyncMetadata,
  workspaceStorageKey,
} from '../lib/storage';
import { createInitialState, workspaceReducer } from './workspaceReducer';

/**
 * Firma de los datos del usuario, sin la vista (cámara, selección, paneles)
 * ni los filtros temporales: moverse por el lienzo no es un cambio que deba
 * sincronizarse ni provocar conflictos entre dispositivos.
 */
const VIEW_ONLY_KEYS = new Set(['view', 'filters']);
const dataSignature = (doc) =>
  JSON.stringify(doc, (key, value) => (VIEW_ONLY_KEYS.has(key) ? undefined : value));

const prepareInitialState = ({ account, remote, offlineAccount }) => {
  const cacheUserId = account?.id ?? offlineAccount?.id ?? null;
  const storageKey = workspaceStorageKey(cacheUserId);
  const cached = loadDocument(storageKey);
  const metadata = cacheUserId !== null ? loadSyncMetadata(storageKey) : null;
  const dirtyCache = Boolean(metadata?.dirty && cached);
  let doc;
  let conflict = null;
  let needsUpload = false;
  let revision = account ? 0 : metadata?.revision ?? 0;

  if (!account) {
    doc = cached ?? createEmptyDocument();
  } else if (remote?.document) {
    revision = remote.revision;
    if (dirtyCache && metadata.revision === remote.revision) {
      doc = cached;
      needsUpload = true;
    } else if (dirtyCache) {
      doc = cached;
      conflict = remote;
    } else {
      doc = normalizeDocument(remote.document);
    }
  } else if (dirtyCache && metadata.revision === 0) {
    doc = cached;
    needsUpload = true;
  } else {
    doc = createEmptyDocument();
  }

  return {
    ...createInitialState(doc),
    storageKey,
    cloudRevision: revision,
    needsUpload,
    initialConflict: conflict,
  };
};

export function useWorkspace({ account = null, remote = null, offlineAccount = null }) {
  const [state, dispatch] = useReducer(
    workspaceReducer,
    { account, remote, offlineAccount },
    prepareInitialState,
  );
  const [save, setSave] = useState(() => ({
    status: state.needsUpload || state.initialConflict ? 'saving' : 'saved',
    savedAt: Date.now(),
    error: null,
    cloudStatus: account
      ? (state.initialConflict ? 'conflict' : 'saved')
      : offlineAccount ? 'offline-local' : 'local',
    conflict: state.initialConflict,
  }));

  const docRef = useRef(state.doc);
  const timerRef = useRef(null);
  const cloudTimerRef = useRef(null);
  const pendingRef = useRef(false);
  const firstLocalRunRef = useRef(true);
  const firstCloudRunRef = useRef(true);
  const revisionRef = useRef(state.cloudRevision);
  const dirtyRef = useRef(state.needsUpload);
  const conflictRef = useRef(state.initialConflict);
  const uploadingRef = useRef(false);
  const queuedRef = useRef(false);
  const applyRemoteRef = useRef(false);
  const remoteBaselineRef = useRef(
    account && remote?.document && !state.needsUpload && !state.initialConflict ? state.doc : null,
  );
  const storageKeyRef = useRef(state.storageKey);
  const syncedSignatureRef = useRef(
    account && remote?.document && !state.needsUpload && !state.initialConflict
      ? dataSignature(state.doc)
      : null,
  );

  docRef.current = state.doc;

  const hasUnsyncedData = () => dataSignature(docRef.current) !== syncedSignatureRef.current;

  const pushDocument = useCallback(async (snapshot = docRef.current) => {
    if (!account || conflictRef.current) return;
    if (uploadingRef.current) {
      queuedRef.current = true;
      return;
    }
    const signature = dataSignature(snapshot);
    if (signature === syncedSignatureRef.current && snapshot === docRef.current) {
      // Solo cambió la vista: no hace falta subir nada.
      dirtyRef.current = false;
      saveSyncMetadata(storageKeyRef.current, { revision: revisionRef.current, dirty: false });
      setSave((current) =>
        current.cloudStatus === 'saved' && !current.error
          ? current
          : { ...current, cloudStatus: 'saved', error: null },
      );
      return;
    }
    uploadingRef.current = true;
    setSave((current) => ({ ...current, cloudStatus: 'saving', error: null }));
    try {
      const result = await saveWorkspaceDocument(snapshot, revisionRef.current);
      revisionRef.current = result.revision;
      syncedSignatureRef.current = signature;
      const changedDuringUpload = docRef.current !== snapshot;
      dirtyRef.current = changedDuringUpload;
      saveSyncMetadata(storageKeyRef.current, {
        revision: result.revision,
        dirty: changedDuringUpload,
      });
      setSave((current) => ({
        ...current,
        status: changedDuringUpload ? 'saving' : 'saved',
        savedAt: Date.now(),
        cloudStatus: changedDuringUpload ? 'saving' : 'saved',
        error: null,
      }));
      if (changedDuringUpload) queuedRef.current = true;
    } catch (error) {
      if (error.status === 409 && error.payload?.latest) {
        conflictRef.current = error.payload.latest;
        dirtyRef.current = true;
        saveSyncMetadata(storageKeyRef.current, {
          revision: revisionRef.current,
          dirty: true,
        });
        setSave((current) => ({
          ...current,
          cloudStatus: 'conflict',
          conflict: error.payload.latest,
          error: 'Hay cambios más recientes en otro dispositivo. Elige qué versión conservar.',
        }));
      } else {
        dirtyRef.current = true;
        saveSyncMetadata(storageKeyRef.current, {
          revision: revisionRef.current,
          dirty: true,
        });
        setSave((current) => ({
          ...current,
          cloudStatus: 'offline',
          error: error.message,
        }));
      }
    } finally {
      uploadingRef.current = false;
      if (queuedRef.current && !conflictRef.current) {
        queuedRef.current = false;
        window.setTimeout(() => pushDocument(docRef.current), 80);
      }
    }
  }, [account]);

  const writeNow = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!pendingRef.current) return;

    pendingRef.current = false;
    const result = saveDocument(docRef.current, storageKeyRef.current);
    if (result.ok) {
      if (account || offlineAccount) {
        const isRemoteBaseline = docRef.current === remoteBaselineRef.current;
        if (!isRemoteBaseline) dirtyRef.current = true;
        saveSyncMetadata(storageKeyRef.current, {
          revision: revisionRef.current,
          dirty: !isRemoteBaseline,
        });
      }
      setSave((current) => ({
        ...current,
        status: 'saved',
        savedAt: result.savedAt,
        error: null,
      }));
    } else {
      setSave((current) => ({ ...current, status: 'error', error: result.error }));
    }
  }, [account, offlineAccount]);

  useEffect(() => {
    if (firstLocalRunRef.current) {
      firstLocalRunRef.current = false;
      if (account && !state.needsUpload && !state.initialConflict) {
        const result = saveDocument(state.doc, storageKeyRef.current);
        if (result.ok) {
          saveSyncMetadata(storageKeyRef.current, {
            revision: revisionRef.current,
            dirty: false,
          });
        } else {
          setSave((current) => ({ ...current, status: 'error', error: result.error }));
        }
      }
      return undefined;
    }

    pendingRef.current = true;
    setSave((current) => ({ ...current, status: 'saving' }));
    timerRef.current = setTimeout(writeNow, AUTOSAVE_DEBOUNCE_MS);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [account, state.doc, state.initialConflict, state.needsUpload, writeNow]);

  useEffect(() => {
    if (!account) return undefined;
    if (firstCloudRunRef.current) {
      firstCloudRunRef.current = false;
      if (state.needsUpload) pushDocument(docRef.current);
      return undefined;
    }

    if (applyRemoteRef.current) {
      applyRemoteRef.current = false;
      remoteBaselineRef.current = state.doc;
      return undefined;
    }
    dirtyRef.current = true;
    if (cloudTimerRef.current) clearTimeout(cloudTimerRef.current);
    cloudTimerRef.current = setTimeout(() => pushDocument(docRef.current), 700);
    return () => {
      if (cloudTimerRef.current) clearTimeout(cloudTimerRef.current);
    };
  }, [account, pushDocument, state.doc, state.needsUpload]);

  useEffect(() => {
    if (!account) return undefined;
    let active = true;

    const refreshRemote = async () => {
      if (!navigator.onLine || document.visibilityState === 'hidden' || uploadingRef.current) return;
      try {
        const latest = await getWorkspaceDocument();
        if (!active) return;
        if (latest.revision === revisionRef.current) {
          if (dirtyRef.current && !conflictRef.current) pushDocument(docRef.current);
          return;
        }
        if (
          dirtyRef.current &&
          latest.document &&
          JSON.stringify(latest.document) === JSON.stringify(docRef.current)
        ) {
          revisionRef.current = latest.revision;
          dirtyRef.current = false;
          saveSyncMetadata(storageKeyRef.current, { revision: latest.revision, dirty: false });
          setSave((current) => ({ ...current, cloudStatus: 'saved', error: null }));
          return;
        }
        if ((dirtyRef.current || pendingRef.current) && hasUnsyncedData()) {
          conflictRef.current = latest;
          setSave((current) => ({
            ...current,
            cloudStatus: 'conflict',
            conflict: latest,
            error: 'Otro dispositivo guardó cambios. Selecciona qué versión conservar.',
          }));
          return;
        }
        revisionRef.current = latest.revision;
        dirtyRef.current = false;
        saveSyncMetadata(storageKeyRef.current, { revision: latest.revision, dirty: false });
        const nextDoc = latest.document ? normalizeDocument(latest.document) : createEmptyDocument();
        syncedSignatureRef.current = dataSignature(nextDoc);
        applyRemoteRef.current = true;
        dispatch({ type: 'doc/replace', payload: { doc: nextDoc } });
        setSave((current) => ({ ...current, cloudStatus: 'saved', conflict: null, error: null }));
      } catch (error) {
        if (active && error.status !== 401) {
          setSave((current) => ({ ...current, cloudStatus: 'offline', error: error.message }));
        }
      }
    };

    const timer = window.setInterval(refreshRemote, 12000);
    const reconnect = () => {
      if (dirtyRef.current && !conflictRef.current) pushDocument(docRef.current);
      refreshRemote();
    };
    window.addEventListener('online', reconnect);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('online', reconnect);
    };
  }, [account, pushDocument]);

  useEffect(() => {
    const flushLocal = () => {
      if (document.visibilityState === 'hidden') writeNow();
    };
    window.addEventListener('pagehide', writeNow);
    window.addEventListener('beforeunload', writeNow);
    document.addEventListener('visibilitychange', flushLocal);
    return () => {
      window.removeEventListener('pagehide', writeNow);
      window.removeEventListener('beforeunload', writeNow);
      document.removeEventListener('visibilitychange', flushLocal);
      writeNow();
    };
  }, [writeNow]);

  const resolveConflict = useCallback((choice) => {
    const conflict = conflictRef.current;
    if (!conflict) return;
    conflictRef.current = null;
    if (choice === 'cloud') {
      revisionRef.current = conflict.revision;
      dirtyRef.current = false;
      saveSyncMetadata(storageKeyRef.current, { revision: conflict.revision, dirty: false });
      const nextDoc = conflict.document ? normalizeDocument(conflict.document) : createEmptyDocument();
      syncedSignatureRef.current = dataSignature(nextDoc);
      applyRemoteRef.current = true;
      dispatch({ type: 'doc/replace', payload: { doc: nextDoc } });
      setSave((current) => ({
        ...current,
        cloudStatus: 'saved',
        conflict: null,
        error: null,
      }));
      return;
    }
    revisionRef.current = conflict.revision;
    dirtyRef.current = true;
    saveSyncMetadata(storageKeyRef.current, { revision: conflict.revision, dirty: true });
    setSave((current) => ({ ...current, conflict: null, cloudStatus: 'saving', error: null }));
    window.setTimeout(() => pushDocument(docRef.current), 0);
  }, [pushDocument]);

  /** Aplica un documento que el servidor ya guardó (p. ej. al restaurar el historial). */
  const applyServerDocument = useCallback((payload) => {
    if (!account || !payload) return;
    conflictRef.current = null;
    revisionRef.current = payload.revision;
    dirtyRef.current = false;
    saveSyncMetadata(storageKeyRef.current, { revision: payload.revision, dirty: false });
    const nextDoc = payload.document ? normalizeDocument(payload.document) : createEmptyDocument();
    syncedSignatureRef.current = dataSignature(nextDoc);
    applyRemoteRef.current = true;
    dispatch({ type: 'doc/replace', payload: { doc: nextDoc } });
    setSave((current) => ({
      ...current,
      cloudStatus: 'saved',
      conflict: null,
      error: null,
      savedAt: Date.now(),
    }));
  }, [account]);

  const undo = useCallback(() => dispatch({ type: 'history/undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'history/redo' }), []);

  return useMemo(
    () => ({
      doc: state.doc,
      dispatch,
      undo,
      redo,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      save,
      flush: writeNow,
      resolveConflict,
      applyServerDocument,
    }),
    [
      state.doc,
      state.past.length,
      state.future.length,
      save,
      undo,
      redo,
      writeNow,
      resolveConflict,
      applyServerDocument,
    ],
  );
}
