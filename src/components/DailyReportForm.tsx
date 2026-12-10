import React, { useState, useEffect, useMemo } from 'react';
import { DailyReport, PostOffice, User, ArticleCategoryConfig } from '../types';
import { DEFAULT_ARTICLE_CATEGORIES } from '../data/initialData';
import {
  calculateClosingBalance,
  validateReportFields,
  formatNumber,
  getTodayDateString,
  formatDatePK,
  cleanAndFilterPostOffices,
  isSunday,
  normalizeDateToIso,
  getMissingDatesForOffice,
  getCategoryCount,
  SYSTEM_LAUNCH_DATE,
} from '../utils/calculations';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Calculator,
  Save,
  FileText,
  Loader2,
  ShieldCheck,
  Calendar,
  Clock,
  ArrowRight,
  ArrowLeft,
  Check,
  X,
  Eye,
  UserCheck,
  PackageCheck,
  Inbox,
  Send,
  Sliders,
  TrendingUp,
} from 'lucide-react';

interface DailyReportFormProps {
  currentUser: User | null;
  postOffices: PostOffice[];
  reports: DailyReport[];
  categories?: ArticleCategoryConfig[];
  onSubmitReport: (report: Omit<DailyReport, 'id' | 'submittedAt'>, isEdit: boolean) => Promise<any> | void;
  editingReport?: DailyReport | null;
  onCancelEdit?: () => void;
  onViewPending?: () => void;
}

export const DailyReportForm: React.FC<DailyReportFormProps> = ({
  currentUser,
  postOffices,
  reports,
  categories = DEFAULT_ARTICLE_CATEGORIES,
  onSubmitReport,
  editingReport,
  onCancelEdit,
  onViewPending,
}) => {
  const today = getTodayDateString();

  // Active categories configured by admin (or default Pakistan Post categories)
  const activeCategories = useMemo(() => {
    const list = categories && categories.length > 0 ? categories : DEFAULT_ARTICLE_CATEGORIES;
    return list.filter((c) => c.enabled).sort((a, b) => a.sortOrder - b.sortOrder);
  }, [categories]);

  // Always sort clean post offices in ascending alphabetical order (A to Z)
  const sortedPostOffices = cleanAndFilterPostOffices(postOffices);

  // Check URL parameter for pre-selected post office
  const getUrlOfficeName = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const name = params.get('office') || params.get('po');
      if (name && sortedPostOffices.some((p) => (p.name || '').toLowerCase() === name.toLowerCase())) {
        return sortedPostOffices.find((p) => (p.name || '').toLowerCase() === name.toLowerCase())?.name || '';
      }
    } catch {
      // ignore
    }
    return '';
  };

  const initialOfficeName =
    editingReport
      ? editingReport.officeName
      : getUrlOfficeName() ||
        (currentUser?.role === 'POST_OFFICE' && currentUser.officeName
          ? currentUser.officeName
          : sortedPostOffices[0]?.name || '');

  // Form State
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [date, setDate] = useState<string>(editingReport ? editingReport.date : today);
  const [selectedOfficeName, setSelectedOfficeName] = useState<string>(initialOfficeName);

  // Opening / Last Balance (Total articles brought forward)
  const [lastBalance, setLastBalance] = useState<string>(
    editingReport ? String(editingReport.lastBalance) : ''
  );

  // Category Breakdowns: key -> quantity
  const [receivedByCategory, setReceivedByCategory] = useState<Record<string, string>>(() => {
    if (editingReport?.receivedBreakdown) {
      const initial: Record<string, string> = {};
      Object.entries(editingReport.receivedBreakdown).forEach(([k, v]) => {
        initial[k] = String(v);
      });
      // Migrate legacy RGL subcategories if editing older report
      if (!initial.rgl && (initial.rgl_international || initial.rgl_domestic || initial.rgl_insured)) {
        initial.rgl = String(
          (Number(initial.rgl_international) || 0) +
          (Number(initial.rgl_domestic) || 0) +
          (Number(initial.rgl_insured) || 0)
        );
      }
      // Migrate legacy Parcel subcategories if editing older report
      if (!initial.parcel && (initial.parcel_international || initial.parcel_domestic || initial.parcel_insured)) {
        initial.parcel = String(
          (Number(initial.parcel_international) || 0) +
          (Number(initial.parcel_domestic) || 0) +
          (Number(initial.parcel_insured) || 0)
        );
      }
      if (!initial.mo && initial.money_order) {
        initial.mo = String(initial.money_order);
      }
      activeCategories.forEach((cat) => {
        if (initial[cat.key] === undefined) {
          const resolved = getCategoryCount(editingReport.receivedBreakdown, cat.key, categories);
          if (editingReport.receivedBreakdown && Object.keys(editingReport.receivedBreakdown).length > 0) {
            initial[cat.key] = String(resolved);
          }
        }
      });
      return initial;
    }
    return {};
  });

  const [deliveredByCategory, setDeliveredByCategory] = useState<Record<string, string>>(() => {
    if (editingReport?.deliveredBreakdown) {
      const initial: Record<string, string> = {};
      Object.entries(editingReport.deliveredBreakdown).forEach(([k, v]) => {
        initial[k] = String(v);
      });
      // Migrate legacy RGL subcategories if editing older report
      if (!initial.rgl && (initial.rgl_international || initial.rgl_domestic || initial.rgl_insured)) {
        initial.rgl = String(
          (Number(initial.rgl_international) || 0) +
          (Number(initial.rgl_domestic) || 0) +
          (Number(initial.rgl_insured) || 0)
        );
      }
      // Migrate legacy Parcel subcategories if editing older report
      if (!initial.parcel && (initial.parcel_international || initial.parcel_domestic || initial.parcel_insured)) {
        initial.parcel = String(
          (Number(initial.parcel_international) || 0) +
          (Number(initial.parcel_domestic) || 0) +
          (Number(initial.parcel_insured) || 0)
        );
      }
      if (!initial.mo && initial.money_order) {
        initial.mo = String(initial.money_order);
      }
      activeCategories.forEach((cat) => {
        if (initial[cat.key] === undefined) {
          const resolved = getCategoryCount(editingReport.deliveredBreakdown, cat.key, categories);
          if (editingReport.deliveredBreakdown && Object.keys(editingReport.deliveredBreakdown).length > 0) {
            initial[cat.key] = String(resolved);
          }
        }
      });
      return initial;
    }
    return {};
  });

  // Outcomes - User enters numbers manually, NOT prefilled with 0 by default
  const [returnedToSender, setReturnedToSender] = useState<string>(
    editingReport?.returnedToSender !== undefined && editingReport.returnedToSender !== null
      ? String(editingReport.returnedToSender)
      : ''
  );
  const [missent, setMissent] = useState<string>(
    editingReport?.missent !== undefined && editingReport.missent !== null
      ? String(editingReport.missent)
      : ''
  );
  const [deposit, setDeposit] = useState<string>(
    editingReport ? String(editingReport.deposit) : ''
  );
  const [remarks, setRemarks] = useState<string>(editingReport ? editingReport.remarks : '');

  // EMTTS Express Mail Track & Trace System Status
  const [emttsUpdated, setEmttsUpdated] = useState<string>(
    editingReport?.emttsUpdated !== undefined ? String(editingReport.emttsUpdated) : ''
  );
  const [emttsNotUpdatedManual, setEmttsNotUpdatedManual] = useState<string | null>(
    editingReport?.emttsNotUpdated !== undefined ? String(editingReport.emttsNotUpdated) : null
  );

  // Deep Preview Modal State
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

  // Validation Attempt Flags per Step (highlights any blank mandatory fields)
  const [step1Attempted, setStep1Attempted] = useState(false);
  const [step2Attempted, setStep2Attempted] = useState(false);
  const [step3Attempted, setStep3Attempted] = useState(false);

  // Submission Status
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionReceipt, setSubmissionReceipt] = useState<{
    trackingId: string;
    submittedAt: string;
    officeName: string;
    date: string;
    isEdit: boolean;
    closingBalance: number;
    delivered: number;
    receivedToday: number;
    lastBalance: number;
  } | null>(null);

  // Tracking the source of the Last Balance (for user transparency)
  const [lastBalanceSource, setLastBalanceSource] = useState<{
    type: 'previous_report' | 'initial_balance' | 'manual';
    date?: string;
    amount?: number;
  }>({ type: 'manual' });

  // Selected Office Object
  const selectedOffice = sortedPostOffices.find((po) => po.name === selectedOfficeName);

  // Auto-fill Last Balance from previous day closing/deposit balance whenever office or date changes
  useEffect(() => {
    if (editingReport) return;

    const office = postOffices.find((p) => p.name === selectedOfficeName);
    if (!office || !selectedOfficeName) return;

    const normOffice = (name: string) => String(name || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    const curDateIso = normalizeDateToIso(date) || date;

    // Find latest submitted report for this office prior to the current selected date
    const officeReports = reports
      .filter((r) => {
        if (normOffice(r.officeName) !== normOffice(selectedOfficeName)) return false;
        if (r.submittedBy === 'NOT_SUBMITTED' || r.remarks?.includes('Report not submitted')) return false;
        const rDateIso = normalizeDateToIso(r.date) || r.date;
        return rDateIso < curDateIso;
      })
      .sort((a, b) => {
        const dateA = normalizeDateToIso(a.date) || a.date;
        const dateB = normalizeDateToIso(b.date) || b.date;
        return dateA > dateB ? -1 : 1;
      });

    if (officeReports.length > 0) {
      const prev = officeReports[0];
      const prevDeposit = Number(prev.deposit);
      const prevClosing = Number(prev.closingBalance);
      const prevCalculated = Math.max(
        0,
        (Number(prev.lastBalance) || 0) +
          (Number(prev.receivedToday) || 0) -
          (Number(prev.delivered) || 0) -
          (Number(prev.returnedToSender) || 0) -
          (Number(prev.missent) || 0)
      );

      // In Pakistan Post daily postal operations, previous day's deposit is the closing balance carried forward as next day's opening balance
      const prevBal = !isNaN(prevDeposit) && prevDeposit >= 0
        ? prevDeposit
        : (!isNaN(prevClosing) && prevClosing >= 0 ? prevClosing : prevCalculated);

      const safeBal = prevBal >= 0 && prevBal < 50000 ? prevBal : 0;
      setLastBalance(String(safeBal));
      setLastBalanceSource({
        type: 'previous_report',
        date: prev.date,
        amount: safeBal,
      });
    } else {
      const initBal =
        office.initialBalance && Number(office.initialBalance) < 50000
          ? Math.max(0, Number(office.initialBalance))
          : 0;
      setLastBalance(String(initBal));
      setLastBalanceSource({
        type: 'initial_balance',
        amount: initBal,
      });
    }
  }, [selectedOfficeName, date, reports, postOffices, editingReport]);

  // Auto-select first post office when list loads if none currently selected
  useEffect(() => {
    if (!selectedOfficeName && sortedPostOffices.length > 0) {
      setSelectedOfficeName(sortedPostOffices[0].name);
    }
  }, [selectedOfficeName, sortedPostOffices]);

  // Check if report already exists for selected date
  const normOffice = (name: string) => String(name || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  const selectedDateIso = normalizeDateToIso(date) || date;
  const existingReportForSelected = reports.find(
    (r) =>
      normOffice(r.officeName) === normOffice(selectedOfficeName) &&
      (normalizeDateToIso(r.date) || r.date) === selectedDateIso &&
      r.submittedBy !== 'NOT_SUBMITTED' &&
      !r.remarks?.includes('Report not submitted')
  );

  // Missing/Pending dates for selected office
  const pendingDatesForOffice = selectedOfficeName
    ? getMissingDatesForOffice(selectedOfficeName, today, reports)
    : [];

  // ==========================================
  // CALCULATIONS
  // ==========================================
  const numLastBalance = parseInt(lastBalance, 10) || 0;

  // Total Received Today is the sum of all active categories in Step 1
  const totalReceivedToday = useMemo(() => {
    return activeCategories.reduce((sum, cat) => {
      const val = parseInt(receivedByCategory[cat.key] || '0', 10) || 0;
      return sum + Math.max(0, val);
    }, 0);
  }, [activeCategories, receivedByCategory]);

  // Total Available Articles = Last Balance + Received Today
  const totalAvailableArticles = numLastBalance + totalReceivedToday;

  // Total Delivered Articles is the sum of all categories in Step 2
  const totalDelivered = useMemo(() => {
    return activeCategories.reduce((sum, cat) => {
      const val = parseInt(deliveredByCategory[cat.key] || '0', 10) || 0;
      return sum + Math.max(0, val);
    }, 0);
  }, [activeCategories, deliveredByCategory]);

  const deliveryRate = totalAvailableArticles > 0
    ? ((totalDelivered / totalAvailableArticles) * 100).toFixed(1)
    : '0.0';

  // Total Trackable (EMTTS) items processed
  const totalEmttsTrackableProcessed = useMemo(() => {
    return activeCategories.reduce((sum, cat) => {
      if (cat.requiresEmtts) {
        const delVal = parseInt(deliveredByCategory[cat.key] || '0', 10) || 0;
        return sum + Math.max(0, delVal);
      }
      return sum;
    }, 0);
  }, [activeCategories, deliveredByCategory]);

  const numReturned = parseInt(returnedToSender, 10) || 0;
  const numMissent = parseInt(missent, 10) || 0;

  // Auto Deposit / Not Delivered = Total Available - Delivered - Returned - Missent (100% Strictly Automatic)
  const autoDepositValue = Math.max(0, totalAvailableArticles - totalDelivered - numReturned - numMissent);

  const numDeposit = autoDepositValue;

  // EMTTS Auto Calculation
  const numEmttsUpdated = parseInt(emttsUpdated, 10) || 0;
  const autoEmttsNotUpdated = Math.max(0, (totalEmttsTrackableProcessed || totalDelivered) - numEmttsUpdated);
  const finalEmttsNotUpdated =
    emttsNotUpdatedManual !== null ? parseInt(emttsNotUpdatedManual, 10) || 0 : autoEmttsNotUpdated;

  // Calculated Closing Balance
  const calculatedClosingBal = calculateClosingBalance(
    numLastBalance,
    totalReceivedToday,
    totalDelivered,
    numReturned,
    numMissent,
    numDeposit
  );

  // Strict non-negative whole-number check (blank strings are NOT allowed — user must type 0)
  const isValidWholeNumberInput = (raw: string | undefined | null): boolean => {
    if (raw === undefined || raw === null) return false;
    const trimmed = String(raw).trim();
    if (trimmed === '') return false;
    return /^\d+$/.test(trimmed);
  };

  const isStep1Complete = useMemo(() => {
    if (!selectedOffice || !date || isSunday(date) || date > today) return false;
    if (!isValidWholeNumberInput(lastBalance)) return false;
    return activeCategories.every((cat) => isValidWholeNumberInput(receivedByCategory[cat.key]));
  }, [selectedOffice, date, today, lastBalance, activeCategories, receivedByCategory]);

  const isStep2Complete = useMemo(() => {
    return activeCategories.every((cat) => isValidWholeNumberInput(deliveredByCategory[cat.key]));
  }, [activeCategories, deliveredByCategory]);

  const isStep3Complete = useMemo(() => {
    return isValidWholeNumberInput(returnedToSender) && isValidWholeNumberInput(missent);
  }, [returnedToSender, missent]);

  // Category handlers (allow only non-negative whole numbers or blank while editing)
  const handleReceivedChange = (key: string, val: string) => {
    if (val !== '' && !/^\d+$/.test(val.trim())) return;
    setReceivedByCategory((prev) => ({ ...prev, [key]: val.trim() }));
  };

  const handleDeliveredChange = (key: string, val: string) => {
    if (val !== '' && !/^\d+$/.test(val.trim())) return;
    setDeliveredByCategory((prev) => ({ ...prev, [key]: val.trim() }));
  };

  // Validate Step 1 strictly
  const validateStep1 = (): string | null => {
    if (!date || date.trim() === '') {
      return 'رپورٹ کی تاریخ درج کرنا لازمی ہے۔';
    }
    if (!selectedOffice) {
      return 'براہ کرم فہرست میں سے اپنا پوسٹ آفس منتخب کریں۔';
    }
    if (isSunday(date)) {
      return 'اتوار سرکاری ہفتہ وار تعطیل ہے۔ اس تاریخ کی رپورٹ جمع کروانا ضروری نہیں ہے۔';
    }
    if (date > today) {
      return 'مستقبل کی تاریخ کی رپورٹ جمع نہیں کروائی جا سکتی۔ براہ کرم آج کی یا سابقہ تاریخ منتخب کریں۔';
    }
    if (!isValidWholeNumberInput(lastBalance)) {
      return 'تمام خانے پُر کرنا لازمی ہیں: براہ کرم "Last Balance (سابقہ بقایا)" درج کریں۔ اگر کوئی بقایا نہیں تو 0 ٹائپ کریں۔';
    }

    const missingReceived = activeCategories
      .filter((cat) => !isValidWholeNumberInput(receivedByCategory[cat.key]))
      .map((cat) => cat.label);

    if (missingReceived.length > 0) {
      return `کوئی خانہ خالی نہیں رہ سکتا! موصول شدہ ڈاک (Received) میں یہ خانے خالی ہیں: ${missingReceived.join(', ')}۔ اگر کسی کیٹیگری کا کوئی فگر نہیں ہے تو وہاں 0 ٹائپ کرنا لازمی ہے۔`;
    }

    return null;
  };

  // Validate Step 2 strictly
  const validateStep2 = (): string | null => {
    const missingDelivered = activeCategories
      .filter((cat) => !isValidWholeNumberInput(deliveredByCategory[cat.key]))
      .map((cat) => cat.label);

    if (missingDelivered.length > 0) {
      return `کوئی خانہ خالی نہیں رہ سکتا! ترسیل شدہ ڈاک (Delivered) میں یہ خانے خالی ہیں: ${missingDelivered.join(', ')}۔ اگر کسی کیٹیگری میں کوئی ترسیل نہیں ہوئی تو وہاں 0 ٹائپ کرنا لازمی ہے۔`;
    }

    return null;
  };

  // Validate Step 3 strictly
  const validateStep3 = (): string | null => {
    if (!isValidWholeNumberInput(returnedToSender)) {
      return 'کوئی خانہ خالی نہیں رہ سکتا! براہ کرم "Returned to Sender (واپسی ڈاک)" کا خانہ پُر کریں۔ اگر کوئی واپسی نہیں تو 0 ٹائپ کریں۔';
    }
    if (!isValidWholeNumberInput(missent)) {
      return 'کوئی خانہ خالی نہیں رہ سکتا! براہ کرم "Missent Articles (غلط روانگی)" کا خانہ پُر کریں۔ اگر کوئی مس سینٹ نہیں تو 0 ٹائپ کریں۔';
    }

    return null;
  };

  // Step 1 -> Step 2 Navigation
  const handleProceedToStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    setStep1Attempted(true);
    setErrorMessage(null);

    const err = validateStep1();
    if (err) {
      setErrorMessage(err);
      return;
    }

    setCurrentStep(2);
  };

  // Step 2 -> Step 3 Navigation
  const handleProceedToStep3 = (e: React.FormEvent) => {
    e.preventDefault();
    setStep2Attempted(true);
    setErrorMessage(null);

    const err1 = validateStep1();
    if (err1) {
      setStep1Attempted(true);
      setCurrentStep(1);
      setErrorMessage(err1);
      return;
    }

    const err2 = validateStep2();
    if (err2) {
      setErrorMessage(err2);
      return;
    }

    // Keep deposit synced automatically
    setDeposit(String(autoDepositValue));
    // Default EMTTS updated to trackable delivered count if unset
    if (emttsUpdated === '') {
      setEmttsUpdated(String(totalEmttsTrackableProcessed || totalDelivered));
    }

    setCurrentStep(3);
  };

  // Wizard tab click handler (prevents skipping blank mandatory fields)
  const handleTabNavigation = (targetStep: 1 | 2 | 3) => {
    setErrorMessage(null);
    if (targetStep === 1) {
      setCurrentStep(1);
      return;
    }
    const err1 = validateStep1();
    if (err1) {
      setStep1Attempted(true);
      setCurrentStep(1);
      setErrorMessage(err1);
      return;
    }
    if (targetStep === 2) {
      setCurrentStep(2);
      return;
    }
    const err2 = validateStep2();
    if (err2) {
      setStep2Attempted(true);
      setCurrentStep(2);
      setErrorMessage(err2);
      return;
    }
    setCurrentStep(3);
  };

  // Validate all 3 steps + totals together
  const validateAllStepsBeforeSubmit = (): boolean => {
    const err1 = validateStep1();
    if (err1) {
      setStep1Attempted(true);
      setCurrentStep(1);
      setErrorMessage(err1);
      return false;
    }

    const err2 = validateStep2();
    if (err2) {
      setStep2Attempted(true);
      setCurrentStep(2);
      setErrorMessage(err2);
      return false;
    }

    const err3 = validateStep3();
    if (err3) {
      setStep3Attempted(true);
      setCurrentStep(3);
      setErrorMessage(err3);
      return false;
    }

    const valError = validateReportFields({
      date,
      officeCode: selectedOfficeName,
      lastBalance: numLastBalance,
      receivedToday: totalReceivedToday,
      delivered: totalDelivered,
      returnedToSender: numReturned,
      missent: numMissent,
      deposit: numDeposit,
    });

    if (valError) {
      setErrorMessage(valError);
      return false;
    }

    return true;
  };

  // Open Deep Preview before final submit
  const handleOpenDeepPreview = () => {
    setErrorMessage(null);
    if (!validateAllStepsBeforeSubmit()) return;
    setIsPreviewModalOpen(true);
  };

  // Final Submit
  const handleFinalSubmit = async () => {
    if (isSubmitting) return;

    setErrorMessage(null);
    if (!validateAllStepsBeforeSubmit()) {
      setIsPreviewModalOpen(false);
      return;
    }

    setSuccessMessage(null);
    setSubmissionReceipt(null);
    setIsPreviewModalOpen(false);

    // Build numeric category breakdown records
    const cleanReceivedBreakdown: Record<string, number> = {};
    const cleanDeliveredBreakdown: Record<string, number> = {};

    activeCategories.forEach((cat) => {
      cleanReceivedBreakdown[cat.key] = parseInt(receivedByCategory[cat.key] || '0', 10) || 0;
      cleanDeliveredBreakdown[cat.key] = parseInt(deliveredByCategory[cat.key] || '0', 10) || 0;
    });

    const isEdit = Boolean(editingReport) || Boolean(existingReportForSelected);

    const newReport: Omit<DailyReport, 'id' | 'submittedAt'> = {
      date,
      officeName: selectedOffice!.name,
      postmasterName: selectedOffice?.postmasterName || '',
      lastBalance: numLastBalance,
      receivedToday: totalReceivedToday,
      delivered: totalDelivered,
      returnedToSender: numReturned,
      missent: numMissent,
      deposit: numDeposit,
      closingBalance: calculatedClosingBal,
      remarks,
      submittedBy: currentUser
        ? currentUser.username
        : `office_${(selectedOffice?.name || 'unknown').toLowerCase().replace(/\s+/g, '_')}`,
      receivedBreakdown: cleanReceivedBreakdown,
      deliveredBreakdown: cleanDeliveredBreakdown,
      emttsUpdated: numEmttsUpdated,
      emttsNotUpdated: finalEmttsNotUpdated,
    };

    setIsSubmitting(true);
    try {
      await onSubmitReport(newReport, isEdit);

      const trackingId = `PKPOST-REP-${date.replace(/-/g, '')}-${selectedOffice!.name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10).toUpperCase()}`;
      const timeStr = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      });

      setSubmissionReceipt({
        trackingId,
        submittedAt: timeStr,
        officeName: selectedOffice!.name,
        date,
        isEdit,
        closingBalance: calculatedClosingBal,
        delivered: totalDelivered,
        receivedToday: totalReceivedToday,
        lastBalance: numLastBalance,
      });

      setSuccessMessage(
        `Daily Delivery Report for ${selectedOffice!.name} (${formatDatePK(date)}) ${
          isEdit ? 'updated' : 'submitted'
        } successfully with category breakdown and saved in Central Cloud Database!`
      );

      // Reset form if new submission
      if (!isEdit) {
        setReceivedByCategory({});
        setDeliveredByCategory({});
        setReturnedToSender('');
        setMissent('');
        setDeposit('');
        setEmttsUpdated('');
        setEmttsNotUpdatedManual(null);
        setRemarks('');
        setStep1Attempted(false);
        setStep2Attempted(false);
        setStep3Attempted(false);
        setCurrentStep(1);
      }
    } catch (err: any) {
      console.error('Submission error:', err);
      setErrorMessage(
        `رپورٹ کلاؤڈ ڈیٹا بیس میں محفوظ نہیں ہو سکی! براہ کرم دوبارہ کوشش کریں۔ (${err?.message || 'Network Timeout'})`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm max-w-4xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-gray-200 pb-4 mb-6 gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-11 h-11 bg-emerald-50 border border-emerald-200 text-[#006633] rounded-xl flex items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="bg-[#00401A] text-white text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider">
                Daily Delivery Portal
              </span>
              <span className="text-gray-500 text-xs font-mono">Step {currentStep} of 3</span>
            </div>
            <h2 className="text-lg font-extrabold text-gray-900 uppercase tracking-tight mt-0.5">
              {editingReport ? 'Edit Daily Delivery Report' : 'Submit Daily Delivery Report'}
            </h2>
            <p className="text-xs text-gray-500 font-medium">
              (وصول و ترسیل ڈاک کی روزانہ تفصیلی رپورٹ — برائے ڈویژنل سپرنٹنڈنٹ)
            </p>
          </div>
        </div>

        {editingReport && onCancelEdit && (
          <button
            onClick={onCancelEdit}
            className="text-xs text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg border border-gray-300 font-bold self-start cursor-pointer"
          >
            Cancel Edit
          </button>
        )}
      </div>

      {/* 3 Step Wizard Progress Bar */}
      <div className="mb-6 grid grid-cols-3 gap-2 text-xs">
        {/* Step 1 Tab */}
        <button
          type="button"
          onClick={() => handleTabNavigation(1)}
          className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center space-x-2.5 ${
            currentStep === 1
              ? 'bg-emerald-50 border-[#006633] text-[#006633] font-black shadow-xs ring-1 ring-[#006633]'
              : 'bg-gray-50 border-gray-200 text-gray-600 font-semibold hover:bg-gray-100'
          }`}
        >
          <div
            className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
              currentStep === 1
                ? 'bg-[#006633] text-white'
                : isStep1Complete
                ? 'bg-emerald-600 text-white'
                : 'bg-gray-300 text-gray-700'
            }`}
          >
            {isStep1Complete ? <Check className="w-3.5 h-3.5" /> : '1'}
          </div>
          <div>
            <span className="block text-[11px] font-bold">Step 1: Received</span>
            <span className="text-[10px] opacity-80 block truncate">
              {isStep1Complete ? `${formatNumber(totalReceivedToday)} Articles` : 'All Fields Required'}
            </span>
          </div>
        </button>

        {/* Step 2 Tab */}
        <button
          type="button"
          onClick={() => handleTabNavigation(2)}
          className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center space-x-2.5 ${
            currentStep === 2
              ? 'bg-emerald-50 border-[#006633] text-[#006633] font-black shadow-xs ring-1 ring-[#006633]'
              : 'bg-gray-50 border-gray-200 text-gray-600 font-semibold hover:bg-gray-100'
          }`}
        >
          <div
            className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
              currentStep === 2
                ? 'bg-[#006633] text-white'
                : isStep2Complete
                ? 'bg-emerald-600 text-white'
                : 'bg-gray-300 text-gray-700'
            }`}
          >
            {isStep2Complete ? <Check className="w-3.5 h-3.5" /> : '2'}
          </div>
          <div>
            <span className="block text-[11px] font-bold">Step 2: Delivered</span>
            <span className="text-[10px] opacity-80 block truncate">
              {isStep2Complete ? `${formatNumber(totalDelivered)} Delivered (${deliveryRate}%)` : 'All Fields Required'}
            </span>
          </div>
        </button>

        {/* Step 3 Tab */}
        <button
          type="button"
          onClick={() => handleTabNavigation(3)}
          className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center space-x-2.5 ${
            currentStep === 3
              ? 'bg-emerald-50 border-[#006633] text-[#006633] font-black shadow-xs ring-1 ring-[#006633]'
              : 'bg-gray-50 border-gray-200 text-gray-600 font-semibold hover:bg-gray-100'
          }`}
        >
          <div
            className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
              currentStep === 3
                ? 'bg-[#006633] text-white'
                : isStep3Complete
                ? 'bg-emerald-600 text-white'
                : 'bg-gray-300 text-gray-700'
            }`}
          >
            {isStep3Complete ? <Check className="w-3.5 h-3.5" /> : '3'}
          </div>
          <div>
            <span className="block text-[11px] font-bold">Step 3: Dispositions & Balances</span>
            <span className="text-[10px] opacity-80 block truncate">
              Deposit: {formatNumber(numDeposit)} • Bal: {formatNumber(calculatedClosingBal)}
            </span>
          </div>
        </button>
      </div>

      {/* Cloud Verified Receipt Card */}
      {submissionReceipt && (
        <div className="mb-6 bg-emerald-50 border-2 border-emerald-500 rounded-xl p-5 text-emerald-950 shadow-sm animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-200 pb-4 mb-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-emerald-600 text-white rounded-full flex items-center justify-center shrink-0 shadow-xs">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="bg-emerald-600 text-white font-black text-[10px] px-2 py-0.5 rounded uppercase tracking-wider">
                    Cloud Verified Receipt
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-800">
                    {submissionReceipt.trackingId}
                  </span>
                </div>
                <h3 className="text-base font-black text-emerald-900 mt-0.5">
                  رپورٹ کلاؤڈ ڈیٹا بیس میں کامیابی سے تصدیق اور محفوظ ہو گئی ہے!
                </h3>
              </div>
            </div>
            <div className="text-right sm:text-right">
              <span className="text-[11px] text-emerald-700 font-semibold block">Confirmed At:</span>
              <span className="text-xs font-mono font-black text-emerald-900">{submissionReceipt.submittedAt}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mb-4">
            <div className="bg-white/80 p-2.5 rounded-lg border border-emerald-200">
              <span className="text-emerald-700 text-[10px] font-bold block">Post Office:</span>
              <span className="font-bold text-emerald-950 text-sm truncate block">{submissionReceipt.officeName}</span>
            </div>
            <div className="bg-white/80 p-2.5 rounded-lg border border-emerald-200">
              <span className="text-emerald-700 text-[10px] font-bold block">Report Date:</span>
              <span className="font-bold text-emerald-950 text-sm block font-mono">{formatDatePK(submissionReceipt.date)}</span>
            </div>
            <div className="bg-white/80 p-2.5 rounded-lg border border-emerald-200">
              <span className="text-emerald-700 text-[10px] font-bold block">Received Today:</span>
              <span className="font-bold text-emerald-950 text-sm block font-mono">{formatNumber(submissionReceipt.receivedToday)}</span>
            </div>
            <div className="bg-white/80 p-2.5 rounded-lg border border-emerald-200">
              <span className="text-emerald-700 text-[10px] font-bold block">Closing Balance:</span>
              <span className="font-bold text-emerald-950 text-sm block font-mono">{formatNumber(submissionReceipt.closingBalance)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
            <p className="text-[11px] text-emerald-800 font-medium">
              ✓ یہ رسید آپ کے دفتر کے ریکارڈ اور ڈویژنل ہیڈکوارٹر کے پاس محفوظ ہو چکی ہے۔ پینڈنسی لسٹ سے یہ تاریخ خودکار طور پر خارج ہو چکی ہے۔
            </p>
            {onViewPending && (
              <button
                type="button"
                onClick={onViewPending}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-xs transition-all cursor-pointer"
              >
                Check Pending List
              </button>
            )}
          </div>
        </div>
      )}

      {/* Error & Success Banners */}
      {errorMessage && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-800 p-4 rounded-lg flex items-start space-x-3 text-xs">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Validation / Cloud Error</p>
            <p className="mt-0.5">{errorMessage}</p>
          </div>
        </div>
      )}

      {successMessage && !submissionReceipt && (
        <div className="mb-6 bg-green-50 border border-green-200 text-green-800 p-4 rounded-lg flex items-start space-x-3 text-xs">
          <CheckCircle2 className="w-5 h-5 text-[#006633] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Submission Successful</p>
            <p className="mt-0.5">{successMessage}</p>
          </div>
        </div>
      )}

      {/* Office & Date Selection Header (Shared across all steps) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-200 mb-6 text-xs">
        {/* Date Selection */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block font-bold text-gray-700">Report Date *</label>
            {!editingReport && (
              <button
                type="button"
                onClick={() => setDate(getTodayDateString())}
                className="text-[10px] text-[#006633] hover:underline font-bold"
              >
                Today ({formatDatePK(getTodayDateString())})
              </button>
            )}
          </div>
          <input
            type="date"
            value={date}
            min={SYSTEM_LAUNCH_DATE}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            disabled={Boolean(editingReport) || isSubmitting}
            className="w-full bg-white border border-gray-300 text-gray-900 text-xs font-bold rounded-lg p-2 focus:ring-1 focus:ring-[#006633]"
            required
          />
        </div>

        {/* Post Office Selection */}
        <div>
          <label className="block font-bold text-gray-700 mb-1">Select Post Office *</label>
          <select
            value={selectedOfficeName}
            onChange={(e) => setSelectedOfficeName(e.target.value)}
            disabled={Boolean(editingReport)}
            className="w-full bg-white border border-gray-300 text-gray-900 text-xs font-bold rounded-lg p-2 focus:ring-1 focus:ring-[#006633]"
          >
            {sortedPostOffices.map((po) => (
              <option key={po.id} value={po.name}>
                {po.name} {po.status === 'INACTIVE' ? '(Inactive)' : ''}
              </option>
            ))}
          </select>
          {selectedOffice && (
            <p className="text-[10px] text-gray-500 mt-1 font-medium truncate">
              PM: <strong>{selectedOffice.postmasterName}</strong> • {selectedOffice.mobileNumber}
            </p>
          )}
        </div>
      </div>

      {/* Office Missing / Pending Dates In-App Notification Alert */}
      {selectedOfficeName && pendingDatesForOffice.length > 0 && (
        <div className="mb-6 bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-400 p-4 rounded-xl shadow-xs animate-in fade-in">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 bg-amber-500 text-white rounded-lg flex items-center justify-center shrink-0 shadow-xs mt-0.5">
              <AlertTriangle className="w-6 h-6 animate-pulse" />
            </div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-black text-sm text-amber-950 flex items-center gap-1.5">
                  <span>نوٹیفیکیشن: {selectedOfficeName} کی {pendingDatesForOffice.length} یومیہ رپورٹس پینڈنگ (مسنگ) ہیں!</span>
                </h4>
                <span className="bg-amber-200 text-amber-950 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wide">
                  {pendingDatesForOffice.length} Missing {pendingDatesForOffice.length === 1 ? 'Date' : 'Dates'}
                </span>
              </div>
              <p className="text-xs text-amber-900 mt-1 font-medium leading-relaxed">
                محترم انچارج! اس دفتر کی درج ذیل تاریخوں کی رپورٹ سسٹم میں ابھی تک موصول نہیں ہوئی۔ کسی بھی تاریخ پر کلک کریں تاکہ وہ تاریخ فوری منتخب ہو جائے اور آپ اس کی رپورٹ جمع کروا سکیں:
              </p>

              {/* Clickable Missing Dates Badges */}
              <div className="mt-3 flex flex-wrap gap-2">
                {pendingDatesForOffice.map((pDate) => {
                  const isSelected = pDate === date;
                  return (
                    <button
                      key={pDate}
                      type="button"
                      onClick={() => {
                        setDate(pDate);
                        setCurrentStep(1);
                      }}
                      className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-all flex items-center space-x-1.5 cursor-pointer shadow-2xs ${
                        isSelected
                          ? 'bg-amber-700 text-white border-amber-800 ring-2 ring-amber-400 shadow-xs'
                          : 'bg-white text-amber-950 border-amber-300 hover:bg-amber-100 hover:border-amber-400'
                      }`}
                      title={`کلک کریں اور ${formatDatePK(pDate)} کی رپورٹ جمع کروائیں`}
                    >
                      <Calendar className="w-3.5 h-3.5 text-amber-700" />
                      <span>{formatDatePK(pDate)}</span>
                      {isSelected && (
                        <span className="text-[9px] bg-amber-900 text-white px-1.5 py-0.2 rounded font-black">
                          منتخب
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedOfficeName && pendingDatesForOffice.length === 0 && !editingReport && (
        <div className="mb-6 bg-emerald-50 border border-emerald-300 p-3 rounded-xl flex items-center justify-between text-xs text-emerald-900 shadow-2xs">
          <div className="flex items-center space-x-2 font-bold">
            <CheckCircle2 className="w-4 h-4 text-[#006633] shrink-0" />
            <span>اس دفتر ({selectedOfficeName}) کی تمام سابقہ رپورٹس موصول ہو چکی ہیں — کوئی پینڈنگ رپورٹ نہیں ہے۔</span>
          </div>
          <span className="text-[10px] bg-emerald-100 text-[#006633] font-bold px-2 py-0.5 rounded font-mono">
            All Up-to-Date
          </span>
        </div>
      )}

      {/* ======================================================== */}
      {/* STEP 1: RECEIVED ARTICLES (وصول شدہ ڈاک اور اوپننگ بیلنس) */}
      {/* ======================================================== */}
      {currentStep === 1 && (
        <form onSubmit={handleProceedToStep2} noValidate className="space-y-6">
          {/* Mandatory Field Notice */}
          <div className="bg-blue-50 border border-blue-200 text-blue-950 px-3.5 py-2.5 rounded-lg text-xs font-bold flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-blue-700 shrink-0" />
            <span>تمام خانے پُر کرنا لازمی ہیں — اگر کسی کیٹیگری کا کوئی فگر نہیں ہے تو وہاں 0 ٹائپ کرنا لازمی ہے۔ کوئی خانہ خالی نہ چھوڑیں۔</span>
          </div>

          {/* Section 1A: Opening / Last Balance */}
          <div className="bg-amber-50/70 border border-amber-200 p-4 rounded-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <div>
                <label className="block text-xs font-black text-amber-950 uppercase tracking-wide">
                  Last Balance (Opening Total Articles Brought Forward — سابقہ بقایا کل ڈاک) *
                </label>
                <p className="text-[11px] text-amber-800">
                  گزشتہ دن کا ڈیپازٹ یا کل بیلنس جو آج صبح ترسیل کے لیے دستیاب ہے۔
                </p>
              </div>
              <span className="bg-amber-200/80 text-amber-900 text-[10px] px-2 py-0.5 rounded font-bold self-start">
                Required *
              </span>
            </div>

            <div className="max-w-md">
              <input
                type="number"
                min="0"
                step="1"
                required
                placeholder="0 درج کریں (لازمی)"
                value={lastBalance}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw !== '' && !/^\d+$/.test(raw.trim())) return;
                  setLastBalance(raw.trim());
                  setLastBalanceSource({ type: 'manual', amount: parseInt(raw, 10) || 0 });
                }}
                className={`w-full bg-white text-gray-900 text-base font-black rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-[#006633] font-mono border ${
                  step1Attempted && !isValidWholeNumberInput(lastBalance)
                    ? 'border-red-500 ring-1 ring-red-400 bg-red-50/40'
                    : 'border-amber-300'
                }`}
              />
              {step1Attempted && !isValidWholeNumberInput(lastBalance) && (
                <p className="text-[11px] text-red-600 font-bold mt-1">
                  لازمی: سابقہ بقایا درج کریں (اگر کوئی نہیں تو 0 لکھیں)
                </p>
              )}
              {lastBalanceSource.type === 'previous_report' && lastBalanceSource.date && (
                <div className="mt-2 p-2 bg-emerald-50 border border-emerald-300 rounded-lg text-[11px] text-emerald-900 font-semibold flex items-center space-x-1.5 shadow-2xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#006633] shrink-0" />
                  <span>
                    خودکار سابقہ بیلنس: گزشتہ رپورٹ تاریخ <strong>{formatDatePK(lastBalanceSource.date)}</strong> کا اختتامی ڈیپازٹ بیلنس (<strong>{lastBalanceSource.amount}</strong> آرٹیکلز) خودکار لوڈ ہو چکا ہے۔
                  </span>
                </div>
              )}
              {lastBalanceSource.type === 'initial_balance' && (
                <p className="text-[10px] text-gray-500 mt-1 font-medium">
                  اس دفتر کا ابتدائی اوپننگ ریکارڈ بیلنس ({numLastBalance} آرٹیکلز)۔
                </p>
              )}
              {lastBalanceSource.type === 'manual' && (
                <p className="text-[10px] text-amber-800 mt-1 font-medium">
                  دستی ترمیم شدہ اوپننگ بیلنس ({numLastBalance} آرٹیکلز)۔
                </p>
              )}
            </div>
          </div>

          {/* Section 1B: Received Articles by Category */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-200 mb-4 gap-2">
              <div>
                <h3 className="font-black text-sm text-gray-900 flex items-center space-x-2">
                  <Inbox className="w-4 h-4 text-[#006633]" />
                  <span>Received Articles by Category (آج وصول شدہ ڈاک بلحاظ کیٹیگری) *</span>
                </h3>
                <p className="text-[11px] text-gray-500">
                  مندرجہ ذیل ہر کیٹیگری میں موصول ہونے والے آرٹیکلز درج کریں (نہ ہونے پر 0 لکھیں)۔ کل موصول شدہ خودکار حساب ہو گا۔
                </p>
              </div>

              {/* Live Subtotal Badge */}
              <div className="bg-[#00401A] text-white px-3 py-1.5 rounded-lg flex items-center space-x-2 shrink-0 self-start">
                <span className="text-[11px] font-semibold text-emerald-200 uppercase">Total Received:</span>
                <span className="text-sm font-black font-mono text-yellow-300">
                  {formatNumber(totalReceivedToday)}
                </span>
              </div>
            </div>

            {/* Dynamic Category Inputs Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {activeCategories.map((cat) => {
                const val = receivedByCategory[cat.key] ?? '';
                const isMissing = step1Attempted && !isValidWholeNumberInput(val);
                return (
                  <div
                    key={cat.key}
                    className={`p-3 rounded-lg border transition-colors ${
                      isMissing
                        ? 'bg-red-50/70 border-red-400 ring-1 ring-red-300'
                        : 'bg-gray-50/80 hover:bg-gray-50 border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-gray-800 truncate" title={cat.label}>
                        {cat.label} <span className="text-red-600">*</span>
                      </label>
                      {cat.requiresEmtts && (
                        <span className="text-[9px] bg-blue-100 text-blue-800 font-bold px-1.5 py-0.2 rounded font-mono">
                          EMTTS
                        </span>
                      )}
                    </div>
                    {cat.description && (
                      <p className="text-[10px] text-gray-400 mb-1.5 truncate" title={cat.description}>
                        {cat.description}
                      </p>
                    )}
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      placeholder="0 درج کریں"
                      value={val}
                      onChange={(e) => handleReceivedChange(cat.key, e.target.value)}
                      className={`w-full bg-white text-gray-900 text-sm font-bold rounded-md p-2 focus:outline-none focus:ring-1 focus:ring-[#006633] font-mono border ${
                        isMissing ? 'border-red-500' : 'border-gray-300'
                      }`}
                    />
                    {isMissing && (
                      <span className="text-[10px] text-red-600 font-bold mt-1 block">
                        لازمی خانہ (0 لکھیں)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Total Available Articles Banner with Explicit Formula */}
            <div className="mt-5 p-4 bg-emerald-50 border-2 border-emerald-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs">
              <div>
                <span className="font-extrabold text-emerald-950 block text-sm">
                  کل قابلِ ترسیل ڈاک (Total Available for Delivery)
                </span>
                <span className="text-emerald-800 text-[11px] font-medium">
                  فارمولا: سابقہ بقایا ({numLastBalance}) + آج موصول شدہ ڈاک ({totalReceivedToday}) = <strong>{totalAvailableArticles}</strong> آرٹیکلز کل دستیاب
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="text-xl font-black text-[#006633] font-mono block">
                  {formatNumber(totalAvailableArticles)} Articles
                </span>
                <span className="text-[10px] text-emerald-700 font-bold uppercase tracking-wider">
                  Total in custody
                </span>
              </div>
            </div>
          </div>

          {/* Step 1 Actions */}
          <div className="flex items-center justify-between border-t border-gray-200 pt-4">
            <button
              type="button"
              onClick={handleOpenDeepPreview}
              className="bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold px-4 py-2.5 rounded-lg transition-all border border-blue-200 flex items-center space-x-1.5 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>Deep Preview (تفصیلی جائزہ)</span>
            </button>

            <button
              type="submit"
              className="bg-[#006633] hover:bg-[#004d26] text-white text-xs font-extrabold px-6 py-2.5 rounded-lg transition-all shadow-xs flex items-center space-x-2 cursor-pointer"
            >
              <span>Next: Step 2 - Delivered Articles (اگلا مرحلہ: ترسیل شدہ ڈاک)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* ======================================================== */}
      {/* STEP 2: DELIVERED ARTICLES (ترسیل شدہ ڈاک بلحاظ کیٹیگری) */}
      {/* ======================================================== */}
      {currentStep === 2 && (
        <form onSubmit={handleProceedToStep3} noValidate className="space-y-6">
          {/* Mandatory Field Notice */}
          <div className="bg-blue-50 border border-blue-200 text-blue-950 px-3.5 py-2.5 rounded-lg text-xs font-bold flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-blue-700 shrink-0" />
            <span>تمام خانے پُر کرنا لازمی ہیں — اگر کسی کیٹیگری میں کوئی ڈاک ترسیل نہیں ہوئی تو وہاں 0 ٹائپ کرنا لازمی ہے۔ کوئی خانہ خالی نہ چھوڑیں۔</span>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-200 mb-4 gap-2">
              <div>
                <h3 className="font-black text-sm text-gray-900 flex items-center space-x-2">
                  <PackageCheck className="w-4 h-4 text-[#006633]" />
                  <span>Delivered Articles by Category (ترسیل شدہ ڈاک بلحاظ کیٹیگری) *</span>
                </h3>
                <p className="text-[11px] text-gray-500">
                  (انہی کیٹیگریز میں بتائیں کہ کتنے کتنے آرٹیکلز کی ترسیل ہوئی — نہ ہونے پر 0 درج کریں۔ کل ترسیل خودکار جمع ہو گی)
                </p>
              </div>

              {/* Total Delivered Summary Badge */}
              <div className="flex items-center space-x-2 shrink-0 self-start">
                <div className="bg-[#00401A] text-white px-3 py-1.5 rounded-lg flex items-center space-x-2">
                  <span className="text-[11px] font-semibold text-emerald-200 uppercase">Total Delivered:</span>
                  <span className="text-sm font-black font-mono text-yellow-300">
                    {formatNumber(totalDelivered)}
                  </span>
                </div>
                <div className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-1.5 rounded-lg text-xs font-black font-mono">
                  {deliveryRate}%
                </div>
              </div>
            </div>

            {/* Delivered Category Inputs Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {activeCategories.map((cat) => {
                const recVal = parseInt(receivedByCategory[cat.key] || '0', 10) || 0;
                const delVal = deliveredByCategory[cat.key] ?? '';
                const numDel = parseInt(delVal, 10) || 0;
                const isOver = recVal > 0 && numDel > recVal && numLastBalance === 0;
                const isMissing = step2Attempted && !isValidWholeNumberInput(delVal);

                return (
                  <div
                    key={cat.key}
                    className={`p-3 rounded-lg border transition-colors ${
                      isMissing
                        ? 'bg-red-50/70 border-red-400 ring-1 ring-red-300'
                        : isOver
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-gray-50/80 border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-gray-800 truncate" title={cat.label}>
                        {cat.label} <span className="text-red-600">*</span>
                      </label>
                      <span className="text-[10px] bg-emerald-100 text-[#006633] font-bold px-1.5 py-0.5 rounded font-mono">
                        Rec: {recVal}
                      </span>
                    </div>

                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      placeholder="0 درج کریں"
                      value={delVal}
                      onChange={(e) => handleDeliveredChange(cat.key, e.target.value)}
                      className={`w-full bg-white text-gray-900 text-sm font-bold rounded-md p-2 focus:outline-none focus:ring-1 focus:ring-[#006633] font-mono border ${
                        isMissing ? 'border-red-500' : 'border-gray-300'
                      }`}
                    />
                    {isMissing && (
                      <span className="text-[10px] text-red-600 font-bold mt-1 block">
                        لازمی خانہ (0 لکھیں)
                      </span>
                    )}

                    <div className="flex items-center justify-between mt-1 text-[10px] text-gray-500">
                      <span>Rate: {recVal > 0 ? `${((numDel / recVal) * 100).toFixed(0)}%` : '—'}</span>
                      {recVal > numDel && (
                        <span className="text-blue-600 font-semibold">
                          Undelivered: {recVal - numDel}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Summary Progress Card with Real-time Deduction */}
            <div className="mt-5 p-4 bg-emerald-50 border-2 border-emerald-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs">
              <div className="space-y-1">
                <span className="font-black text-emerald-950 block text-sm">
                  ترسیل کی فوری کٹوتی و پیش رفت (Real-time Delivery Deductions)
                </span>
                <p className="text-emerald-900 font-medium text-xs">
                  کل دستیاب ڈاک ({totalAvailableArticles}) - ترسیل شدہ ڈاک ({totalDelivered}) = <strong className="text-[#006633] text-sm">{Math.max(0, totalAvailableArticles - totalDelivered)}</strong> آرٹیکلز غیر تقسیم شدہ باقی
                </p>
                <p className="text-[11px] text-emerald-700">
                  (نوٹ: اگلے مرحلے میں واپسی اور مس سینٹ آرٹیکلز بھی منہا ہو کر حتمی اختتامی ڈیپازٹ بنائیں گے)
                </p>
              </div>
              <div className="flex items-center space-x-3 shrink-0">
                <div className="text-right">
                  <span className="text-[10px] text-gray-500 uppercase font-bold block">Delivery Rate</span>
                  <span className="bg-[#006633] text-white px-3 py-1.5 rounded-lg text-sm font-mono font-black shadow-xs">
                    {deliveryRate}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Step 2 Actions */}
          <div className="flex items-center justify-between border-t border-gray-200 pt-4">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold px-4 py-2.5 rounded-lg transition-all border border-gray-300 flex items-center space-x-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back: Step 1 (واپس)</span>
            </button>

            <div className="flex items-center space-x-2.5">
              <button
                type="button"
                onClick={handleOpenDeepPreview}
                className="bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold px-4 py-2.5 rounded-lg transition-all border border-blue-200 flex items-center space-x-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>Deep Preview (تفصیلی جائزہ)</span>
              </button>

              <button
                type="submit"
                className="bg-[#006633] hover:bg-[#004d26] text-white text-xs font-extrabold px-6 py-2.5 rounded-lg transition-all shadow-xs flex items-center space-x-2 cursor-pointer"
              >
                <span>Next: Step 3 - Dispositions & Balances (اگلا: واپسی، مسنٹ و ڈیپازٹ)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ======================================================== */}
      {/* STEP 3: DISPOSITIONS & BALANCES (واپسی، مسنٹ اور ڈیپازٹ ڈاک) */}
      {/* ======================================================== */}
      {currentStep === 3 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleOpenDeepPreview();
          }}
          noValidate
          className="space-y-6"
        >
          {/* Mandatory Field Notice */}
          <div className="bg-blue-50 border border-blue-200 text-blue-950 px-3.5 py-2.5 rounded-lg text-xs font-bold flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-blue-700 shrink-0" />
            <span>واپسی (Returned) اور مس سینٹ (Missent) دونوں خانے پُر کرنا لازمی ہیں — اگر کوئی آرٹیکل نہیں ہے تو وہاں 0 ٹائپ کرنا لازمی ہے۔</span>
          </div>

          {/* Section 3A: Dispositions */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
            <h3 className="font-black text-sm text-gray-900 mb-1 flex items-center space-x-2">
              <Sliders className="w-4 h-4 text-[#006633]" />
              <span>Dispositions & Balances (واپسی، مسنٹ اور ڈیپازٹ ڈاک)</span>
            </h3>
            <p className="text-[11px] text-gray-500 mb-4">
              (غیر تقسیم شدہ / ڈیپازٹ آرٹیکلز کا حساب خودکار لگایا گیا ہے)
            </p>

            {/* 5-Box Live Calculation Formula Card */}
            <div className="p-4 bg-amber-50/80 border border-amber-300 rounded-xl mb-4 text-xs">
              <span className="font-black text-amber-950 text-sm block mb-1">
                حتمی ڈیپازٹ بیلنس فارمولا (Accurate Balance & Deposit Formula):
              </span>
              <p className="text-[11px] text-amber-800 mb-2">
                جب ترسیل، واپسی اور مس سینٹ کے فگرز درج کیے جائیں تو وہ کل دستیاب ڈاک میں سے کٹوتی ہو کر باقی ڈیپازٹ بنتے ہیں:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 my-2 text-center font-mono">
                <div className="p-2.5 bg-white rounded-lg border border-gray-300 shadow-2xs">
                  <span className="text-[10px] text-gray-500 block font-bold">1. کل دستیاب</span>
                  <span className="font-extrabold text-gray-900 text-sm">{totalAvailableArticles}</span>
                </div>
                <div className="p-2.5 bg-white rounded-lg border border-emerald-300 shadow-2xs">
                  <span className="text-[10px] text-emerald-700 block font-bold">2. منفی ترسیل</span>
                  <span className="font-extrabold text-emerald-800 text-sm">-{totalDelivered}</span>
                </div>
                <div className="p-2.5 bg-white rounded-lg border border-red-300 shadow-2xs">
                  <span className="text-[10px] text-red-700 block font-bold">3. منفی واپسی</span>
                  <span className="font-extrabold text-red-800 text-sm">-{numReturned}</span>
                </div>
                <div className="p-2.5 bg-white rounded-lg border border-amber-300 shadow-2xs">
                  <span className="text-[10px] text-amber-700 block font-bold">4. منفی مس سینٹ</span>
                  <span className="font-extrabold text-amber-800 text-sm">-{numMissent}</span>
                </div>
                <div className="p-2.5 bg-blue-100 rounded-lg border border-blue-400 shadow-2xs">
                  <span className="text-[10px] text-blue-900 block font-black">5. باقی ڈیپازٹ</span>
                  <span className="font-black text-blue-900 text-base">{autoDepositValue}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              {/* Returned to Sender */}
              <div
                className={`p-3.5 rounded-lg border ${
                  step3Attempted && !isValidWholeNumberInput(returnedToSender)
                    ? 'bg-red-50 border-red-400 ring-1 ring-red-300'
                    : 'bg-red-50/50 border-red-200'
                }`}
              >
                <label className="block font-bold text-red-800 mb-1">
                  Returned to Sender (واپسی ڈاک) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  placeholder="0 درج کریں"
                  value={returnedToSender}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw !== '' && !/^\d+$/.test(raw.trim())) return;
                    setReturnedToSender(raw.trim());
                  }}
                  className={`w-full bg-white text-gray-900 text-sm font-extrabold rounded-lg p-2 focus:ring-1 focus:ring-red-500 font-mono border ${
                    step3Attempted && !isValidWholeNumberInput(returnedToSender)
                      ? 'border-red-500'
                      : 'border-red-300'
                  }`}
                />
                {step3Attempted && !isValidWholeNumberInput(returnedToSender) ? (
                  <span className="text-[10px] text-red-600 font-bold mt-1 block">
                    لازمی خانہ (نہ ہونے پر 0 لکھیں)
                  </span>
                ) : (
                  <span className="text-[10px] text-gray-500 mt-1 block">Inadmissible / Refused / Left</span>
                )}
              </div>

              {/* Missent Articles */}
              <div
                className={`p-3.5 rounded-lg border ${
                  step3Attempted && !isValidWholeNumberInput(missent)
                    ? 'bg-red-50 border-red-400 ring-1 ring-red-300'
                    : 'bg-amber-50/50 border-amber-200'
                }`}
              >
                <label className="block font-bold text-amber-800 mb-1">
                  Missent Articles (غلط روانگی ڈاک) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  placeholder="0 درج کریں"
                  value={missent}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw !== '' && !/^\d+$/.test(raw.trim())) return;
                    setMissent(raw.trim());
                  }}
                  className={`w-full bg-white text-gray-900 text-sm font-extrabold rounded-lg p-2 focus:ring-1 focus:ring-amber-500 font-mono border ${
                    step3Attempted && !isValidWholeNumberInput(missent)
                      ? 'border-red-500'
                      : 'border-amber-300'
                  }`}
                />
                {step3Attempted && !isValidWholeNumberInput(missent) ? (
                  <span className="text-[10px] text-red-600 font-bold mt-1 block">
                    لازمی خانہ (نہ ہونے پر 0 لکھیں)
                  </span>
                ) : (
                  <span className="text-[10px] text-gray-500 mt-1 block">Misdirected to this office</span>
                )}
              </div>

              {/* Deposit / Not Delivered — 100% Auto-Calculated (No Manual Entry) */}
              <div className="bg-blue-50/90 border-2 border-blue-300 p-3.5 rounded-lg shadow-2xs">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-extrabold text-blue-950 text-xs">
                    Deposit / Not Delivered (ڈیپازٹ ڈاک)
                  </label>
                  <span className="text-[10px] bg-blue-200 text-blue-900 px-2 py-0.5 rounded font-black uppercase tracking-wider">
                    خودکار حساب
                  </span>
                </div>
                <div className="bg-white border-2 border-blue-400 rounded-lg p-2 flex items-center justify-between shadow-inner">
                  <span className="text-xl font-black font-mono text-blue-900">
                    {formatNumber(autoDepositValue)}
                  </span>
                  <span className="text-[10px] text-blue-700 font-bold uppercase">
                    Auto Articles
                  </span>
                </div>
                <span className="text-[11px] text-blue-800 mt-1.5 block font-bold">
                  ✓ خودکار فارمولا کٹوتی — دستی اندراج کی ضرورت نہیں ہے۔
                </span>
              </div>
            </div>
          </div>

          {/* Closing Balance Summary Banner */}
          <div className="bg-[#00401A] text-white p-5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md border border-emerald-700">
            <div>
              <span className="text-[10px] uppercase font-bold text-yellow-300 tracking-wider block">
                حتمی اختتامی بیلنس / ڈیپازٹ (Closing Balance Forwarded to Next Date)
              </span>
              <p className="text-xs text-white/95 font-medium mt-1">
                کل دستیاب ({totalAvailableArticles}) - ترسیل ({totalDelivered}) - واپسی ({numReturned}) - مس سینٹ ({numMissent}) = <strong>{numDeposit} آرٹیکلز</strong>
              </p>
              <p className="text-[11px] text-emerald-200 mt-0.5">
                ✓ یہ {numDeposit} آرٹیکلز اگلے ورکنگ ڈے کی رپورٹ میں خودکار طور پر بطور "سابقہ بقایا" اوپننگ بیلنس ظاہر ہوں گے۔
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-3xl font-black font-mono text-yellow-300">
                {formatNumber(numDeposit)}
              </span>
              <span className="text-[10px] text-emerald-200 block uppercase font-bold">Closing Articles</span>
            </div>
          </div>

          {/* Step 3 Actions */}
          <div className="flex items-center justify-between border-t border-gray-200 pt-4">
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold px-4 py-2.5 rounded-lg transition-all border border-gray-300 flex items-center space-x-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back: Step 2 (واپس)</span>
            </button>

            {/* Deep Preview Trigger Button */}
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold px-6 py-2.5 rounded-lg transition-all shadow-xs flex items-center space-x-2 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>Preview Deep Summary & Submit (تفصیلی جائزہ لیں)</span>
            </button>
          </div>
        </form>
      )}

      {/* ======================================================== */}
      {/* DEEP PREVIEW MODAL BEFORE FINAL CLOUD SUBMISSION */}
      {/* "Inhi ko use krky deeply sy pehly preview ay." */}
      {/* ======================================================== */}
      {isPreviewModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in fade-in duration-200">
            {/* Modal Header */}
            <div className="bg-[#00401A] text-white p-4.5 flex items-center justify-between border-b border-[#005522]">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 bg-yellow-400 text-[#00401A] rounded-lg flex items-center justify-center font-black">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold uppercase tracking-tight">
                    Daily Delivery Report — Deep Preview (تفصیلی جائزہ)
                  </h3>
                  <p className="text-xs text-emerald-200">
                    {selectedOffice?.name} • Date: {formatDatePK(date)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="text-white/80 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {/* Quick Top Stats Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="bg-gray-50 border border-gray-200 p-2.5 rounded-lg">
                  <span className="text-[10px] text-gray-500 font-bold block uppercase">Last Bal</span>
                  <span className="text-base font-black font-mono text-gray-800">
                    {formatNumber(numLastBalance)}
                  </span>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg">
                  <span className="text-[10px] text-[#006633] font-bold block uppercase">Received</span>
                  <span className="text-base font-black font-mono text-[#006633]">
                    {formatNumber(totalReceivedToday)}
                  </span>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg">
                  <span className="text-[10px] text-emerald-800 font-bold block uppercase">Delivered</span>
                  <span className="text-base font-black font-mono text-emerald-800">
                    {formatNumber(totalDelivered)} ({deliveryRate}%)
                  </span>
                </div>
                <div className="bg-blue-50 border border-blue-200 p-2.5 rounded-lg">
                  <span className="text-[10px] text-blue-800 font-bold block uppercase">Deposit / Close</span>
                  <span className="text-base font-black font-mono text-blue-900">
                    {formatNumber(numDeposit)}
                  </span>
                </div>
              </div>

              {/* Detailed Category Table */}
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <div className="bg-gray-100 px-3.5 py-2 font-black text-gray-800 text-[11px] uppercase flex items-center justify-between border-b border-gray-200">
                  <span>Category Breakdown (بلحاظ کیٹیگری وصولی و ترسیل)</span>
                  <span className="text-gray-500 font-normal">Active Categories: {activeCategories.length}</span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-gray-600 font-bold uppercase text-[10px] border-b border-gray-200">
                    <tr>
                      <th className="p-2.5">Category Name</th>
                      <th className="p-2.5 text-right">Received</th>
                      <th className="p-2.5 text-right">Delivered</th>
                      <th className="p-2.5 text-right">Balance</th>
                      <th className="p-2.5 text-right">Delivery %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 font-medium text-gray-800">
                    {activeCategories.map((cat) => {
                      const rec = parseInt(receivedByCategory[cat.key] || '0', 10) || 0;
                      const del = parseInt(deliveredByCategory[cat.key] || '0', 10) || 0;
                      const bal = Math.max(0, rec - del);
                      const rate = rec > 0 ? ((del / rec) * 100).toFixed(0) : '—';
                      return (
                        <tr key={cat.key} className="hover:bg-gray-50/60">
                          <td className="p-2.5 font-bold text-gray-900">
                            {cat.label}
                            {cat.requiresEmtts && (
                              <span className="ml-1.5 text-[9px] text-blue-600 font-mono">EMTTS</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono text-[#006633] font-bold">
                            {formatNumber(rec)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-800 font-bold">
                            {formatNumber(del)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-gray-600 font-semibold">
                            {formatNumber(bal)}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-gray-700">
                            {rate !== '—' ? `${rate}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-gray-100 font-black border-t-2 border-gray-300 text-gray-900">
                    <tr>
                      <td className="p-2.5 uppercase">Grand Total:</td>
                      <td className="p-2.5 text-right font-mono text-[#006633]">
                        {formatNumber(totalReceivedToday)}
                      </td>
                      <td className="p-2.5 text-right font-mono text-emerald-800">
                        {formatNumber(totalDelivered)}
                      </td>
                      <td className="p-2.5 text-right font-mono text-gray-800">
                        {formatNumber(Math.max(0, totalReceivedToday - totalDelivered))}
                      </td>
                      <td className="p-2.5 text-right font-mono text-[#006633]">
                        {deliveryRate}%
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Dispositions Summary */}
              <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-2">
                <h4 className="font-bold text-gray-900 text-xs">Dispositions &amp; Balances</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-2.5 rounded border border-gray-200 flex justify-between items-center">
                    <span className="text-gray-600">Returned to Sender:</span>
                    <strong className="font-mono text-red-700">{formatNumber(numReturned)}</strong>
                  </div>
                  <div className="bg-white p-2.5 rounded border border-gray-200 flex justify-between items-center">
                    <span className="text-gray-600">Missent Articles:</span>
                    <strong className="font-mono text-amber-700">{formatNumber(numMissent)}</strong>
                  </div>
                  <div className="bg-white p-2.5 rounded border border-gray-200 flex justify-between items-center">
                    <span className="text-gray-600">Deposit / Undelivered:</span>
                    <strong className="font-mono text-blue-700">{formatNumber(numDeposit)}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="bg-gray-50 p-4 border-t border-gray-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-lg border border-gray-300 cursor-pointer"
              >
                Modify / Edit Form (ترمیم کریں)
              </button>

              <button
                type="button"
                onClick={handleFinalSubmit}
                disabled={isSubmitting}
                className="px-6 py-2 bg-[#006633] hover:bg-[#004d26] text-white text-xs font-extrabold rounded-lg shadow-sm flex items-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving to Cloud Database...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Confirm & Send to Database (ڈیٹا بیس کو ارسال کریں)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
