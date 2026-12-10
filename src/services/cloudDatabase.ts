import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { PostOffice, DailyReport, TriggerConfig, WhatsAppConfig, GoogleSheetsConfig, OfficialHoliday, ArticleCategoryConfig } from '../types';
import { cleanAndFilterPostOffices, cleanAndFilterReports, SYSTEM_LAUNCH_DATE, setInMemoryHolidays } from '../utils/calculations';
import { DEFAULT_ARTICLE_CATEGORIES } from '../data/initialData';

const POST_OFFICES_COL = 'postOffices';
const DAILY_REPORTS_COL = 'dailyReports';
const APP_CONFIG_COL = 'appConfig';

/**
 * Generate a deterministic Firestore document ID for a Post Office
 */
export function getPostOfficeDocId(office: PostOffice | { id?: string; name: string }): string {
  if (office.id && office.id.trim().length > 0) {
    return office.id.replace(/[^a-zA-Z0-9_.-]/g, '_');
  }
  return `po-${(office.name || '').toLowerCase().trim().replace(/[^a-zA-Z0-9_.-]/g, '_')}`;
}

/**
 * Subscribe to Realtime Post Offices across all devices
 */
export function subscribeToPostOffices(
  onUpdate: (
    offices: PostOffice[],
    meta?: { fromCache: boolean; hasPendingWrites: boolean }
  ) => void,
  onError?: (err: any) => void
) {
  const colRef = collection(db, POST_OFFICES_COL);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const offices: PostOffice[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data && data.name) {
          offices.push({
            id: docSnap.id,
            name: data.name,
            postmasterName: data.postmasterName || 'Postmaster',
            mobileNumber: data.mobileNumber || '',
            status: data.status || 'ACTIVE',
            initialBalance: typeof data.initialBalance === 'number' ? data.initialBalance : 0,
            postmen: Array.isArray(data.postmen) ? data.postmen : [],
          });
        }
      });
      onUpdate(cleanAndFilterPostOffices(offices), {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (error) => {
      console.warn('Realtime Post Offices listener notice (offline or sync delay):', error);
      if (onError) onError(error);
    }
  );
}

/**
 * Fetch all daily reports once directly from Firestore server
 */
export async function fetchAllDailyReportsFromCloud(): Promise<DailyReport[]> {
  try {
    const colRef = collection(db, DAILY_REPORTS_COL);
    const snapshot = await getDocs(colRef);
    const reports: DailyReport[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      // Automatically purge legacy/test records prior to official launch date 17-08-2026 (specifically 29/07/2026)
      if (data && data.date && (data.date === '2026-07-29' || data.date < SYSTEM_LAUNCH_DATE)) {
        deleteDoc(docSnap.ref).catch(() => {});
        return;
      }
      if (data && data.date && (data.officeName || data.postOfficeName)) {
        reports.push({
          id: docSnap.id,
          date: data.date,
          officeName: data.officeName || data.postOfficeName,
          postmasterName: data.postmasterName || 'Postmaster',
          postmanId: data.postmanId || '',
          postmanName: data.postmanName || '',
          lastBalance: Number(data.lastBalance) || 0,
          receivedToday: Number(data.receivedToday ?? data.received) || 0,
          delivered: Number(data.delivered) || 0,
          returnedToSender: Number(data.returnedToSender ?? data.returned) || 0,
          missent: Number(data.missent) || 0,
          deposit: Number(data.deposit) || 0,
          closingBalance: Number(data.closingBalance) || 0,
          remarks: data.remarks || '',
          submittedAt: data.submittedAt || new Date().toISOString(),
          submittedBy: data.submittedBy || 'Postmaster',
          receivedBreakdown: data.receivedBreakdown || {},
          deliveredBreakdown: data.deliveredBreakdown || {},
          emttsUpdated: typeof data.emttsUpdated === 'number' ? data.emttsUpdated : 0,
          emttsNotUpdated: typeof data.emttsNotUpdated === 'number' ? data.emttsNotUpdated : 0,
        });
      }
    });
    return cleanAndFilterReports(reports);
  } catch (error) {
    console.error('Error fetching reports from Firestore server:', error);
    return [];
  }
}

/**
 * Subscribe to Realtime Daily Reports across all devices
 */
export function subscribeToDailyReports(
  onUpdate: (reports: DailyReport[]) => void,
  onError?: (err: any) => void
) {
  const colRef = collection(db, DAILY_REPORTS_COL);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const reports: DailyReport[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        // Automatically purge legacy/test records prior to official launch date 17-08-2026 (specifically 29/07/2026)
        if (data && data.date && (data.date === '2026-07-29' || data.date < SYSTEM_LAUNCH_DATE)) {
          deleteDoc(docSnap.ref).catch(() => {});
          return;
        }
        if (data && data.date && (data.officeName || data.postOfficeName)) {
          reports.push({
            id: docSnap.id,
            date: data.date,
            officeName: data.officeName || data.postOfficeName,
            postmasterName: data.postmasterName || 'Postmaster',
            postmanId: data.postmanId || '',
            postmanName: data.postmanName || '',
            lastBalance: Number(data.lastBalance) || 0,
            receivedToday: Number(data.receivedToday ?? data.received) || 0,
            delivered: Number(data.delivered) || 0,
            returnedToSender: Number(data.returnedToSender ?? data.returned) || 0,
            missent: Number(data.missent) || 0,
            deposit: Number(data.deposit) || 0,
            closingBalance: Number(data.closingBalance) || 0,
            remarks: data.remarks || '',
            submittedAt: data.submittedAt || new Date().toISOString(),
            submittedBy: data.submittedBy || 'Postmaster',
            receivedBreakdown: data.receivedBreakdown || {},
            deliveredBreakdown: data.deliveredBreakdown || {},
            emttsUpdated: typeof data.emttsUpdated === 'number' ? data.emttsUpdated : 0,
            emttsNotUpdated: typeof data.emttsNotUpdated === 'number' ? data.emttsNotUpdated : 0,
          });
        }
      });
      onUpdate(cleanAndFilterReports(reports));
    },
    (error) => {
      console.warn('Realtime Daily Reports listener notice (offline or sync delay):', error);
      if (onError) onError(error);
    }
  );
}

/**
 * Save / Update a Single Post Office in Cloud Firestore
 */
export async function savePostOfficeToCloud(office: PostOffice): Promise<void> {
  const docId = getPostOfficeDocId(office);
  const docRef = doc(db, POST_OFFICES_COL, docId);
  try {
    await setDoc(
      docRef,
      {
        id: docId,
        name: office.name,
        postmasterName: office.postmasterName || 'Postmaster',
        mobileNumber: office.mobileNumber || '',
        status: office.status || 'ACTIVE',
        initialBalance: Number(office.initialBalance) || 0,
        postmen: Array.isArray(office.postmen) ? office.postmen : [],
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${POST_OFFICES_COL}/${docId}`);
  }
}

/**
 * Delete a Single Post Office from Cloud Firestore
 */
export async function deletePostOfficeFromCloud(officeId: string): Promise<void> {
  const safeDocId = officeId.replace(/[^a-zA-Z0-9_.-]/g, '_');
  const docRef = doc(db, POST_OFFICES_COL, safeDocId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${POST_OFFICES_COL}/${safeDocId}`);
  }
}

/**
 * Batch Sync/Seed multiple Post Offices to Cloud Firestore
 */
export async function syncAllOfficesToCloud(offices: PostOffice[]): Promise<void> {
  if (!offices || offices.length === 0) return;
  try {
    const CHUNK_SIZE = 450;
    for (let i = 0; i < offices.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = offices.slice(i, i + CHUNK_SIZE);
      chunk.forEach((po) => {
        const docId = getPostOfficeDocId(po);
        const docRef = doc(db, POST_OFFICES_COL, docId);
        batch.set(
          docRef,
          {
            id: docId,
            name: po.name,
            postmasterName: po.postmasterName || 'Postmaster',
            mobileNumber: po.mobileNumber || '',
            status: po.status || 'ACTIVE',
            initialBalance: Number(po.initialBalance) || 0,
            postmen: Array.isArray(po.postmen) ? po.postmen : [],
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, POST_OFFICES_COL);
  }
}

/**
 * Authoritatively replace all Post Offices in Cloud Firestore.
 * Deletes any existing documents that are not present in the provided list.
 */
export async function replaceAllOfficesInCloud(offices: PostOffice[]): Promise<void> {
  try {
    const colRef = collection(db, POST_OFFICES_COL);
    const existingSnap = await getDocs(colRef);
    const targetIds = new Set(offices.map((po) => getPostOfficeDocId(po)));

    const ops: Array<{ type: 'delete' | 'set'; docId: string; po?: PostOffice }> = [];

    existingSnap.forEach((docSnap) => {
      if (!targetIds.has(docSnap.id)) {
        ops.push({ type: 'delete', docId: docSnap.id });
      }
    });

    offices.forEach((po) => {
      ops.push({ type: 'set', docId: getPostOfficeDocId(po), po });
    });

    const CHUNK_SIZE = 450;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      chunk.forEach((op) => {
        const docRef = doc(db, POST_OFFICES_COL, op.docId);
        if (op.type === 'delete') {
          batch.delete(docRef);
        } else if (op.po) {
          batch.set(docRef, {
            id: op.docId,
            name: op.po.name,
            postmasterName: op.po.postmasterName || 'Postmaster',
            mobileNumber: op.po.mobileNumber || '',
            status: op.po.status || 'ACTIVE',
            initialBalance: Number(op.po.initialBalance) || 0,
            postmen: Array.isArray(op.po.postmen) ? op.po.postmen : [],
            updatedAt: new Date().toISOString(),
          });
        }
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, POST_OFFICES_COL);
  }
}

/**
 * Save / Submit a Daily Report to Cloud Firestore
 * Guaranteed to save with both officeName and postOfficeName, receivedToday and received, and category breakdowns
 */
export async function saveDailyReportToCloud(report: DailyReport): Promise<void> {
  const officeNameSafe = (report.officeName || 'office').replace(/[^a-zA-Z0-9_.-]/g, '_');
  const docId = report.id ? report.id.replace(/[^a-zA-Z0-9_.-]/g, '_') : `rep-${report.date}-${officeNameSafe}`;
  const docRef = doc(db, DAILY_REPORTS_COL, docId);
  try {
    await setDoc(
      docRef,
      {
        ...report,
        id: docId,
        officeName: report.officeName,
        postOfficeName: report.officeName, // Backwards and forwards compatibility
        received: report.receivedToday,
        receivedToday: report.receivedToday,
        returned: report.returnedToSender,
        returnedToSender: report.returnedToSender,
        submittedAt: report.submittedAt || new Date().toISOString(),
        receivedBreakdown: report.receivedBreakdown || {},
        deliveredBreakdown: report.deliveredBreakdown || {},
        emttsUpdated: typeof report.emttsUpdated === 'number' ? report.emttsUpdated : 0,
        emttsNotUpdated: typeof report.emttsNotUpdated === 'number' ? report.emttsNotUpdated : 0,
        postmanId: report.postmanId || '',
        postmanName: report.postmanName || '',
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${DAILY_REPORTS_COL}/${docId}`);
  }
}

/**
 * Delete a Daily Report from Cloud Firestore
 */
export async function deleteDailyReportFromCloud(reportId: string): Promise<void> {
  const safeDocId = reportId.replace(/[^a-zA-Z0-9_.-]/g, '_');
  const docRef = doc(db, DAILY_REPORTS_COL, safeDocId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${DAILY_REPORTS_COL}/${safeDocId}`);
  }
}

/**
 * Save App Configurations to Cloud Firestore
 */
export async function saveAppConfigToCloud(configs: {
  whatsAppConfig?: WhatsAppConfig;
  triggerConfig?: TriggerConfig;
  googleSheetsConfig?: GoogleSheetsConfig;
}): Promise<void> {
  const docRef = doc(db, APP_CONFIG_COL, 'global_settings');
  try {
    await setDoc(
      docRef,
      {
        ...configs,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${APP_CONFIG_COL}/global_settings`);
  }
}

/**
 * Subscribe to App Configurations
 */
export function subscribeToAppConfig(
  onUpdate: (config: {
    whatsAppConfig?: WhatsAppConfig;
    triggerConfig?: TriggerConfig;
    googleSheetsConfig?: GoogleSheetsConfig;
  }) => void
) {
  const docRef = doc(db, APP_CONFIG_COL, 'global_settings');

  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        onUpdate(docSnap.data() as any);
      }
    },
    (error) => {
      console.warn('AppConfig listener error:', error);
    }
  );
}

/**
 * Save declared Public Holidays map to Cloud Firestore
 */
export async function saveHolidaysToCloud(
  holidays: Record<string, OfficialHoliday | string>
): Promise<void> {
  const docRef = doc(db, APP_CONFIG_COL, 'holidays_registry');
  try {
    const payload: Record<string, any> = {};
    for (const [k, v] of Object.entries(holidays)) {
      if (typeof v === 'string') {
        payload[k] = {
          date: k,
          title: v,
          declaredBy: 'Divisional Administration',
          declaredAt: new Date().toISOString(),
        };
      } else if (v && typeof v === 'object') {
        payload[k] = { ...v };
      }
    }
    // Always guarantee 2026-08-26 is included
    if (!payload['2026-08-26']) {
      payload['2026-08-26'] = {
        date: '2026-08-26',
        title: 'Official Public Holiday (26/08/2026)',
        declaredBy: 'Government Gazette Notification',
        declaredAt: '2026-08-25T18:00:00.000Z',
        notes: 'Gazetted Public Holiday - Excluded from all pendency',
      };
    }

    await setDoc(
      docRef,
      {
        holidays: payload,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    setInMemoryHolidays(payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${APP_CONFIG_COL}/holidays_registry`);
  }
}

/**
 * Realtime subscription to declared Public Holidays across all connected clients
 */
export function subscribeToHolidays(
  onUpdate: (holidays: Record<string, OfficialHoliday>) => void,
  onError?: (err: any) => void
) {
  const docRef = doc(db, APP_CONFIG_COL, 'holidays_registry');
  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const holidaysMap = (data && data.holidays) || {};
        setInMemoryHolidays(holidaysMap);
        onUpdate(holidaysMap);
      }
    },
    (error) => {
      console.warn('Realtime Holidays listener error:', error);
      if (onError) onError(error);
    }
  );
}

/**
 * Fetch declared Public Holidays from Cloud Firestore
 */
export async function fetchHolidaysFromCloud(): Promise<Record<string, OfficialHoliday>> {
  const docRef = doc(db, APP_CONFIG_COL, 'holidays_registry');
  try {
    const snap = await getDocs(collection(db, APP_CONFIG_COL));
    for (const d of snap.docs) {
      if (d.id === 'holidays_registry') {
        const data = d.data();
        const map = (data && data.holidays) || {};
        setInMemoryHolidays(map);
        return map;
      }
    }
  } catch (e) {
    console.warn('Fetch holidays error:', e);
  }
  return {};
}

/**
 * Save Article Categories configuration to Cloud Firestore
 */
export async function saveArticleCategoriesToCloud(
  categories: ArticleCategoryConfig[]
): Promise<void> {
  const docRef = doc(db, APP_CONFIG_COL, 'article_categories');
  try {
    await setDoc(
      docRef,
      {
        categories,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${APP_CONFIG_COL}/article_categories`);
  }
}

/**
 * Ensure legacy stored article category configs (e.g. older 9-category docs)
 * automatically include newer system defaults like Medical without duplicating
 * an admin-added category with a custom key.
 */
export function mergeDefaultArticleCategories(stored: ArticleCategoryConfig[]): ArticleCategoryConfig[] {
  const list = Array.isArray(stored) ? [...stored] : [];
  const norm = (s?: string) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');

  for (const defCat of DEFAULT_ARTICLE_CATEGORIES) {
    const defKey = norm(defCat.key);
    const defCode = norm(defCat.code);
    const defLabel = norm(defCat.label);
    const alreadyExists = list.some((c) => {
      const k = norm(c.key);
      const code = norm(c.code);
      const lbl = norm(c.label);
      return (
        k === defKey ||
        code === defCode ||
        lbl === defLabel ||
        (defKey === 'medical' && (k.startsWith('medical') || k.startsWith('med') || lbl.includes('medical')))
      );
    });
    if (!alreadyExists) {
      list.push({ ...defCat, sortOrder: list.length + 1 });
    }
  }
  return list;
}

/**
 * Subscribe to Article Categories configuration in real time
 */
export function subscribeToArticleCategories(
  onUpdate: (categories: ArticleCategoryConfig[]) => void,
  onError?: (err: any) => void
) {
  const docRef = doc(db, APP_CONFIG_COL, 'article_categories');
  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data && Array.isArray(data.categories) && data.categories.length > 0) {
          onUpdate(mergeDefaultArticleCategories(data.categories));
          return;
        }
      }
      // Fallback to default categories if not yet stored
      onUpdate(DEFAULT_ARTICLE_CATEGORIES);
    },
    (error) => {
      console.warn('Realtime article categories listener error:', error);
      if (onError) onError(error);
      onUpdate(DEFAULT_ARTICLE_CATEGORIES);
    }
  );
}

