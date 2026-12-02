import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { NewProcessingRecordInput, ProcessingRecord, UserProfile } from '../types';

const ALLOWED_RETENTION_DAYS = [0, 7, 30, 90, 365];

function clampString(val: string, maxLen: number, fallback = 'Untitled'): string {
  const trimmed = (val || '').trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: user.uid,
      displayName: clampString(user.displayName || 'FolioPress User', 100, 'FolioPress User'),
      email: clampString(user.email || '', 254, 'unknown@foliopress.app'),
      photoURL: clampString(user.photoURL || '', 150000, ''),
      retentionDays: 30,
      themePreference: 'light',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (!profile.photoURL) {
      delete profile.photoURL;
    }
    await setDoc(ref, profile);
    const createdSnap = await getDoc(ref);
    return (createdSnap.exists() ? createdSnap.data() : profile) as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        if (onError && err instanceof Error) onError(err);
      }
    }
  );
}

export async function updateUserProfileDetails(
  uid: string,
  updates: { displayName: string; photoURL?: string }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const cleanName = clampString(updates.displayName, 100, 'FolioPress User');
  const payload: Record<string, unknown> = {
    displayName: cleanName,
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.photoURL === 'string') {
    payload.photoURL = updates.photoURL.slice(0, 150000);
  }
  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserRetentionPolicy(uid: string, retentionDays: number): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safeDays = ALLOWED_RETENTION_DAYS.includes(retentionDays) ? retentionDays : 30;
  try {
    await updateDoc(ref, {
      retentionDays: safeDays,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserThemePreference(
  uid: string,
  themePreference: 'light' | 'dark' | 'system'
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      themePreference,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addProcessingRecord(
  uid: string,
  input: NewProcessingRecordInput
): Promise<void> {
  const id = `fp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/history/${id}`;
  const ref = doc(db, 'users', uid, 'history', id);

  const originalBytes = Math.max(0, Math.round(input.originalBytes));
  const outputBytes = Math.max(0, Math.round(input.outputBytes));
  const savedBytes = Math.max(0, originalBytes - outputBytes);
  const rawPct = originalBytes > 0 ? ((originalBytes - outputBytes) / originalBytes) * 100 : 0;
  const savedPercent = Math.max(-1000, Math.min(100, Number(rawPct.toFixed(1))));

  const record = {
    id,
    userId: uid,
    tool: input.tool,
    actionSummary: clampString(input.actionSummary, 200, 'Processed file locally'),
    fileName: clampString(input.fileName, 255, 'document'),
    fileCount: Math.max(1, Math.min(500, Math.round(input.fileCount))),
    originalBytes,
    outputBytes,
    savedBytes,
    savedPercent,
    outputFormat: clampString(input.outputFormat, 32, 'FILE'),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, record);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeProcessingHistory(
  uid: string,
  onData: (records: ProcessingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/history`;
  const q = query(
    collection(db, 'users', uid, 'history'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ProcessingRecord[] = snapshot.docs.map((d) => d.data() as ProcessingRecord);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError && err instanceof Error) onError(err);
      }
    }
  );
}

export async function deleteProcessingRecord(uid: string, recordId: string): Promise<void> {
  const path = `users/${uid}/history/${recordId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllProcessingHistory(uid: string): Promise<number> {
  const path = `users/${uid}/history`;
  try {
    const q = query(collection(db, 'users', uid, 'history'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return 0;

    let deleted = 0;
    let batch = writeBatch(db);
    let count = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      count++;
      deleted++;
      if (count >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function purgeExpiredHistory(uid: string, retentionDays: number): Promise<number> {
  if (!retentionDays || retentionDays <= 0) return 0;
  const path = `users/${uid}/history`;
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const cutoffTs = Timestamp.fromMillis(cutoffMs);
  try {
    const q = query(
      collection(db, 'users', uid, 'history'),
      where('userId', '==', uid),
      where('createdAt', '<', cutoffTs)
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;
    let batch = writeBatch(db);
    let count = 0;
    let deleted = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      count++;
      deleted++;
      if (count >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
    return deleted;
  } catch {
    // Non-fatal background cleanup if composite index is still building
    return 0;
  }
}

export async function deleteUserDocumentTree(uid: string): Promise<void> {
  await clearAllProcessingHistory(uid);
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
