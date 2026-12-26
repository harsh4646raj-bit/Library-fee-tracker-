import type {
  AvailabilityResult,
  DashboardResponse,
  MembershipView,
  PaymentMethod,
  PaymentView,
  PhoneReceiptPayload,
  Seat,
  SeatMatrixResponse,
  Settings,
  Shift,
  Student,
  StudentDetailResponse,
  StudentSummary,
} from '../../shared/types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const errObj = data as { error?: string; details?: unknown } | null;
    throw new ApiError(res.status, errObj?.error ?? `Request failed (${res.status})`, errObj?.details);
  }
  return data as T;
}

export const api = {
  getAuthStatus: () => request<{ pin_enabled: boolean; authenticated: boolean }>('GET', '/api/auth/status'),
  login: (pin: string) => request<{ ok: boolean; authenticated: boolean }>('POST', '/api/auth/login', { pin }),
  logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout'),
  updatePin: (body: { current_pin?: string; new_pin: string }) =>
    request<{ ok: boolean; pin_enabled: boolean }>('PUT', '/api/auth/pin', body),

  getDashboard: () => request<DashboardResponse>('GET', '/api/dashboard'),

  getSettings: () => request<Settings>('GET', '/api/settings'),
  updateSettings: (body: Partial<Omit<Settings, 'id'>>) => request<Settings>('PUT', '/api/settings', body),

  listShifts: (includeInactive = false) =>
    request<Shift[]>('GET', `/api/shifts?includeInactive=${includeInactive}`),
  createShift: (body: {
    name: string;
    start_minute: number;
    end_minute: number;
    default_monthly_fee: number;
    color?: string;
  }) => request<Shift>('POST', '/api/shifts', body),
  updateShift: (id: number, body: Partial<Shift>) => request<Shift>('PUT', `/api/shifts/${id}`, body),
  deleteShift: (id: number) =>
    request<{ deleted: boolean; deactivated: boolean }>('DELETE', `/api/shifts/${id}`),

  listSeats: (includeInactive = false) =>
    request<Seat[]>('GET', `/api/seats?includeInactive=${includeInactive}`),
  getSeatMatrix: (date?: string) =>
    request<SeatMatrixResponse>('GET', date ? `/api/seats/matrix?date=${encodeURIComponent(date)}` : '/api/seats/matrix'),
  createSeat: (body: { seat_number: string; zone?: string; notes?: string }) =>
    request<Seat>('POST', '/api/seats', body),
  bulkCreateSeats: (body: { prefix?: string; from: number; to: number; zone?: string }) =>
    request<{ created: number; skipped: number; seats: Seat[] }>('POST', '/api/seats/bulk', body),
  bulkRemoveSeats: (body: { prefix?: string; from: number; to: number }) =>
    request<{ removed: number; deactivated: number; skippedOccupied: number }>(
      'POST',
      '/api/seats/bulk-remove',
      body,
    ),
  updateSeat: (id: number, body: Partial<Seat>) => request<Seat>('PUT', `/api/seats/${id}`, body),

  listStudents: (q = '', status = 'all') =>
    request<StudentSummary[]>(
      'GET',
      `/api/students?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`,
    ),
  getStudentDetail: (id: number) => request<StudentDetailResponse>('GET', `/api/students/${id}`),
  createStudent: (body: {
    full_name: string;
    phone: string;
    email?: string;
    address?: string;
    id_proof_note?: string;
    notes?: string;
    membership?: {
      seat_id: number;
      shift_id?: number;
      shift_ids?: number[];
      start_date: string;
      duration_months: number;
      total_fee?: number;
      discount?: number;
      notes?: string;
      initial_payment?: {
        amount: number;
        payment_method: PaymentMethod;
        reference_note?: string;
      };
    };
  }) =>
    request<{
      student: Student;
      membership: MembershipView | null;
      payment: PaymentView | null;
      receiptPayload: PhoneReceiptPayload | null;
    }>('POST', '/api/students', body),
  updateStudent: (id: number, body: Partial<Student>) =>
    request<Student>('PUT', `/api/students/${id}`, body),
  deleteStudent: (id: number) =>
    request<{ deleted: boolean; membershipsDeleted: number; paymentsDeleted: number }>(
      'DELETE',
      `/api/students/${id}`,
    ),

  checkAvailability: (body: {
    seat_id: number;
    shift_id: number;
    start_date: string;
    duration_months: number;
    exclude_membership_id?: number;
  }) => request<AvailabilityResult>('POST', '/api/memberships/check-availability', body),

  renewMembership: (body: {
    student_id: number;
    renewed_from_id?: number | null;
    seat_id: number;
    shift_id?: number;
    shift_ids?: number[];
    start_date: string;
    duration_months: number;
    total_fee?: number;
    discount?: number;
    notes?: string;
    initial_payment?: {
      amount: number;
      payment_method: PaymentMethod;
      reference_note?: string;
    };
  }) =>
    request<{
      membership: MembershipView;
      payment: PaymentView | null;
      receiptPayload: PhoneReceiptPayload | null;
    }>('POST', '/api/memberships/renew', body),

  cancelMembership: (id: number) => request<MembershipView>('POST', `/api/memberships/${id}/cancel`),

  listPayments: (params: { from?: string; to?: string; method?: string; includeVoided?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.method) qs.set('method', params.method);
    if (params.includeVoided) qs.set('includeVoided', 'true');
    return request<PaymentView[]>('GET', `/api/payments?${qs.toString()}`);
  },
  getPaymentReceipt: (id: number) => request<PhoneReceiptPayload>('GET', `/api/payments/${id}/receipt`),
  recordPayment: (body: {
    membership_id: number;
    amount: number;
    payment_method: PaymentMethod;
    reference_note?: string;
  }) =>
    request<{
      payment: PaymentView;
      membership: MembershipView;
      receiptPayload: PhoneReceiptPayload;
    }>('POST', '/api/payments', body),
  voidPayment: (id: number, reason: string) =>
    request<{ payment: PaymentView; membership: MembershipView }>('POST', `/api/payments/${id}/void`, { reason }),

  listDues: () => request<MembershipView[]>('GET', '/api/dues'),
};
