import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CreditCard, Grid3X3, LayoutDashboard, Lock, Settings as SettingsIcon, Users } from 'lucide-react';
import type {
  DashboardResponse,
  MembershipView,
  PaymentView,
  PhoneReceiptPayload,
  Seat,
  SeatMatrixResponse,
  Settings,
  Shift,
  StudentDetailResponse,
  StudentSummary,
} from '../../shared/types';
import { todayLocalISO } from '../../shared/dates';
import { api } from './api';
import { Dashboard } from './pages/Dashboard';
import { SeatsGrid } from './pages/SeatsGrid';
import { Students } from './pages/Students';
import { StudentDetail } from './pages/StudentDetail';
import { Payments } from './pages/Payments';
import { SettingsPage } from './pages/Settings';
import { NewAdmissionModal } from './components/NewAdmissionModal';
import { RenewModal } from './components/RenewModal';
import { CollectPaymentModal } from './components/CollectPaymentModal';
import { PhoneReceiptModal } from './components/PhoneReceiptModal';
import { LockScreen } from './components/LockScreen';

type NavTab = 'dashboard' | 'seats' | 'students' | 'payments' | 'settings';

export function App() {
  const [authState, setAuthState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [pinEnabled, setPinEnabled] = useState(false);
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [toast, setToast] = useState<string | null>(null);

  // Shared data
  const [settings, setSettings] = useState<Settings | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [matrixDate, setMatrixDate] = useState(todayLocalISO());
  const [matrix, setMatrix] = useState<SeatMatrixResponse | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [studentDetail, setStudentDetail] = useState<StudentDetailResponse | null>(null);
  const [payments, setPayments] = useState<PaymentView[]>([]);
  const [dues, setDues] = useState<MembershipView[]>([]);
  const [includeVoided, setIncludeVoided] = useState(false);
  const [methodFilter, setMethodFilter] = useState('all');

  // Modals
  const [admissionOpen, setAdmissionOpen] = useState(false);
  const [admissionPrefill, setAdmissionPrefill] = useState<{ seatId?: number; shiftId?: number }>({});
  const [renewTarget, setRenewTarget] = useState<{
    studentId: number;
    studentName: string;
    latest: MembershipView | null;
  } | null>(null);
  const [collectTarget, setCollectTarget] = useState<MembershipView | null>(null);
  const [phoneReceipt, setPhoneReceipt] = useState<PhoneReceiptPayload | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3000);
  }, []);

  const refreshAll = useCallback(async () => {
    const [s, sh, se, dash, mat, stList, payList, dueList] = await Promise.all([
      api.getSettings(),
      api.listShifts(false),
      api.listSeats(false),
      api.getDashboard(),
      api.getSeatMatrix(matrixDate),
      api.listStudents(studentSearch),
      api.listPayments({ includeVoided, method: methodFilter }),
      api.listDues(),
    ]);
    setSettings(s);
    setShifts(sh);
    setSeats(se);
    setDashboard(dash);
    setMatrix(mat);
    setStudents(stList);
    setPayments(payList);
    setDues(dueList);

    if (selectedStudentId) {
      try {
        setStudentDetail(await api.getStudentDetail(selectedStudentId));
      } catch {
        setSelectedStudentId(null);
        setStudentDetail(null);
      }
    }
  }, [matrixDate, studentSearch, includeVoided, methodFilter, selectedStudentId]);

  useEffect(() => {
    api
      .getAuthStatus()
      .then((status) => {
        setPinEnabled(status.pin_enabled);
        setAuthState(status.authenticated ? 'open' : 'locked');
      })
      .catch(() => setAuthState('open'));
  }, []);

  useEffect(() => {
    if (authState !== 'open') return;
    refreshAll().catch((err) => {
      if (err && typeof err === 'object' && 'status' in err && err.status === 401) {
        setAuthState('locked');
      } else {
        console.error('Initial load error:', err);
      }
    });
  }, [authState, refreshAll]);

  const handleLock = async () => {
    await api.logout();
    setAuthState('locked');
  };

  const openStudent = async (id: number) => {
    setSelectedStudentId(id);
    setTab('students');
    const detail = await api.getStudentDetail(id);
    setStudentDetail(detail);
  };

  const handlePaymentSuccess = (receipt: PhoneReceiptPayload | null, toastMsg: string) => {
    showToast(toastMsg);
    if (receipt && (settings?.auto_prompt_phone_receipt ?? true)) {
      setPhoneReceipt(receipt);
    }
    refreshAll().catch(console.error);
  };

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'seats', label: 'Seats & Shifts', icon: Grid3X3 },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'payments', label: 'Payments & Dues', icon: CreditCard, badge: dues.length || undefined },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-[#f5f6f3] flex items-center justify-center text-sm text-stone-500">
        Loading Library Fee Desk…
      </div>
    );
  }

  if (authState === 'locked') {
    return (
      <LockScreen
        onUnlocked={() => {
          setPinEnabled(true);
          setAuthState('open');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f6f3] flex flex-col lg:flex-row">
      {/* Deep Forest-Teal Sidebar */}
      <aside className="no-print w-full bg-[#112e32] text-stone-100 shadow-lg lg:w-64 lg:shrink-0 lg:min-h-screen flex flex-col">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500 text-white shadow-sm shadow-teal-950/40">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold tracking-tight text-white">
              {settings?.centre_name ?? 'Study Centre'}
            </div>
            <div className="text-[11px] font-medium text-teal-200/80">Library Fee Desk</div>
          </div>
        </div>

        <nav className="flex gap-1.5 overflow-x-auto p-3 lg:flex-1 lg:flex-col">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  if (item.id === 'students') {
                    setSelectedStudentId(null);
                    setStudentDetail(null);
                  }
                }}
                className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-teal-500/20 text-white shadow-xs ring-1 ring-teal-400/30'
                    : 'text-teal-100/75 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? 'text-teal-300' : 'text-teal-200/60'}`} />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:flex items-center justify-between border-t border-white/10 px-5 py-4 text-[11px] text-teal-200/60">
          <span>{seats.length} Seats • {shifts.length} Shifts</span>
          {pinEnabled && (
            <button
              type="button"
              onClick={handleLock}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 font-semibold text-teal-100 hover:bg-white/20"
              title="Lock app"
            >
              <Lock className="h-3 w-3" />
              Lock
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
        {tab === 'dashboard' && (
          <Dashboard
            data={dashboard}
            settings={settings}
            onNewAdmission={() => {
              setAdmissionPrefill({});
              setAdmissionOpen(true);
            }}
            onRenew={(m) =>
              setRenewTarget({ studentId: m.student_id, studentName: m.student_name, latest: m })
            }
            onCollect={(m) => setCollectTarget(m)}
            onOpenStudent={openStudent}
            onOpenSeats={() => setTab('seats')}
          />
        )}

        {tab === 'seats' && (
          <SeatsGrid
            matrix={matrix}
            selectedDate={matrixDate}
            onDateChange={setMatrixDate}
            onAssignSlot={(seatId, shiftId) => {
              setAdmissionPrefill({ seatId, shiftId });
              setAdmissionOpen(true);
            }}
            onOpenStudent={openStudent}
            onRenew={(m) =>
              setRenewTarget({ studentId: m.student_id, studentName: m.student_name, latest: m })
            }
          />
        )}

        {tab === 'students' && !studentDetail && (
          <Students
            students={students}
            settings={settings}
            search={studentSearch}
            onSearchChange={setStudentSearch}
            onNewAdmission={() => {
              setAdmissionPrefill({});
              setAdmissionOpen(true);
            }}
            onOpenStudent={openStudent}
            onRenew={(studentId, studentName, latest) =>
              setRenewTarget({ studentId, studentName, latest })
            }
          />
        )}

        {tab === 'students' && studentDetail && (
          <StudentDetail
            detail={studentDetail}
            settings={settings}
            onBack={() => {
              setSelectedStudentId(null);
              setStudentDetail(null);
            }}
            onRenew={(studentId, studentName, latest) =>
              setRenewTarget({ studentId, studentName, latest })
            }
            onCollect={(m) => setCollectTarget(m)}
            onOpenReceipt={(r) => setPhoneReceipt(r)}
            onReload={refreshAll}
            onDeleted={() => {
              setSelectedStudentId(null);
              setStudentDetail(null);
              showToast('Student profile deleted');
              refreshAll().catch(console.error);
            }}
          />
        )}

        {tab === 'payments' && (
          <Payments
            payments={payments}
            dues={dues}
            settings={settings}
            includeVoided={includeVoided}
            onToggleVoided={setIncludeVoided}
            methodFilter={methodFilter}
            onMethodFilterChange={setMethodFilter}
            onOpenReceipt={(r) => setPhoneReceipt(r)}
            onCollect={(m) => setCollectTarget(m)}
            onOpenStudent={openStudent}
            onReload={refreshAll}
          />
        )}

        {tab === 'settings' && (
          <SettingsPage
            settings={settings}
            shifts={shifts}
            seats={seats}
            pinEnabled={pinEnabled}
            onPinStatusChange={(enabled) => setPinEnabled(enabled)}
            onReload={refreshAll}
            onToast={showToast}
          />
        )}
      </main>

      {/* Modals */}
      <NewAdmissionModal
        open={admissionOpen}
        onClose={() => setAdmissionOpen(false)}
        seats={seats}
        shifts={shifts}
        settings={settings}
        prefillSeatId={admissionPrefill.seatId}
        prefillShiftId={admissionPrefill.shiftId}
        onSuccess={(receipt) => handlePaymentSuccess(receipt, 'Student admitted successfully')}
      />

      <RenewModal
        open={Boolean(renewTarget)}
        onClose={() => setRenewTarget(null)}
        studentId={renewTarget?.studentId ?? null}
        studentName={renewTarget?.studentName ?? ''}
        latestMembership={renewTarget?.latest ?? null}
        seats={seats}
        shifts={shifts}
        settings={settings}
        onSuccess={(receipt) => handlePaymentSuccess(receipt, 'Membership renewed successfully')}
      />

      <CollectPaymentModal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        membership={collectTarget}
        settings={settings}
        onSuccess={(receipt) => handlePaymentSuccess(receipt, 'Payment recorded successfully')}
      />

      <PhoneReceiptModal
        receipt={phoneReceipt}
        settings={settings}
        onClose={() => setPhoneReceipt(null)}
      />

      {toast && (
        <div className="no-print fixed bottom-6 right-6 z-50 rounded-xl bg-[#112e32] px-4 py-3 text-sm font-medium text-white shadow-xl ring-1 ring-teal-500/30">
          {toast}
        </div>
      )}
    </div>
  );
}
