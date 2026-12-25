import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonthsClamped,
  computeMembershipEndDate,
  defaultRenewalStartDate,
  dateRangesOverlap,
  shiftTimesOverlap,
  toMinorUnits,
  fromMinorUnits,
  formatMoney,
  normalizePhone,
  renderTemplate,
  buildWhatsAppUrl,
  buildSmsUrl,
  timeStringToMinutes,
} from '../../shared/index.js';

describe('shared/dates', () => {
  it('computes inclusive end date for normal and clamped months', () => {
    assert.equal(computeMembershipEndDate('2026-01-01', 1), '2026-01-31');
    assert.equal(computeMembershipEndDate('2026-01-31', 1), '2026-02-27');
    assert.equal(computeMembershipEndDate('2024-01-31', 1), '2024-02-28');
    assert.equal(computeMembershipEndDate('2026-01-15', 3), '2026-04-14');
    assert.equal(computeMembershipEndDate('2026-01-01', 6), '2026-06-30');
    assert.equal(addMonthsClamped('2026-03-31', 1), '2026-04-30');
  });

  it('picks smart default renewal start date', () => {
    assert.equal(defaultRenewalStartDate('2026-12-30', '2026-12-25'), '2026-12-31');
    assert.equal(defaultRenewalStartDate('2026-12-25', '2026-12-25'), '2026-12-26');
    assert.equal(defaultRenewalStartDate('2026-12-20', '2026-12-25'), '2026-12-25');
    assert.equal(defaultRenewalStartDate(null, '2026-12-25'), '2026-12-25');
  });
});

describe('shared/overlaps', () => {
  it('detects date range overlaps inclusively', () => {
    assert.equal(dateRangesOverlap('2026-01-01', '2026-01-31', '2026-01-31', '2026-02-28'), true);
    assert.equal(dateRangesOverlap('2026-01-01', '2026-01-31', '2026-02-01', '2026-02-28'), false);
  });

  it('handles adjacent, overlapping, full-day, and overnight shifts', () => {
    const m = (t: string) => timeStringToMinutes(t);
    assert.equal(shiftTimesOverlap(m('06:00'), m('12:00'), m('12:00'), m('18:00')), false);
    assert.equal(shiftTimesOverlap(m('06:00'), m('12:00'), m('16:00'), m('22:00')), false);
    assert.equal(shiftTimesOverlap(m('06:00'), m('12:00'), m('11:00'), m('17:00')), true);
    assert.equal(shiftTimesOverlap(m('06:00'), m('22:00'), m('06:00'), m('12:00')), true);
    assert.equal(shiftTimesOverlap(m('22:00'), m('06:00'), m('23:00'), m('02:00')), true);
    assert.equal(shiftTimesOverlap(m('22:00'), m('06:00'), m('06:00'), m('22:00')), false);
  });
});

describe('shared/money & shared/messages', () => {
  it('converts and formats minor units cleanly', () => {
    assert.equal(toMinorUnits(600), 60000);
    assert.equal(toMinorUnits('1250.5'), 125050);
    assert.equal(fromMinorUnits(125050), 1250.5);
    assert.equal(formatMoney(150000, '₹'), '₹1,500');
    assert.equal(formatMoney(150050, '₹'), '₹1,500.50');
  });

  it('normalizes phones and renders template links', () => {
    assert.equal(normalizePhone('98765 43210'), '919876543210');
    assert.equal(normalizePhone('+91-98765-43210'), '919876543210');
    assert.equal(normalizePhone('12345'), null);

    const msg = renderTemplate('Hi {{name}}, expiry: {{endDate}}', { name: 'Ravi', endDate: '31 Jan 2027' });
    assert.equal(msg, 'Hi Ravi, expiry: 31 Jan 2027');

    const wa = buildWhatsAppUrl('9876543210', msg);
    assert.ok(wa?.startsWith('https://wa.me/919876543210?text='));
    const sms = buildSmsUrl('9876543210', msg);
    assert.ok(sms?.startsWith('sms:9876543210?body='));
  });
});
