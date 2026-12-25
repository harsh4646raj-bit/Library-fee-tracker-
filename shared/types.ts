export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';
export type MembershipStatus = 'active' | 'upcoming' | 'expired' | 'cancelled';
export type StudentStatus = 'active' | 'inactive';

export interface Settings {
  id: number;
  centre_name: string;
  centre_phone: string;
  centre_address: string;
  currency_symbol: string;
  country_code: string;
  receipt_prefix: string;
  expiring_soon_days: number;
  grace_period_days: number;
  auto_prompt_phone_receipt: boolean;
  template_receipt: string;
  template_expiring: string;
  template_overdue: string;
  template_balance_due: string;
}

export interface Shift {
  id: number;
  name: string;
  start_minute: number;
  end_minute: number;
  default_monthly_fee: number;
  color: string;
  is_active: boolean;
  created_at: string;
}

export interface Seat {
  id: number;
  seat_number: string;
  zone: string;
  is_active: boolean;
  notes: string;
  created_at: string;
}

export interface Student {
  id: number;
  student_code: string;
  full_name: string;
  phone: string;
  email: string;
  address: string;
  id_proof_note: string;
  status: StudentStatus;
  joined_at: string;
  notes: string;
  created_at: string;
}

export interface MembershipView {
  id: number;
  student_id: number;
  student_name: string;
  student_code: string;
  student_phone: string;
  seat_id: number;
  seat_number: string;
  seat_zone: string;
  shift_id: number;
  shift_name: string;
  shift_color: string;
  shift_start_minute: number;
  shift_end_minute: number;
  start_date: string;
  duration_months: number;
  end_date: string;
  total_fee: number;
  discount: number;
  net_fee: number;
  amount_paid: number;
  balance_due: number;
  payment_status: PaymentStatus;
  membership_status: MembershipStatus;
  cancelled: boolean;
  renewed_from_id: number | null;
  notes: string;
  created_at: string;
  days_until_expiry: number;
}

export interface PaymentView {
  id: number;
  receipt_number: string;
  membership_id: number;
  student_id: number;
  student_name: string;
  student_code: string;
  student_phone: string;
  seat_number: string;
  shift_name: string;
  start_date: string;
  end_date: string;
  duration_months: number;
  net_fee: number;
  membership_amount_paid: number;
  balance_due: number;
  amount: number;
  payment_method: PaymentMethod;
  reference_note: string;
  paid_at: string;
  is_voided: boolean;
  void_reason: string;
  voided_at: string | null;
}

export interface PhoneReceiptPayload {
  paymentId: number;
  receiptNumber: string;
  studentName: string;
  studentCode: string;
  phone: string;
  seatNumber: string;
  shiftName: string;
  startDate: string;
  endDate: string;
  durationMonths: number;
  amountPaid: number;
  totalPaid: number;
  netFee: number;
  balanceDue: number;
  paymentMethod: PaymentMethod;
  renderedMessage: string;
  whatsappUrl: string | null;
  smsUrl: string | null;
  phoneValid: boolean;
}

export interface ConflictDetail {
  membershipId: number;
  studentName: string;
  studentCode: string;
  seatNumber: string;
  shiftName: string;
  startDate: string;
  endDate: string;
}

export interface AvailabilityResult {
  available: boolean;
  conflicts: ConflictDetail[];
}

export interface StudentSummary extends Student {
  current_membership: MembershipView | null;
  latest_membership: MembershipView | null;
  paid_until: string | null;
  active_shift_names: string[];
  total_balance_due: number;
}

export interface StudentDetailResponse {
  student: Student;
  current_membership: MembershipView | null;
  latest_membership: MembershipView | null;
  paid_until: string | null;
  active_shift_names: string[];
  memberships: MembershipView[];
  payments: PaymentView[];
  total_balance_due: number;
}

export type SeatSlotStatus = 'available' | 'occupied' | 'expiring_soon' | 'overdue';

export interface SeatMatrixSlot {
  shift_id: number;
  shift_name: string;
  shift_color: string;
  start_minute: number;
  end_minute: number;
  default_monthly_fee: number;
  status: SeatSlotStatus;
  membership: MembershipView | null;
  conflict_membership: MembershipView | null;
}

export interface SeatMatrixRow {
  seat: Seat;
  slots: SeatMatrixSlot[];
}

export interface SeatMatrixResponse {
  date: string;
  shifts: Shift[];
  rows: SeatMatrixRow[];
}

export interface DashboardResponse {
  today: string;
  collected_today: number;
  collected_this_month: number;
  active_members: number;
  total_seats: number;
  occupied_seat_slots: number;
  total_pending_dues: number;
  expiring_soon: MembershipView[];
  overdue: MembershipView[];
  pending_dues: MembershipView[];
  recent_payments: PaymentView[];
}
