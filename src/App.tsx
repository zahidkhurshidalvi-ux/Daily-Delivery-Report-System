import React, { useState, useEffect, useRef } from 'react';
import { User, DailyReport, PostOffice, Postman, WhatsAppConfig, TriggerConfig, SystemLog, ArticleCategoryConfig } from './types';
import {
  INITIAL_POST_OFFICES,
  INITIAL_USERS,
  INITIAL_REPORTS,
  INITIAL_WHATSAPP_CONFIG,
  INITIAL_TRIGGER_CONFIG,
  DEFAULT_ARTICLE_CATEGORIES,
} from './data/initialData';
import {
  cleanAndFilterPostOffices,
  cleanAndFilterReports,
  getTodayDateString,
  isInvalidPostOfficeName,
  isSunday,
  isHoliday,
  normalizeDateToIso,
  SYSTEM_LAUNCH_DATE,
} from './utils/calculations';
import { safeStorage } from './utils/storage';
import {
  subscribeToPostOffices,
  subscribeToDailyReports,
  fetchAllDailyReportsFromCloud,
  savePostOfficeToCloud,
  deletePostOfficeFromCloud,
  syncAllOfficesToCloud,
  replaceAllOfficesInCloud,
  saveDailyReportToCloud,
  deleteDailyReportFromCloud,
  saveAppConfigToCloud,
  subscribeToAppConfig,
  subscribeToHolidays,
  subscribeToArticleCategories,
  saveArticleCategoriesToCloud,
  mergeDefaultArticleCategories,
} from './services/cloudDatabase';
import { Header } from './components/Header';
import { Sidebar, NavTab } from './components/Sidebar';
import { DailyReportForm } from './components/DailyReportForm';
import { LoginModal } from './components/LoginModal';
import { NetworkStatusBanner } from './components/NetworkStatusBanner';

import { Dashboard } from './components/Dashboard';
import { ReportsList } from './components/ReportsList';
import { PostOfficesManager } from './components/PostOfficesManager';
import { ReportFieldsManager } from './components/ReportFieldsManager';
import { PendingReports } from './components/PendingReports';
import { HolidayManager } from './components/HolidayManager';
import { PdfExportView } from './components/PdfExportView';
import { WhatsAppAndTriggers } from './components/WhatsAppAndTriggers';
import { UserManagement } from './components/UserManagement';
import { IssueExplanation } from './components/IssueExplanation';
import { SystemLogs } from './components/SystemLogs';

// Helper function to intelligently merge postmen lists
function mergePostmenLists(existing?: Postman[], incoming?: Postman[]): Postman[] {
  const ex = Array.isArray(existing) ? existing : [];
  const inc = Array.isArray(incoming) ? incoming : [];
  if (inc.length === 0) return ex;
  if (ex.length === 0) return inc;

  const map = new Map<string, Postman>();
  ex.forEach((p) => {
    const key = p.id || (p.name || '').toLowerCase().trim();
    if (key) map.set(key, { ...p });
  });
  inc.forEach((p) => {
    const key = p.id || (p.name || '').toLowerCase().trim();
    if (key) {
      const prev = map.get(key);
      map.set(key, { ...(prev || {}), ...p });
    }
  });
  return Array.from(map.values());
}

// Helper function to merge two post office lists preserving contact numbers and mobile numbers
function mergeOfficesPreservingData(current: PostOffice[], incoming: PostOffice[]): PostOffice[] {
  const officeMap = new Map<string, PostOffice>();

  current.forEach((po) => {
    if (po && po.name) {
      const key = po.name.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
      if (key) {
        officeMap.set(key, { ...po });
      }
    }
  });

  incoming.forEach((inc) => {
    if (!inc || !inc.name) return;
    const key = inc.name.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    if (!key) return;
    const existing = officeMap.get(key);
    if (existing) {
      const mergedPostmen = mergePostmenLists(existing.postmen, inc.postmen);
      officeMap.set(key, {
        ...existing,
        ...inc,
        id: existing.id || inc.id,
        // Preserve mobile number if incoming is empty but existing has one
        mobileNumber: (inc.mobileNumber && inc.mobileNumber.trim()) || existing.mobileNumber || '',
        postmasterName: (inc.postmasterName && inc.postmasterName.trim()) || existing.postmasterName || 'Postmaster',
        status: inc.status || existing.status || 'ACTIVE',
        initialBalance: typeof inc.initialBalance === 'number' ? inc.initialBalance : existing.initialBalance,
        postmen: mergedPostmen,
      });
    } else {
      officeMap.set(key, { ...inc, postmen: Array.isArray(inc.postmen) ? inc.postmen : [] });
    }
  });

  return cleanAndFilterPostOffices(Array.from(officeMap.values()));
}

export default function App() {
  const today = getTodayDateString();

  // Primary State Persistence with robust fail-safe error handling
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [showAdminLoginModal, setShowAdminLoginModal] = useState<boolean>(false);

  const [postOffices, setPostOffices] = useState<PostOffice[]>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_offices');
      const rawList: PostOffice[] = saved ? JSON.parse(saved) : INITIAL_POST_OFFICES;
      return cleanAndFilterPostOffices(rawList);
    } catch {
      return cleanAndFilterPostOffices(INITIAL_POST_OFFICES);
    }
  });

  const postOfficesRef = useRef<PostOffice[]>(postOffices);
  useEffect(() => {
    postOfficesRef.current = postOffices;
  }, [postOffices]);

  const [users, setUsers] = useState<User[]>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_users');
      return saved ? JSON.parse(saved) : INITIAL_USERS;
    } catch {
      return INITIAL_USERS;
    }
  });

  const [reports, setReports] = useState<DailyReport[]>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_reports');
      const rawList: DailyReport[] = saved ? JSON.parse(saved) : INITIAL_REPORTS;
      return cleanAndFilterReports(rawList);
    } catch {
      return cleanAndFilterReports(INITIAL_REPORTS);
    }
  });

  const [whatsAppConfig, setWhatsAppConfig] = useState<WhatsAppConfig>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_whatsapp');
      return saved ? JSON.parse(saved) : INITIAL_WHATSAPP_CONFIG;
    } catch {
      return INITIAL_WHATSAPP_CONFIG;
    }
  });

  const [triggerConfig, setTriggerConfig] = useState<TriggerConfig>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_triggers');
      return saved ? JSON.parse(saved) : INITIAL_TRIGGER_CONFIG;
    } catch {
      return INITIAL_TRIGGER_CONFIG;
    }
  });

  const [categories, setCategories] = useState<ArticleCategoryConfig[]>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_categories');
      return saved ? mergeDefaultArticleCategories(JSON.parse(saved)) : DEFAULT_ARTICLE_CATEGORIES;
    } catch {
      return DEFAULT_ARTICLE_CATEGORIES;
    }
  });

  const handleSaveCategories = async (newCategories: ArticleCategoryConfig[]) => {
    setCategories(newCategories);
    safeStorage.setItem('pakpost_categories', JSON.stringify(newCategories));
    await saveArticleCategoriesToCloud(newCategories);
  };

  const [logs, setLogs] = useState<SystemLog[]>([
    {
      id: 'log-1',
      timestamp: new Date().toLocaleString(),
      user: 'admin',
      role: 'ADMIN',
      action: 'SYSTEM_BOOT',
      details: 'Pakistan Post Daily Delivery Reporting System & Permanent Cloud Database connected.',
      type: 'INFO',
    },
  ]);

  // If Admin is logged in, show Dashboard by default
  // If Public user, show Submit Daily Report by default for quick data filling
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    return currentUser?.role === 'ADMIN' ? 'dashboard' : 'daily-reports';
  });
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [editingReport, setEditingReport] = useState<DailyReport | null>(null);

  // Auto-Refresh state
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(() => {
    try {
      const saved = safeStorage.getItem('pakpost_auto_refresh');
      return saved ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(new Date());

  // Logging Helper
  const logAction = (action: string, details: string, type: 'INFO' | 'WARNING' | 'SUCCESS' | 'ERROR' = 'INFO') => {
    const newLog: SystemLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleString(),
      user: currentUser ? currentUser.username : 'SYSTEM',
      role: currentUser ? currentUser.role : 'PUBLIC',
      action,
      details,
      type,
    };
    setLogs((prev) => [newLog, ...prev]);
  };

  // 1. Permanent Real-time Cloud Subscriptions across all Mobile & Desktop devices
  useEffect(() => {

    const unsubOffices = subscribeToPostOffices(
      (cloudOffices, meta) => {
        // If offline with an empty cache while localStorage still has user offices, keep current list until online
        if (meta?.fromCache && (!cloudOffices || cloudOffices.length === 0) && postOfficesRef.current.length > 0) {
          return;
        }
        // Firestore is the authoritative source of truth — never resurrect deleted/dummy offices from localStorage
        const cleanCloud = cleanAndFilterPostOffices(cloudOffices || []);
        setPostOffices(cleanCloud);
        postOfficesRef.current = cleanCloud;
        safeStorage.setItem('pakpost_offices', JSON.stringify(cleanCloud));
        setLastRefreshedAt(new Date());
      },
      (err) => {
        console.warn('Realtime cloud offices subscription:', err);
      }
    );

    const unsubReports = subscribeToDailyReports(
      (cloudReports) => {
        if (cloudReports && cloudReports.length > 0) {
          setReports(cleanAndFilterReports(cloudReports));
          setLastRefreshedAt(new Date());
        }
      },
      (err) => {
        console.warn('Realtime cloud reports subscription:', err);
      }
    );

    const unsubConfig = subscribeToAppConfig((cfg) => {
      if (cfg.whatsAppConfig) setWhatsAppConfig(cfg.whatsAppConfig);
      if (cfg.triggerConfig) setTriggerConfig(cfg.triggerConfig);
    });

    const unsubHolidays = subscribeToHolidays(() => {
      setReports((prev) => [...cleanAndFilterReports(prev)]);
      setLastRefreshedAt(new Date());
    });

    const unsubCategories = subscribeToArticleCategories((cloudCats) => {
      if (cloudCats && cloudCats.length > 0) {
        setCategories(cloudCats);
        safeStorage.setItem('pakpost_categories', JSON.stringify(cloudCats));
      }
    });

    return () => {
      unsubOffices();
      unsubReports();
      unsubConfig();
      unsubHolidays();
      unsubCategories();
    };
  }, []);

  const handleRefreshData = async () => {
    try {
      const freshReports = await fetchAllDailyReportsFromCloud();
      if (freshReports && freshReports.length > 0) {
        setReports(freshReports);
      }
    } catch (e) {
      console.warn('Manual fetch error:', e);
    }
    setLastRefreshedAt(new Date());
  };

  useEffect(() => {
    safeStorage.setItem('pakpost_auto_refresh', JSON.stringify(autoRefreshEnabled));
    if (!autoRefreshEnabled) return;

    const intervalId = setInterval(() => {
      handleRefreshData();
    }, 60000);

    return () => clearInterval(intervalId);
  }, [autoRefreshEnabled]);

  // Sync safeStorage for offline durability
  useEffect(() => {
    safeStorage.setItem('pakpost_offices', JSON.stringify(postOffices));
  }, [postOffices]);

  useEffect(() => {
    safeStorage.setItem('pakpost_reports', JSON.stringify(reports));
  }, [reports]);

  useEffect(() => {
    safeStorage.setItem('pakpost_users', JSON.stringify(users));
  }, [users]);

  useEffect(() => {
    safeStorage.setItem('pakpost_whatsapp', JSON.stringify(whatsAppConfig));
  }, [whatsAppConfig]);

  useEffect(() => {
    safeStorage.setItem('pakpost_triggers', JSON.stringify(triggerConfig));
  }, [triggerConfig]);

  useEffect(() => {
    if (currentUser) {
      safeStorage.setItem('pakpost_user', JSON.stringify(currentUser));
    } else {
      safeStorage.removeItem('pakpost_user');
    }
  }, [currentUser]);

  // Login & Logout
  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    setShowAdminLoginModal(false);
    if (user.role === 'ADMIN') {
      setActiveTab('dashboard');
    }
    logAction('USER_LOGIN', `Logged in as ${user.username} (${user.role})`, 'SUCCESS');
  };

  const handleLogout = () => {
    if (currentUser) {
      logAction('USER_LOGOUT', `Logged out user ${currentUser.username}`);
    }
    setCurrentUser(null);
    setActiveTab('daily-reports');
  };

  // Submit/Edit Daily Report Handler
  const handleSubmitDailyReport = async (
    reportData: Omit<DailyReport, 'id' | 'submittedAt'>,
    isEdit: boolean
  ) => {
    const officeNameSafe = (reportData.officeName || 'office').replace(/[^a-zA-Z0-9_.-]/g, '_');
    const normOffice = (name: string) => String(name || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    const reportDateIso = normalizeDateToIso(reportData.date) || reportData.date;
    const targetOfficeNorm = normOffice(reportData.officeName);

    const existingRep = reports.find(
      (r) =>
        (editingReport && r.id === editingReport.id) ||
        (normOffice(r.officeName) === targetOfficeNorm &&
          (normalizeDateToIso(r.date) || r.date) === reportDateIso)
    );

    if (existingRep || (isEdit && editingReport)) {
      const targetId = existingRep?.id || editingReport?.id || `rep-${reportDateIso}-${officeNameSafe}`;
      const updatedReportRecord: DailyReport = {
        ...(existingRep || editingReport || {}),
        ...reportData,
        date: reportDateIso,
        id: targetId,
        submittedAt: existingRep?.submittedAt || editingReport?.submittedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const updatedReports = reports.map((r) =>
        r.id === targetId ||
        (normOffice(r.officeName) === targetOfficeNorm &&
          (normalizeDateToIso(r.date) || r.date) === reportDateIso)
          ? updatedReportRecord
          : r
      );
      if (!updatedReports.some((r) => r.id === targetId)) {
        updatedReports.unshift(updatedReportRecord);
      }
      setReports(updatedReports);
      await saveDailyReportToCloud(updatedReportRecord);
      logAction(
        'REPORT_UPDATE',
        `Updated report for ${reportData.officeName} on ${reportDateIso}. Closing Bal: ${reportData.closingBalance}`
      );
      setEditingReport(null);
    } else {
      const newReportRecord: DailyReport = {
        ...reportData,
        date: reportDateIso,
        id: `rep-${reportDateIso}-${officeNameSafe}`,
        submittedAt: new Date().toISOString(),
      };
      setReports((prev) => {
        const filtered = prev.filter(
          (r) =>
            r.id !== newReportRecord.id &&
            !(
              normOffice(r.officeName) === targetOfficeNorm &&
              (normalizeDateToIso(r.date) || r.date) === reportDateIso
            )
        );
        return [newReportRecord, ...filtered];
      });
      await saveDailyReportToCloud(newReportRecord);
      logAction(
        'REPORT_SUBMIT',
        `Submitted daily report for ${reportData.officeName} on ${reportDateIso}. Closing Bal: ${reportData.closingBalance}`
      );
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    const target = reports.find((r) => r.id === reportId);
    if (target) {
      const remainingReports = reports.filter((r) => r.id !== reportId);
      setReports(remainingReports);
      await deleteDailyReportFromCloud(reportId);
      logAction('REPORT_DELETE', `Deleted report ${reportId} for ${target.officeName}`);
    }
  };

  // Master Data Office CRUD
  const handleSaveOffice = async (office: PostOffice) => {
    if (!office.name || isInvalidPostOfficeName(office.name)) return;
    let updated: PostOffice[];
    const targetNameLower = (office.name || '').toLowerCase().trim();
    const exists = postOffices.some(
      (p) => p.id === office.id || (p.name || '').toLowerCase().trim() === targetNameLower
    );
    if (exists) {
      updated = postOffices.map((p) => {
        if (p.id === office.id || (p.name || '').toLowerCase().trim() === targetNameLower) {
          const mergedPostmen = office.postmen !== undefined ? office.postmen : (p.postmen || []);
          return {
            ...p,
            ...office,
            id: p.id || office.id,
            mobileNumber: office.mobileNumber !== undefined ? office.mobileNumber : p.mobileNumber,
            postmen: mergedPostmen,
          };
        }
        return p;
      });
      logAction('MASTER_OFFICE_UPDATE', `Updated office master record for ${office.name} with contact ${office.mobileNumber || 'N/A'}`);
    } else {
      updated = [...postOffices, office];
      logAction('MASTER_OFFICE_ADD', `Added new post office: ${office.name} with contact ${office.mobileNumber || 'N/A'}`);
    }
    const cleaned = cleanAndFilterPostOffices(updated);
    setPostOffices(cleaned);
    postOfficesRef.current = cleaned;
    safeStorage.setItem('pakpost_offices', JSON.stringify(cleaned));

    // Find the exact merged and cleaned office record to persist to Firestore
    const officeToPersist = cleaned.find(
      (p) => p.id === office.id || (p.name || '').toLowerCase().trim() === targetNameLower
    ) || office;
    await savePostOfficeToCloud(officeToPersist);
  };

  const handleToggleOfficeStatus = async (officeId: string) => {
    const target = postOffices.find((p) => p.id === officeId);
    if (!target) return;
    const newStatus = target.status === 'ACTIVE' ? ('INACTIVE' as const) : ('ACTIVE' as const);
    const updatedOffice = { ...target, status: newStatus };
    const updated = postOffices.map((p) => (p.id === officeId ? updatedOffice : p));
    const cleaned = cleanAndFilterPostOffices(updated);
    setPostOffices(cleaned);
    postOfficesRef.current = cleaned;
    safeStorage.setItem('pakpost_offices', JSON.stringify(cleaned));
    await savePostOfficeToCloud(updatedOffice);
    logAction('MASTER_STATUS_TOGGLE', `Toggled office status for ${target.name} to ${newStatus}`);
  };

  const handleDeleteOffice = async (officeId: string) => {
    const target = postOffices.find((p) => p.id === officeId);
    const updated = postOffices.filter((p) => p.id !== officeId);
    const cleaned = cleanAndFilterPostOffices(updated);
    setPostOffices(cleaned);
    postOfficesRef.current = cleaned;
    safeStorage.setItem('pakpost_offices', JSON.stringify(cleaned));
    await deletePostOfficeFromCloud(officeId);
    logAction('MASTER_OFFICE_DELETE', `Deleted post office: ${target?.name || officeId}`, 'WARNING');
  };

  const handleBulkImportOffices = async (imported: PostOffice[], replaceExisting: boolean) => {
    const validImported = cleanAndFilterPostOffices(imported);
    let cleaned: PostOffice[];

    if (replaceExisting) {
      // Strictly replace directory with ONLY the imported list, preserving matched postmen/IDs only for offices in validImported
      const currentMap = new Map<string, PostOffice>();
      postOffices.forEach((po) => {
        const key = (po.name || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
        if (key) currentMap.set(key, po);
      });
      const replacedList = validImported.map((inc) => {
        const key = (inc.name || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
        const existing = key ? currentMap.get(key) : undefined;
        if (existing) {
          return {
            ...inc,
            id: existing.id || inc.id,
            mobileNumber: (inc.mobileNumber && inc.mobileNumber.trim()) || existing.mobileNumber || '',
            postmasterName:
              inc.postmasterName && inc.postmasterName !== 'Postmaster'
                ? inc.postmasterName
                : existing.postmasterName || 'Postmaster',
            status: inc.status || existing.status || 'ACTIVE',
            initialBalance:
              typeof inc.initialBalance === 'number' && inc.initialBalance > 0
                ? inc.initialBalance
                : existing.initialBalance || 0,
            postmen:
              Array.isArray(inc.postmen) && inc.postmen.length > 0
                ? mergePostmenLists(existing.postmen, inc.postmen)
                : existing.postmen || [],
          };
        }
        return inc;
      });
      cleaned = cleanAndFilterPostOffices(replacedList);
      setPostOffices(cleaned);
      postOfficesRef.current = cleaned;
      safeStorage.setItem('pakpost_offices', JSON.stringify(cleaned));
      await replaceAllOfficesInCloud(cleaned);
    } else {
      const combined = mergeOfficesPreservingData(postOffices, validImported);
      cleaned = cleanAndFilterPostOffices(combined);
      setPostOffices(cleaned);
      postOfficesRef.current = cleaned;
      safeStorage.setItem('pakpost_offices', JSON.stringify(cleaned));
      await syncAllOfficesToCloud(cleaned);
    }

    logAction(
      'MASTER_OFFICE_BULK_IMPORT',
      `Imported ${validImported.length} offices (${replaceExisting ? 'Replaced existing directory' : 'Appended to directory'}).`
    );
  };

  const handleClearAllOffices = async () => {
    setPostOffices([]);
    postOfficesRef.current = [];
    safeStorage.setItem('pakpost_offices', JSON.stringify([]));
    await replaceAllOfficesInCloud([]);
    logAction('MASTER_OFFICE_CLEAR_ALL', 'Cleared all post offices from master directory', 'WARNING');
  };

  // Password Update
  const handleChangePassword = (username: string, newPass: string) => {
    setUsers((prev) =>
      prev.map((u) => (u.username === username ? { ...u, passwordHash: newPass } : u))
    );
    logAction('PASSWORD_CHANGED', `Changed password for user ${username}`);
  };

  // Automated Trigger Manual Execution
  const handleRunTrigger = (triggerType: 'REMINDER_5PM' | 'BACKUP_1159PM' | 'ROLLOVER_1205AM') => {
    const nowStr = new Date().toLocaleString();
    if (triggerType === 'REMINDER_5PM') {
      setTriggerConfig((prev) => ({ ...prev, lastReminderRun: nowStr }));
      logAction('TRIGGER_REMINDER_RUN', 'Executed 5:00 PM Trigger: Generated WhatsApp missing report alerts.');
    } else if (triggerType === 'BACKUP_1159PM') {
      setTriggerConfig((prev) => ({ ...prev, lastBackupRun: nowStr }));
      logAction(
        'TRIGGER_BACKUP_RUN',
        `Executed 11:59 PM Trigger: Backed up ${reports.length} daily delivery reports.`
      );
    } else if (triggerType === 'ROLLOVER_1205AM') {
      const latestClosingMap: Record<string, number> = {};
      reports.forEach((r) => {
        latestClosingMap[r.officeName] = r.closingBalance;
      });

      const updated = postOffices.map((po) => ({
        ...po,
        initialBalance: latestClosingMap[po.name] !== undefined ? latestClosingMap[po.name] : po.initialBalance,
      }));

      const cleaned = cleanAndFilterPostOffices(updated);
      setPostOffices(cleaned);
      syncAllOfficesToCloud(cleaned);
      setTriggerConfig((prev) => ({ ...prev, lastRolloverRun: nowStr }));
      logAction(
        'TRIGGER_ROLLOVER_RUN',
        'Executed 12:05 AM Trigger: Carried forward closing balances for all post offices.'
      );
    }
  };

  // Calculate pending office count for today with useMemo to avoid recomputing on every keystroke
  const pendingCountToday = React.useMemo(() => {
    const isTodaySunday = isSunday(today);
    const isTodayHoliday = isHoliday(today);
    const isTodayPreLaunch = today < SYSTEM_LAUNCH_DATE || today === '2026-07-29';
    if (isTodaySunday || isTodayHoliday || isTodayPreLaunch) return 0;

    const todayIso = normalizeDateToIso(today) || today;
    const submittedSet = new Set<string>();
    for (const r of reports) {
      if (
        (normalizeDateToIso(r.date) || r.date) === todayIso &&
        r.submittedBy !== 'NOT_SUBMITTED' &&
        !r.remarks?.includes('Report not submitted')
      ) {
        submittedSet.add(String(r.officeName || '').toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
      }
    }

    let count = 0;
    for (const po of postOffices) {
      if (po.status === 'ACTIVE') {
        const key = String(po.name || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
        if (!submittedSet.has(key)) {
          count++;
        }
      }
    }
    return count;
  }, [postOffices, reports, today]);

  return (
    <div className="min-h-screen bg-[#F0F2F5] text-slate-800 font-sans flex flex-col">
      {/* Network Connectivity & Offline / Online Alert */}
      <NetworkStatusBanner />

      {/* Optional Admin Login Modal */}
      {showAdminLoginModal && (
        <LoginModal
          users={users}
          postOffices={postOffices}
          onLoginSuccess={handleLoginSuccess}
          onClose={() => setShowAdminLoginModal(false)}
        />
      )}

      {/* Top Header Navbar */}
      <Header
        currentUser={currentUser}
        onLogout={handleLogout}
        pendingCount={pendingCountToday}
        onNavigatePending={() => setActiveTab('pending-reports')}
        onOpenAdminLogin={() => setShowAdminLoginModal(true)}
        autoRefreshEnabled={autoRefreshEnabled}
        onToggleAutoRefresh={() => setAutoRefreshEnabled((prev) => !prev)}
        onManualRefresh={handleRefreshData}
        lastRefreshedAt={lastRefreshedAt}
      />

      {/* Main Body */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Left Sidebar Menu */}
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          userRole={currentUser ? currentUser.role : 'PUBLIC'}
          pendingCount={pendingCountToday}
          onOpenAdminLogin={() => setShowAdminLoginModal(true)}
        />

        {/* Content Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto max-w-7xl">
          {activeTab === 'dashboard' && (
            <Dashboard
              reports={reports}
              postOffices={postOffices}
              selectedDate={selectedDate}
              setSelectedDate={setSelectedDate}
              onNavigateNewReport={() => setActiveTab('daily-reports')}
              onNavigatePending={() => setActiveTab('pending-reports')}
            />
          )}

          {activeTab === 'daily-reports' && (
            <DailyReportForm
              postOffices={postOffices}
              reports={reports}
              categories={categories}
              onSubmitReport={handleSubmitDailyReport}
              editingReport={editingReport}
              onCancelEdit={() => setEditingReport(null)}
              currentUser={currentUser}
              onViewPending={() => setActiveTab('pending-reports')}
            />
          )}

          {activeTab === 'admin-reports' && (
            <ReportsList
              reports={reports}
              postOffices={postOffices}
              categories={categories}
              selectedDate={selectedDate}
              setSelectedDate={setSelectedDate}
              currentUser={currentUser}
              onDeleteReport={handleDeleteReport}
              onNavigatePending={() => setActiveTab('pending-reports')}
              onEditReport={(rep) => {
                setEditingReport(rep);
                setActiveTab('daily-reports');
              }}
              onLogAction={logAction}
            />
          )}

          {activeTab === 'pending-reports' && (
            <PendingReports
              postOffices={postOffices}
              reports={reports}
              selectedDate={selectedDate}
              setSelectedDate={setSelectedDate}
              whatsAppConfig={whatsAppConfig}
              onLogAction={logAction}
              onNavigateExplanation={(officeName) => {
                setActiveTab('issue-explanation');
              }}
            />
          )}

          {activeTab === 'report-fields' && (
            <ReportFieldsManager
              categories={categories}
              onSaveCategories={handleSaveCategories}
              onLogAction={logAction}
            />
          )}

          {activeTab === 'holidays' && (
            <HolidayManager
              onNavigateDate={(d) => {
                setSelectedDate(d);
                setActiveTab('pending-reports');
              }}
              onHolidayUpdated={() => {
                setReports((prev) => [...cleanAndFilterReports(prev)]);
              }}
              currentUsername={currentUser ? currentUser.username : 'Admin'}
            />
          )}

          {activeTab === 'post-offices' && (
            <PostOfficesManager
              postOffices={postOffices}
              onSaveOffice={handleSaveOffice}
              onDeleteOffice={handleDeleteOffice}
              onToggleStatus={handleToggleOfficeStatus}
              onBulkImportOffices={handleBulkImportOffices}
              onClearAllOffices={handleClearAllOffices}
            />
          )}

          {activeTab === 'pdf-exports' && (
            <PdfExportView
              reports={reports}
              postOffices={postOffices}
              selectedDate={selectedDate}
              setSelectedDate={setSelectedDate}
            />
          )}

          {activeTab === 'whatsapp-triggers' && (
            <WhatsAppAndTriggers
              whatsAppConfig={whatsAppConfig}
              triggerConfig={triggerConfig}
              onSaveWhatsApp={(newCfg) => {
                setWhatsAppConfig(newCfg);
                saveAppConfigToCloud({ whatsAppConfig: newCfg });
              }}
              onRunTriggerManually={handleRunTrigger}
            />
          )}

          {activeTab === 'users' && (
            <UserManagement
              users={users}
              postOffices={postOffices}
              currentUser={currentUser}
              onChangePassword={handleChangePassword}
            />
          )}

          {activeTab === 'issue-explanation' && (
            <IssueExplanation
              postOffices={postOffices}
              reports={reports}
              selectedDate={selectedDate}
              currentUser={currentUser}
              onLogAction={logAction}
            />
          )}

          {activeTab === 'logs' && <SystemLogs logs={logs} />}
        </main>
      </div>
    </div>
  );
}
